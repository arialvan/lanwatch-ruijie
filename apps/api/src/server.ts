import Fastify, { type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { isIP } from 'node:net';
import os from 'node:os';
import { config, thresholds } from './config.js';
import { sql } from './db.js';
import { checkCredentials, COOKIE, issueSession, loginAllowed, requireSession, sessionUser } from './lib/auth.js';
import { pollOnce, refreshAcl, startCollector } from './lib/collector.js';
import {
  addRouter, bootstrapFromEnv, CAP_LABEL, deleteRouter, discover, isGateway, loadRouters, reprobe, routerDto, routers, testConnection, updateRouter,
} from './lib/routers.js';
import { RouterError } from './lib/ruijie.js';
import { runMigrations } from './lib/migrate.js';
import { BlockError, blockDevice, blockIp, findMacRule, removeRule } from './lib/blocks.js';
import { isRandomMac, jakartaDay, live, RULE_PREFIX } from './lib/state.js';
import { feedStatus, refreshFeeds } from './lib/threat.js';
import { normMac } from './lib/ruijie.js';
import { DEVICE_TYPES, effectiveType, guessType } from './lib/devtype.js';

if (!config.sessionSecret || config.sessionSecret.length < 32) {
  console.error('SESSION_SECRET wajib diisi (≥ 32 karakter). Jalankan: node scripts/setup.mjs');
  process.exit(1);
}
if (!config.adminEmail || config.adminPassword.length < 10) {
  console.error('ADMIN_EMAIL dan ADMIN_PASSWORD (≥ 10 karakter) wajib diisi di .env. Jalankan: node scripts/setup.mjs');
  process.exit(1);
}

const app = Fastify({ logger: { level: 'info' }, disableRequestLogging: true });
app.addHook('onSend', async (_req, reply, payload) => {
  reply.header('X-Content-Type-Options', 'nosniff');
  reply.header('X-Frame-Options', 'DENY');
  reply.header('Referrer-Policy', 'same-origin');
  reply.header('Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
  return payload;
});
await app.register(cookie, { secret: config.sessionSecret });

// ---------- util ----------
type Range = 'today' | '7d' | '30d';
function rangeStart(q: unknown): { range: Range; from: string } {
  const r = (['today', '7d', '30d'].includes(String(q)) ? q : 'today') as Range;
  const days = r === 'today' ? 0 : r === '7d' ? 6 : 29;
  return { range: r, from: jakartaDay(new Date(Date.now() - days * 86400_000)) };
}
const num = (v: unknown) => Number(v ?? 0);
const body = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>;
const actor = (req: FastifyRequest) => sessionUser(req) === 'admin' ? config.adminEmail : String(sessionUser(req));

/** MAC yang tidak boleh diblokir: komputer yang menjalankan LanWatch. */
function protectedMacs() {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list ?? []) if (i.mac && i.mac !== '00:00:00:00:00:00') out.push(normMac(i.mac));
  return out.concat((process.env.PROTECTED_MACS ?? '').split(',').map((s) => normMac(s)).filter(Boolean));
}

function blockedMap() {
  const m = new Map<string, { uuid: string; ruleName: string; byLanWatch: boolean }>();
  for (const r of live.acl) {
    if (r.by === 'mac' && r.target === 'REJECT' && r.mac && r.enable === '1') {
      m.set(normMac(r.mac), { uuid: r.uuid, ruleName: r.ruleName, byLanWatch: r.ruleName?.startsWith(RULE_PREFIX) });
    }
  }
  return m;
}

const handleBlock = (e: unknown) => {
  if (e instanceof BlockError) return { status: 400, error: e.message };
  throw e;
};

// ---------- auth ----------
app.get('/api/v1/health', async () => ({ ok: true }));
app.post('/api/v1/auth/login', async (req, reply) => {
  if (!loginAllowed(req.ip)) return reply.code(429).send({ error: 'Terlalu banyak percobaan, tunggu 1 menit' });
  const b = body(req);
  if (!checkCredentials(String(b.email ?? ''), String(b.password ?? ''))) return reply.code(401).send({ error: 'Email atau password salah' });
  issueSession(reply);
  return { ok: true };
});
app.post('/api/v1/auth/logout', async (_req, reply) => {
  reply.clearCookie(COOKIE, { path: '/' });
  return { ok: true };
});

app.register(async (r) => {
  r.addHook('preHandler', requireSession);

  r.get('/api/v1/me', async () => ({ email: config.adminEmail }));

  // ---------- status ----------
  r.get('/api/v1/status', async () => {
    const [{ c: devices, o: online, unknown }] = await sql<{ c: number; o: number; unknown: number }[]>`
      select count(*)::int c, count(*) filter (where online)::int o, count(*) filter (where online and not known)::int unknown from devices`;
    const [{ c: openAlerts }] = await sql<{ c: number }[]>`select count(*)::int c from alerts where status = 'open'`;
    const list = [...routers.values()];
    return {
      routers: list.map(routerDto),
      error: live.error,
      polledAt: live.polledAt || null, pollMs: live.pollMs, pollSec: config.pollSec,
      devices, online, unknown, openAlerts,
      acl: { used: live.acl.length, max: live.aclMax * Math.max(1, list.filter((x) => x.caps.acl && isGateway(x)).length) },
      canBlock: list.some((x) => x.enabled && x.caps.acl && isGateway(x)),
      hasTraffic: list.some((x) => x.enabled && x.caps.flow),
      urlLogEnabled: live.urlLogEnabled,
      feeds: feedStatus,
      thresholds,
    };
  });

  r.post('/api/v1/poll', async (_req, reply) => {
    try {
      return { ok: true, result: await pollOnce() };
    } catch (e) {
      return reply.code(502).send({ error: (e as Error).message });
    }
  });

  // ---------- ringkasan ----------
  r.get('/api/v1/overview', async (req) => {
    const { range, from } = rangeStart((req.query as any).range);
    const [tot] = await sql<{ up: string; down: string; ips: number }[]>`
      select coalesce(sum(up_base + up_last), 0)::text up, coalesce(sum(down_base + down_last), 0)::text down, count(distinct ip)::int ips
      from ip_day where day >= ${from}`;
    const series = await sql<{ ts: Date; up: string; down: string; online: number }[]>`
      select date_trunc('minute', ts) - (extract(minute from ts)::int % 5) * interval '1 minute' as ts,
        avg(up_bps)::bigint::text up, avg(down_bps)::bigint::text down, max(online)::int online
      from traffic_minute where ts > now() - interval '24 hours' group by 1 order by 1`;
    const daily = await sql<{ day: string; up: string; down: string }[]>`
      select day::text, sum(up_base + up_last)::text up, sum(down_base + down_last)::text down
      from ip_day where day > current_date - 30 group by day order by day`;
    let liveUp = 0, liveDown = 0;
    for (const v of live.ipRates.values()) { liveUp += v.up; liveDown += v.down; }
    return {
      range, from,
      totals: { up: num(tot.up), down: num(tot.down), ips: tot.ips },
      live: { up: liveUp, down: liveDown, ips: live.ipRates.size, apps: live.appRates.slice(0, 8) },
      series: series.map((s) => ({ ts: s.ts.toISOString(), up: num(s.up), down: num(s.down), online: s.online })),
      daily: daily.map((d) => ({ day: d.day, up: num(d.up), down: num(d.down) })),
    };
  });

  // ---------- 1. peringkat aplikasi ----------
  r.get('/api/v1/apps', async (req) => {
    const { range, from } = rangeStart((req.query as any).range);
    const rows = await sql<{ app: string; grp: string | null; up: string; down: string; ips: number }[]>`
      select d.app, g.grp, sum(d.up_base + d.up_last)::text up, sum(d.down_base + d.down_last)::text down, count(distinct d.ip)::int ips
      from ip_app_day d left join app_groups g using (app)
      where d.day >= ${from} group by d.app, g.grp order by sum(d.up_base + d.up_last + d.down_base + d.down_last) desc`;
    const liveMap = new Map(live.appRates.map((a) => [a.app, a]));
    return {
      range,
      apps: rows.map((a) => ({ app: a.app, group: a.grp ?? 'Other', up: num(a.up), down: num(a.down), ips: a.ips,
        liveUp: liveMap.get(a.app)?.up ?? 0, liveDown: liveMap.get(a.app)?.down ?? 0 })),
    };
  });

  r.get('/api/v1/apps/:app', async (req) => {
    const { range, from } = rangeStart((req.query as any).range);
    const app = String((req.params as any).app);
    const rows = await sql<{ ip: string; up: string; down: string; mac: string | null; name: string | null; hostname: string | null; alias: string | null; type: string | null; type_override: string | null; vendor: string | null }[]>`
      select host(d.ip) ip, sum(d.up_base + d.up_last)::text up, sum(d.down_base + d.down_last)::text down,
        dv.mac, dv.name, dv.hostname, dv.alias, dv.type, dv.type_override, dv.vendor
      from ip_app_day d left join lateral (select * from devices x where x.ip = d.ip order by x.last_seen desc limit 1) dv on true
      where d.day >= ${from} and d.app = ${app}
      group by d.ip, dv.mac, dv.name, dv.hostname, dv.alias, dv.type, dv.type_override, dv.vendor
      order by sum(d.up_base + d.up_last + d.down_base + d.down_last) desc`;
    return {
      range, app,
      ips: rows.map((x) => ({ ip: x.ip, mac: x.mac, name: x.name ?? x.hostname, alias: x.alias, type: effectiveType(x).type, up: num(x.up), down: num(x.down) })),
    };
  });

  // ---------- 2. peringkat IP ----------
  r.get('/api/v1/ips', async (req) => {
    const { range, from } = rangeStart((req.query as any).range);
    const rows = await sql<{ ip: string; up: string; down: string; online_sec: string; mac: string | null; name: string | null; hostname: string | null; alias: string | null; type: string | null; type_override: string | null; vendor: string | null; known: boolean | null; online: boolean | null; port: string | null; router: string | null; ap_name: string | null; ssid: string | null; conn: string | null }[]>`
      with t as (
        select ip, sum(up_base + up_last) up, sum(down_base + down_last) down, sum(online_sec) online_sec,
          (array_agg(mac order by day desc) filter (where mac is not null))[1] mac
        from ip_day where day >= ${from} group by ip)
      select host(t.ip) ip, t.up::text up, t.down::text down, t.online_sec::text online_sec,
        coalesce(dv.mac, t.mac) mac, dv.name, dv.hostname, dv.alias, dv.type, dv.type_override, dv.vendor, dv.known, dv.online, dv.port, dv.router, dv.ap_name, dv.ssid, dv.conn
      from t left join lateral (
        select * from devices x where x.mac = t.mac or (t.mac is null and x.ip = t.ip) order by x.last_seen desc limit 1) dv on true
      order by t.up + t.down desc`;
    const blocked = blockedMap();
    return {
      range,
      ips: rows.map((x) => ({
        ip: x.ip, up: num(x.up), down: num(x.down), onlineSec: num(x.online_sec),
        mac: x.mac, name: x.alias || x.name || x.hostname, deviceName: x.name || x.hostname, ...effectiveType(x), vendor: x.vendor,
        known: !!x.known, online: !!x.online, port: x.port, router: x.router, apName: x.ap_name, ssid: x.ssid, conn: x.conn,
        live: live.ipRates.get(x.ip) ?? null, blocked: x.mac ? blocked.has(x.mac) : false,
      })),
    };
  });

  // ---------- 3. perangkat ----------
  r.get('/api/v1/devices', async () => {
    const rows = await sql`select mac, host(ip) ip, name, hostname, alias, type, type_override, vendor, router, port, intf, online, online_since, known, note, first_seen, last_seen
      from devices order by online desc, ip nulls last`;
    const blocked = blockedMap();
    return {
      devices: rows.map((d: any) => ({ ...d, ...effectiveType(d), routerType: d.type, randomMac: isRandomMac(d.mac), blocked: blocked.get(d.mac) ?? null, live: d.ip ? live.ipRates.get(d.ip) ?? null : null })),
    };
  });

  r.get('/api/v1/devices/:key', async (req, reply) => {
    const { range, from } = rangeStart((req.query as any).range);
    const key = String((req.params as any).key);
    const isIp = isIP(key) > 0;
    const [dev] = isIp
      ? await sql`select *, host(ip) ip from devices where ip = ${key} order by online desc, last_seen desc limit 1`
      : await sql`select *, host(ip) ip from devices where mac = ${normMac(key)}`;
    const ip: string | null = isIp ? key : dev?.ip ?? null;
    if (!dev && !ip) return reply.code(404).send({ error: 'Perangkat tidak ditemukan' });
    const apps = ip ? await sql<{ app: string; grp: string | null; up: string; down: string }[]>`
      select d.app, g.grp, sum(d.up_base + d.up_last)::text up, sum(d.down_base + d.down_last)::text down
      from ip_app_day d left join app_groups g using (app) where d.ip = ${ip} and d.day >= ${from}
      group by d.app, g.grp order by sum(d.up_base + d.up_last + d.down_base + d.down_last) desc` : [];
    const daily = ip ? await sql<{ day: string; up: string; down: string }[]>`
      select day::text, (up_base + up_last)::text up, (down_base + down_last)::text down from ip_day
      where ip = ${ip} and day > current_date - 30 order by day` : [];
    const domains = ip ? await sql`
      select host, count(*)::int hits, max(ts) last, max(threat) threat from url_log
      where ip = ${ip} and ts > now() - interval '7 days' group by host order by max(threat) nulls last, count(*) desc limit 200` : [];
    const alerts = await sql`select id, type, severity, summary, status, count, first_at, last_at from alerts
      where ${dev ? sql`mac = ${dev.mac} or ` : sql``} ip = ${ip} order by last_at desc limit 30`;
    const blk = dev ? blockedMap().get(dev.mac) ?? null : null;
    return {
      range,
      ip,
      device: dev ? { ...dev, ...effectiveType(dev as any), routerType: dev.type, guessedType: guessType(dev.vendor, dev.name, dev.hostname), randomMac: isRandomMac(dev.mac) } : null,
      blocked: blk,
      protected: dev ? protectedMacs().includes(dev.mac) : false,
      live: ip ? live.ipRates.get(ip) ?? null : null,
      apps: apps.map((a) => ({ app: a.app, group: a.grp ?? 'Other', up: num(a.up), down: num(a.down) })),
      daily: daily.map((d) => ({ day: d.day, up: num(d.up), down: num(d.down) })),
      domains, urlLogEnabled: live.urlLogEnabled, alerts,
    };
  });

  r.patch('/api/v1/devices/:mac', async (req, reply) => {
    const mac = normMac(String((req.params as any).mac));
    const b = body(req);
    if (b.type !== undefined) {
      const t = String(b.type ?? '').toUpperCase();
      if (t && !(DEVICE_TYPES as readonly string[]).includes(t)) return reply.code(400).send({ error: 'Jenis perangkat tidak dikenal' });
      await sql`update devices set type_override = ${t || null} where mac = ${mac}`;
    }
    const alias = b.alias === undefined ? undefined : String(b.alias).trim().slice(0, 80) || null;
    const note = b.note === undefined ? undefined : String(b.note).trim().slice(0, 500) || null;
    const known = b.known === undefined ? undefined : Boolean(b.known);
    await sql`update devices set
      alias = ${alias === undefined ? sql`alias` : alias},
      note = ${note === undefined ? sql`note` : note},
      known = ${known === undefined ? sql`known` : known}
      where mac = ${mac}`;
    return { ok: true };
  });

  r.post('/api/v1/devices/:mac/block', async (req, reply) => {
    const mac = normMac(String((req.params as any).mac));
    const reason = String(body(req).reason ?? '').trim();
    if (reason.length < 3) return reply.code(400).send({ error: 'Alasan pemblokiran wajib diisi' });
    const [d] = await sql<{ alias: string | null; name: string | null; hostname: string | null }[]>`select alias, name, hostname from devices where mac = ${mac}`;
    try {
      await blockDevice(mac, d?.alias || d?.name || d?.hostname || mac.replace(/:/g, ''), reason, actor(req), protectedMacs());
      return { ok: true };
    } catch (e) {
      const h = handleBlock(e);
      return reply.code(h.status).send({ error: h.error });
    }
  });

  r.delete('/api/v1/devices/:mac/block', async (req, reply) => {
    const mac = normMac(String((req.params as any).mac));
    await refreshAcl().catch(() => {});
    const rule = findMacRule(mac);
    if (!rule) return reply.code(404).send({ error: 'Perangkat ini tidak sedang diblokir' });
    try {
      await removeRule(rule.uuid, actor(req), String(body(req).reason ?? '') || null);
      return { ok: true };
    } catch (e) {
      const h = handleBlock(e);
      return reply.code(h.status).send({ error: h.error });
    }
  });

  // ---------- 4. keamanan ----------
  r.get('/api/v1/blocks', async () => {
    await refreshAcl().catch(() => {});
    const devs = new Map((await sql<{ mac: string; label: string | null; ip: string | null }[]>`
      select mac, coalesce(alias, name, hostname) label, host(ip) ip from devices`).map((d) => [d.mac, d]));
    return {
      max: live.aclMax,
      rules: live.acl.map((r) => ({
        uuid: r.uuid, ruleName: r.ruleName, enable: r.enable === '1', by: r.by, target: r.target,
        mac: r.mac ? normMac(r.mac) : null, srcIP: r.srcIP || null, destIP: r.destIP || null, dest: r.dest,
        byLanWatch: r.ruleName?.startsWith(RULE_PREFIX), routerId: r.routerId, routerName: r.routerName,
        device: r.mac ? devs.get(normMac(r.mac)) ?? null : null,
      })),
    };
  });

  r.post('/api/v1/blocks/ip', async (req, reply) => {
    const b = body(req);
    const reason = String(b.reason ?? '').trim();
    if (reason.length < 3) return reply.code(400).send({ error: 'Alasan pemblokiran wajib diisi' });
    try {
      await blockIp(String(b.ip ?? ''), reason, actor(req));
      return { ok: true };
    } catch (e) {
      const h = handleBlock(e);
      return reply.code(h.status).send({ error: h.error });
    }
  });

  r.delete('/api/v1/blocks/:uuid', async (req, reply) => {
    try {
      await removeRule(String((req.params as any).uuid), actor(req), String(body(req).reason ?? '') || null);
      return { ok: true };
    } catch (e) {
      const h = handleBlock(e);
      return reply.code(h.status).send({ error: h.error });
    }
  });

  r.get('/api/v1/alerts', async (req) => {
    const status = (req.query as any).status === 'all' ? null : 'open';
    const rows = await sql`select id, type, severity, host(ip) ip, mac, summary, detail, count, status, first_at, last_at from alerts
      ${status ? sql`where status = ${status}` : sql``} order by (status = 'open') desc, last_at desc limit 300`;
    return { alerts: rows };
  });
  r.post('/api/v1/alerts/:id/ack', async (req) => {
    await sql`update alerts set status = 'ack' where id = ${Number((req.params as any).id)}`;
    return { ok: true };
  });
  r.post('/api/v1/alerts/ack-all', async () => {
    await sql`update alerts set status = 'ack' where status = 'open'`;
    return { ok: true };
  });

  r.get('/api/v1/security', async () => {
    const unknown = await sql`select mac, host(ip) ip, coalesce(alias, name, hostname) label, name, hostname, type, type_override, vendor, port, intf, first_seen, last_seen, online
      from devices where not known order by online desc, first_seen desc`;
    const threats = await sql`select host(ip) ip, host, threat, count(*)::int hits, max(ts) last from url_log
      where threat is not null and ts > now() - interval '30 days' group by ip, host, threat order by max(ts) desc limit 200`;
    const blocked = blockedMap();
    return {
      unknown: unknown.map((d: any) => ({ ...d, ...effectiveType(d), randomMac: isRandomMac(d.mac), blocked: blocked.has(d.mac), live: d.ip ? live.ipRates.get(d.ip) ?? null : null })),
      threats, urlLogEnabled: live.urlLogEnabled, feeds: feedStatus,
      topSessions: [...live.ipRates].map(([ip, v]) => ({ ip, sessions: v.sessions })).sort((a, b) => b.sessions - a.sessions).slice(0, 10),
    };
  });

  r.post('/api/v1/security/feeds/refresh', async () => {
    await refreshFeeds(true);
    return { feeds: feedStatus };
  });

  // Mengubah konfigurasi router: menyalakan/mematikan Log URL (Content Audit) di semua router yang mendukung.
  r.post('/api/v1/router/url-log', async (req, reply) => {
    const enable = Boolean(body(req).enable);
    const list = [...routers.values()].filter((x) => x.enabled && x.caps.urllog);
    if (!list.length) return reply.code(400).send({ error: 'Tidak ada router terhubung yang mendukung Log URL' });
    const errs: string[] = [];
    for (const x of list) {
      try {
        await x.client.call('devConfig.set', 'ca_url_log', { enable: enable ? '1' : '0', filter: '' });
        x.urlLogEnabled = enable;
        await sql`insert into actions (actor, action, target, ok) values (${actor(req)}, ${enable ? 'url_log_on' : 'url_log_off'}, ${x.name}, true)`;
      } catch (e) {
        errs.push(`${x.name}: ${(e as Error).message}`);
        await sql`insert into actions (actor, action, target, ok, error) values (${actor(req)}, ${enable ? 'url_log_on' : 'url_log_off'}, ${x.name}, false, ${(e as Error).message})`;
      }
    }
    live.urlLogEnabled = list.some((x) => x.urlLogEnabled);
    if (errs.length) return reply.code(502).send({ error: errs.join(' · ') });
    return { ok: true };
  });

  // ---------- router (setting awal & kelola) ----------
  const routerErr = (reply: any, e: unknown) => {
    if (e instanceof RouterError) return reply.code(400).send({ error: e.message });
    throw e;
  };
  r.get('/api/v1/routers', async () => ({ routers: [...routers.values()].map(routerDto), capLabels: CAP_LABEL }));
  r.post('/api/v1/routers/discover', async (req, reply) => {
    try {
      const cidr = String(body(req).cidr ?? '').trim();
      return { found: await discover(cidr || undefined) };
    } catch (e) {
      return routerErr(reply, e);
    }
  });
  r.post('/api/v1/routers/test', async (req, reply) => {
    const b = body(req);
    try {
      return await testConnection(String(b.host ?? ''), String(b.username ?? 'admin'), String(b.password ?? ''));
    } catch (e) {
      return routerErr(reply, e);
    }
  });
  r.post('/api/v1/routers', async (req, reply) => {
    const b = body(req);
    try {
      const res = await addRouter({ host: String(b.host ?? ''), username: String(b.username ?? ''), password: String(b.password ?? ''), name: String(b.name ?? '') });
      await sql`insert into actions (actor, action, target, ok) values (${actor(req)}, 'router_add', ${String(b.host)}, true)`;
      pollOnce().catch(() => {}); // langsung tarik data pertama
      return res;
    } catch (e) {
      return routerErr(reply, e);
    }
  });
  r.patch('/api/v1/routers/:id', async (req, reply) => {
    const b = body(req);
    try {
      await updateRouter(Number((req.params as any).id), {
        name: b.name === undefined ? undefined : String(b.name), username: b.username === undefined ? undefined : String(b.username),
        password: b.password ? String(b.password) : undefined, enabled: b.enabled === undefined ? undefined : Boolean(b.enabled),
      });
      return { ok: true };
    } catch (e) {
      return routerErr(reply, e);
    }
  });
  r.post('/api/v1/routers/:id/probe', async (req, reply) => {
    try {
      return await reprobe(Number((req.params as any).id));
    } catch (e) {
      return routerErr(reply, e);
    }
  });
  r.delete('/api/v1/routers/:id', async (req) => {
    const id = Number((req.params as any).id);
    const name = routers.get(id)?.name ?? String(id);
    await deleteRouter(id);
    await sql`insert into actions (actor, action, target, ok) values (${actor(req)}, 'router_delete', ${name}, true)`;
    return { ok: true };
  });

  r.get('/api/v1/actions', async () => ({
    actions: await sql`select id, ts, actor, action, target, reason, ok, error from actions order by ts desc limit 200`,
  }));
});

// ---------- dashboard statis (produksi) ----------
if (config.webDist) {
  await app.register(fastifyStatic, { root: config.webDist, wildcard: false });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.code(404).send({ error: 'not found' });
    return reply.sendFile('index.html');
  });
}

await app.listen({ port: config.port, host: config.host });
refreshFeeds().catch((e) => app.log.warn(`Feed ancaman: ${(e as Error).message}`));
setInterval(() => refreshFeeds().catch(() => {}), 6 * 3600_000);
await runMigrations((m) => app.log.info(m));
await bootstrapFromEnv((m) => app.log.info(m));
await loadRouters();
startCollector((m) => app.log.info(m));
