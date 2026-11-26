// Polling semua router Ruijie yang terhubung → perangkat, total harian per IP & IP×aplikasi, laju live, deteksi.
// Gateway (punya statistik trafik) mengisi trafik; AP/router lain menambah info klien (SSID, sinyal, AP).
import { isIP } from 'node:net';
import { config, thresholds } from '../config.js';
import { sql } from '../db.js';
import {
  normMac, type RAclRule, type RApp, type RArp, type RIpApps, type RIpRate, type RLease, type RTerminal,
} from './ruijie.js';
import { isRandomMac, jakartaDay, live } from './state.js';
import { evaluate, type Candidate } from './detect.js';
import { feedLabel, threatOf } from './threat.js';
import { isGateway, loadRouters, routers, type RouterRec } from './routers.js';

const n = (v: unknown) => {
  const x = Number(v);
  return Number.isFinite(x) && x > 0 ? Math.round(x) : 0;
};
async function settle<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch {
    return null;
  }
}

interface DevRow {
  mac: string; ip: string | null; name: string | null; hostname: string | null; type: string | null; vendor: string | null;
  router: string | null; port: string | null; intf: string | null; online: boolean; online_since: Date | null;
  router_id: number | null; ap_id: number | null; ap_name: string | null; ssid: string | null; band: string | null;
  rssi: number | null; conn: string | null;
}
interface RUser {
  mac: string; userIp?: string; hostName?: string; ssid?: string; band?: string; rssi?: string; connectType?: string;
  manufacture?: string; deviceAliasName?: string; name?: string; onlinetime?: string;
}

// ---------- perangkat per router ----------
async function routerDevices(r: RouterRec): Promise<DevRow[]> {
  const c = r.client;
  const gw = isGateway(r);
  const [tml, users, arp, lease] = await Promise.all([
    r.caps.clients ? c.sta<{ nt_group?: { nt_info: RTerminal[] }[] }>('net_tml_list', { start: 0, limit: '', group_name: '' }) : null,
    r.caps.users ? settle(c.sta<{ list?: RUser[] }>('user_list')) : null,
    r.caps.arp ? settle(c.sta<{ arpList?: RArp[] }>('arp')) : null,
    r.caps.dhcp ? settle(c.sta<{ List?: RLease[] }>('dhcp_lease')) : null,
  ]);
  const byMac = new Map<string, DevRow>();
  const get = (mac: string) => {
    let d = byMac.get(mac);
    if (!d) {
      d = { mac, ip: null, name: null, hostname: null, type: null, vendor: null, router: null, port: null, intf: null, online: false,
        online_since: null, router_id: gw ? r.id : null, ap_id: null, ap_name: null, ssid: null, band: null, rssi: null, conn: null };
      byMac.set(mac, d);
    }
    return d;
  };
  for (const a of arp?.arpList ?? []) {
    if (!a.hardware || a.hardware === '00:00:00:00:00:00' || !isIP(a.address)) continue;
    const d = get(normMac(a.hardware));
    d.ip = a.address;
    d.intf = a.intf || null;
    d.online = true;
  }
  for (const l of lease?.List ?? []) {
    if (!l.mac || !isIP(l.ip)) continue;
    const d = get(normMac(l.mac));
    d.ip ??= l.ip;
    if (l.hostname && l.hostname !== '*') d.hostname = l.hostname;
  }
  for (const u of users?.list ?? []) {
    if (!u.mac) continue;
    const d = get(normMac(u.mac));
    if (u.userIp && isIP(u.userIp)) d.ip = u.userIp;
    if (u.hostName && u.hostName !== '*') d.hostname ??= u.hostName;
    d.name ??= u.deviceAliasName || u.name || null;
    d.vendor ??= u.manufacture || null;
    d.conn = u.connectType === 'wire' ? 'wire' : u.connectType ? 'wireless' : null;
    if (u.ssid) d.ssid = u.ssid;
    if (u.band) d.band = u.band;
    const rssi = Number(u.rssi);
    if (u.rssi && Number.isFinite(rssi)) d.rssi = rssi;
    d.online = true;
    // Klien yang tersambung ke AP/router Ruijie non-gateway: catat AP-nya.
    if (!gw && d.conn === 'wireless') {
      d.ap_id = r.id;
      d.ap_name = r.name;
    }
  }
  for (const g of tml?.nt_group ?? []) {
    for (const t of g.nt_info ?? []) {
      if (!t.mac) continue;
      const d = get(normMac(t.mac));
      if (isIP(t.ip)) d.ip = t.ip;
      d.name = t.name || d.name;
      d.type = t.type || t.product || null;
      d.vendor = t.mfr || d.vendor;
      d.router = t.dev_name || r.name;
      d.port = t.port || null;
      d.online = t.state === 'online';
      d.online_since = d.online && t.online_ts ? new Date(t.online_ts * 1000) : null;
    }
  }
  if (gw) for (const d of byMac.values()) d.router ??= r.name;
  return [...byMac.values()];
}

/** Gabungkan hasil beberapa router untuk MAC yang sama. */
function mergeRows(all: DevRow[]) {
  const m = new Map<string, DevRow>();
  for (const d of all) {
    const p = m.get(d.mac);
    if (!p) {
      m.set(d.mac, { ...d });
      continue;
    }
    for (const k of Object.keys(d) as (keyof DevRow)[]) {
      if (k === 'online') p.online = p.online || d.online;
      else if (p[k] === null && d[k] !== null) (p as any)[k] = d[k];
    }
    // Info AP lebih spesifik daripada gateway.
    if (d.ap_id) Object.assign(p, { ap_id: d.ap_id, ap_name: d.ap_name, ssid: d.ssid ?? p.ssid, band: d.band ?? p.band, rssi: d.rssi ?? p.rssi, conn: d.conn });
  }
  return [...m.values()];
}

async function saveDevices(rows: DevRow[], now: Date, markOffline: boolean, alertNew: boolean) {
  if (!rows.length) return [] as string[];
  const inserted = await sql<{ mac: string; is_new: boolean }[]>`
    insert into devices ${sql(rows.map((r) => ({ ...r, last_seen: now })))}
    on conflict (mac) do update set
      ip = coalesce(excluded.ip, devices.ip),
      name = coalesce(excluded.name, devices.name),
      hostname = coalesce(excluded.hostname, devices.hostname),
      type = coalesce(excluded.type, devices.type),
      vendor = coalesce(excluded.vendor, devices.vendor),
      router = coalesce(excluded.router, devices.router),
      port = coalesce(excluded.port, devices.port),
      intf = coalesce(excluded.intf, devices.intf),
      router_id = coalesce(excluded.router_id, devices.router_id),
      ap_id = case when excluded.online then excluded.ap_id else devices.ap_id end,
      ap_name = case when excluded.online then excluded.ap_name else devices.ap_name end,
      ssid = coalesce(excluded.ssid, devices.ssid),
      band = coalesce(excluded.band, devices.band),
      rssi = coalesce(excluded.rssi, devices.rssi),
      conn = coalesce(excluded.conn, devices.conn),
      online = excluded.online,
      online_since = case when excluded.online then coalesce(excluded.online_since, devices.online_since) else null end,
      last_seen = case when excluded.online then excluded.last_seen else devices.last_seen end
    returning mac, (xmax = 0) as is_new`;
  if (markOffline) await sql`update devices set online = false, online_since = null where online and mac <> all(${rows.map((r) => r.mac)})`;
  return alertNew ? inserted.filter((r) => r.is_new).map((r) => r.mac) : [];
}

// ---------- trafik (gateway) ----------
async function routerTraffic(r: RouterRec, day: string, macOfIp: Map<string, string>) {
  const c = r.client;
  const [ipDay, appDay, ipAppDay, ipLive, appLive] = await Promise.all([
    c.sta<{ list?: RIpRate[] }>('flow', { func: 'dayIpInfo' }),
    r.caps.apps ? settle(c.sta<{ application?: RApp[] }>('flow', { func: 'dayAppInfo' })) : null,
    r.caps.apps ? settle(c.sta<{ ipDayInfo?: RIpApps[] }>('flow', { func: 'dayAppDetail', ip: [] })) : null,
    settle(c.sta<{ list?: RIpRate[] }>('flow', { func: 'ipInfo' })),
    r.caps.apps ? settle(c.sta<{ application?: RApp[] }>('flow', { func: 'appInfo' })) : null,
  ]);

  const ipRows = (ipDay.list ?? []).filter((x) => isIP(x.ip)).map((x) => ({
    day, ip: x.ip, mac: macOfIp.get(x.ip) ?? null, up_last: n(x.up), down_last: n(x.down), online_sec: n(x.onlineTime),
  }));
  if (ipRows.length) {
    // Penghitung router turun = reset harian router → tambahkan nilai lama ke *_base.
    await sql`
      insert into ip_day ${sql(ipRows)}
      on conflict (day, ip) do update set
        up_base = ip_day.up_base + case when excluded.up_last < ip_day.up_last then ip_day.up_last else 0 end,
        down_base = ip_day.down_base + case when excluded.down_last < ip_day.down_last then ip_day.down_last else 0 end,
        up_last = excluded.up_last, down_last = excluded.down_last,
        mac = coalesce(excluded.mac, ip_day.mac), online_sec = excluded.online_sec, updated_at = now()`;
  }

  const groups = (appDay?.application ?? []).filter((a) => a.app).map((a) => ({ app: a.app, grp: a.group || 'Other' }));
  if (groups.length) await sql`insert into app_groups ${sql(groups)} on conflict (app) do update set grp = excluded.grp`;

  const appRows: { day: string; ip: string; app: string; up_last: number; down_last: number }[] = [];
  for (const x of ipAppDay?.ipDayInfo ?? []) {
    if (!isIP(x.userName)) continue;
    for (const a of x.appInfo ?? []) {
      const up = n(a.up), down = n(a.down);
      if (a.appName && (up || down)) appRows.push({ day, ip: x.userName, app: a.appName, up_last: up, down_last: down });
    }
  }
  for (let i = 0; i < appRows.length; i += 2000) {
    await sql`
      insert into ip_app_day ${sql(appRows.slice(i, i + 2000))}
      on conflict (day, ip, app) do update set
        up_base = ip_app_day.up_base + case when excluded.up_last < ip_app_day.up_last then ip_app_day.up_last else 0 end,
        down_base = ip_app_day.down_base + case when excluded.down_last < ip_app_day.down_last then ip_app_day.down_last else 0 end,
        up_last = excluded.up_last, down_last = excluded.down_last, updated_at = now()`;
  }
  return {
    ipRows, appRows,
    ipRates: (ipLive?.list ?? []).filter((x) => isIP(x.ip)).map((x) => [x.ip, { up: n(x.up), down: n(x.down), sessions: n(x.session) }] as const),
    appRates: (appLive?.application ?? []).map((a) => ({ app: a.app, group: a.group, up: n(a.up), down: n(a.down) })),
  };
}

// ---------- aturan blokir & log URL ----------
export async function refreshAcl(only?: number) {
  for (const r of routers.values()) {
    if (!r.enabled || !r.caps.acl || (only && r.id !== only)) continue;
    const res = await r.client.call<{ list?: RAclRule[] }>('devConfig.get', 'access_ctrl');
    r.acl = res.list ?? [];
  }
  live.acl = [...routers.values()].flatMap((r) => r.acl.map((a) => ({ ...a, routerId: r.id, routerName: r.name })));
  return live.acl;
}

async function routerUrlLog(r: RouterRec) {
  const cfg = await settle(r.client.call<{ enable?: string }>('devConfig.get', 'ca_url_log'));
  r.urlLogEnabled = cfg ? cfg.enable === '1' : null;
  if (!r.urlLogEnabled) return [];
  const res = await settle(r.client.sta<{ list?: Record<string, unknown>[] }>('content_audit', { func: 'ca_get_url_log', index: 1, size: 0 }));
  const rows: { ts: Date; ip: string | null; host: string; url: string | null; threat: string | null }[] = [];
  for (const it of res?.list ?? []) {
    const ip = String(it.i ?? it.ip ?? '');
    const url = String(it.u ?? it.url ?? '');
    if (!url) continue;
    const host = url.replace(/^[a-z]+:\/\//i, '').split(/[/?#]/)[0].toLowerCase();
    const t = it.t ?? it.time ?? it.ts;
    const ts = typeof t === 'number' || /^\d+$/.test(String(t)) ? new Date(Number(t) * (Number(t) > 1e12 ? 1 : 1000))
      : t ? new Date(String(t).replace(' ', 'T') + '+07:00') : new Date(Math.floor(Date.now() / 60_000) * 60_000);
    if (Number.isNaN(ts.getTime())) continue;
    rows.push({ ts, ip: isIP(ip) ? ip : null, host, url: url.slice(0, 500), threat: threatOf(host) });
  }
  for (let i = 0; i < rows.length; i += 2000) await sql`insert into url_log ${sql(rows.slice(i, i + 2000))} on conflict do nothing`;
  return rows.filter((x) => x.threat);
}

// ---------- alarm ----------
export async function upsertAlerts(cands: Candidate[]) {
  for (const c of cands) {
    await sql`
      insert into alerts (key, type, severity, ip, mac, summary, detail)
      values (${c.key}, ${c.type}, ${c.severity}, ${c.ip}, ${c.mac}, ${c.summary}, ${sql.json(c.detail as any)})
      on conflict (key) do update set summary = excluded.summary, detail = excluded.detail, last_at = now(),
        count = alerts.count + 1`;
  }
}

// ---------- satu putaran ----------
let running = false;
export async function pollOnce() {
  if (running) return;
  running = true;
  const now = new Date();
  const day = jakartaDay(now);
  const t0 = Date.now();
  try {
    const active = [...routers.values()].filter((r) => r.enabled);
    if (!active.length) {
      live.error = 'Belum ada router yang terhubung';
      return { routers: 0 };
    }
    const errors: string[] = [];
    const [{ c: deviceCount }] = await sql<{ c: number }[]>`select count(*)::int c from devices`;

    // 1) perangkat dari semua router
    const perRouter = await Promise.all(active.map(async (r) => {
      const s = Date.now();
      try {
        const rows = await routerDevices(r);
        return { r, rows, ok: true, ms: Date.now() - s };
      } catch (e) {
        r.last_error = (e as Error).message;
        errors.push(`${r.name}: ${r.last_error}`);
        return { r, rows: [] as DevRow[], ok: false, ms: Date.now() - s };
      }
    }));
    const rows = mergeRows(perRouter.flatMap((x) => x.rows));
    const alertNew = deviceCount > 0 && perRouter.every((x) => x.ok && x.r.firstPollDone);
    const fresh = await saveDevices(rows, now, perRouter.every((x) => x.ok), alertNew);
    const macOfIp = new Map(rows.filter((r) => r.ip && r.online).map((r) => [r.ip!, r.mac]));

    // 2) trafik dari gateway
    const ipRates = new Map<string, { up: number; down: number; sessions: number }>();
    const appRates = new Map<string, { app: string; group: string; up: number; down: number }>();
    let ipCount = 0, appCount = 0;
    for (const x of perRouter) {
      if (!x.ok || !x.r.caps.flow) continue;
      try {
        const t = await routerTraffic(x.r, day, macOfIp);
        ipCount += t.ipRows.length;
        appCount += t.appRows.length;
        for (const [ip, v] of t.ipRates) ipRates.set(ip, v);
        for (const a of t.appRates) {
          const p = appRates.get(a.app);
          if (p) { p.up += a.up; p.down += a.down; } else appRates.set(a.app, { ...a });
        }
      } catch (e) {
        x.ok = false;
        x.r.last_error = (e as Error).message;
        errors.push(`${x.r.name}: ${x.r.last_error}`);
      }
    }
    live.ipRates = ipRates;
    live.appRates = [...appRates.values()].filter((a) => a.up || a.down).sort((a, b) => b.down + b.up - (a.down + a.up));
    if (perRouter.some((x) => x.ok && x.r.caps.flow)) {
      let up = 0, down = 0;
      for (const v of ipRates.values()) { up += v.up; down += v.down; }
      const ts = new Date(Math.floor(Date.now() / 60_000) * 60_000);
      await sql`insert into traffic_minute (ts, up_bps, down_bps, online) values (${ts}, ${up}, ${down}, ${ipRates.size})
        on conflict (ts) do update set up_bps = excluded.up_bps, down_bps = excluded.down_bps, online = excluded.online`;
    }

    // 3) blokir & log URL
    await settle(refreshAcl());
    const threats = (await Promise.all(perRouter.filter((x) => x.ok && x.r.caps.urllog).map((x) => routerUrlLog(x.r)))).flat();
    const withUrl = active.filter((r) => r.caps.urllog);
    live.urlLogEnabled = withUrl.length ? withUrl.some((r) => r.urlLogEnabled) : null;

    // 4) status router
    for (const x of perRouter) {
      x.r.polledAt = Date.now();
      x.r.pollMs = x.ms;
      if (x.ok) {
        x.r.last_error = null;
        x.r.firstPollDone = true;
        await sql`update routers set last_ok_at = now(), last_error = null where id = ${x.r.id}`;
      } else {
        await sql`update routers set last_error = ${x.r.last_error} where id = ${x.r.id}`;
      }
    }

    // 5) deteksi
    const names = new Map(rows.map((r) => [r.ip, r.name ?? r.hostname]));
    const totals = await sql<{ ip: string; mac: string | null; up: string; down: string }[]>`
      select host(ip) ip, mac, (up_base + up_last)::text up, (down_base + down_last)::text down from ip_day where day = ${day}`;
    const appTotals = await sql<{ ip: string; app: string; up: string; down: string }[]>`
      select host(ip) ip, app, (up_base + up_last)::text up, (down_base + down_last)::text down from ip_app_day where day = ${day}`;
    const cands = evaluate(
      day,
      totals.map((t) => ({ ip: t.ip, mac: t.mac, name: names.get(t.ip) ?? null, up: Number(t.up), down: Number(t.down) })),
      appTotals.map((t) => ({ ip: t.ip, app: t.app, up: Number(t.up), down: Number(t.down) })),
      new Map([...ipRates].map(([ip, v]) => [ip, v.sessions])),
      thresholds,
    );
    for (const mac of fresh) {
      const d = rows.find((r) => r.mac === mac)!;
      cands.push({ key: `new:${mac}`, type: 'new_device', severity: 'info', ip: d.ip, mac,
        summary: `Perangkat baru terhubung: ${d.name ?? d.hostname ?? mac} (${d.ip ?? '-'})${d.ap_name ? ` via ${d.ap_name}` : ''}${isRandomMac(mac) ? ' — MAC acak/privat' : ''}`,
        detail: { vendor: d.vendor, type: d.type, port: d.port, intf: d.intf, ssid: d.ssid } });
    }
    for (const t of threats) {
      cands.push({ key: `threat:${day}:${t.ip}:${t.host}`, type: 'threat', severity: 'critical', ip: t.ip, mac: t.ip ? macOfIp.get(t.ip) ?? null : null,
        summary: `${names.get(t.ip ?? '') ?? t.ip} mengakses ${t.host} (${feedLabel(t.threat!)})`, detail: { host: t.host, feed: t.threat } });
    }
    await upsertAlerts(cands);

    if (live.pollCount % 60 === 0) {
      await sql`delete from traffic_minute where ts < now() - interval '35 days'`;
      await sql`delete from url_log where ts < now() - interval '90 days'`;
      await sql`delete from ip_app_day where day < current_date - 400`;
    }
    live.pollCount++;
    live.polledAt = Date.now();
    live.pollMs = Date.now() - t0;
    live.error = errors.length ? errors.join(' · ') : null;
    return { routers: active.length, devices: rows.length, ips: ipCount, apps: appCount, errors };
  } finally {
    running = false;
  }
}

export function startCollector(log: (msg: string) => void) {
  if (config.collectorOff) return log('Collector dimatikan (COLLECTOR_OFF=true)');
  const tick = () => loadRouters().then(() => pollOnce()).then(
    (r) => r && live.pollCount <= 1 && log(`Polling router: ${JSON.stringify(r)}`),
    (e) => log(`Polling router gagal: ${(e as Error).message}`),
  );
  tick();
  setInterval(tick, config.pollSec * 1000);
}
