// Daftar router Ruijie Reyee yang terhubung: pencarian di LAN, deteksi kemampuan, simpan kredensial terenkripsi.
import net, { isIP } from 'node:net';
import os from 'node:os';
import { config } from '../config.js';
import { sql } from '../db.js';
import { RuijieClient, RouterError, type RAclRule } from './ruijie.js';
import { decryptSecret, encryptSecret } from './secret.js';

export interface Caps {
  clients: boolean; users: boolean; arp: boolean; dhcp: boolean; flow: boolean; apps: boolean; acl: boolean; urllog: boolean;
}
export const CAP_LABEL: Record<keyof Caps, string> = {
  clients: 'Daftar perangkat', users: 'Klien Wi-Fi/kabel', arp: 'Tabel ARP', dhcp: 'DHCP', flow: 'Trafik per IP',
  apps: 'Statistik aplikasi', acl: 'Blokir akses', urllog: 'Log URL',
};

export interface RouterRec {
  id: number; name: string; host: string; username: string; model: string | null; product_type: string | null;
  os_version: string | null; forward_mode: string | null; caps: Partial<Caps>; enabled: boolean;
  last_ok_at: Date | null; last_error: string | null;
  client: RuijieClient;
  // state langsung
  polledAt: number; pollMs: number; acl: RAclRule[]; urlLogEnabled: boolean | null; firstPollDone: boolean;
}

export const routers = new Map<number, RouterRec>();

export const isGateway = (r: Pick<RouterRec, 'product_type' | 'caps'>) => r.product_type === 'egw' || !!r.caps.flow;

export function normHost(input: string) {
  let h = input.trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(h)) h = `http://${h}`;
  const u = new URL(h);
  return `${u.protocol}//${u.host}`;
}

function makeClient(host: string, username: string, password: string) {
  return new RuijieClient(host, username, password);
}

export async function loadRouters() {
  const rows = await sql<any[]>`select * from routers order by id`;
  const keep = new Set<number>();
  for (const r of rows) {
    keep.add(r.id);
    const prev = routers.get(r.id);
    let client = prev?.client;
    if (!client || prev!.host !== r.host || prev!.username !== r.username || (prev as any)._enc !== r.password_enc) {
      client = makeClient(r.host, r.username, decryptSecret(r.password_enc));
    }
    routers.set(r.id, {
      ...r, client, _enc: r.password_enc,
      polledAt: prev?.polledAt ?? 0, pollMs: prev?.pollMs ?? 0, acl: prev?.acl ?? [], urlLogEnabled: prev?.urlLogEnabled ?? null,
      firstPollDone: prev?.firstPollDone ?? !!r.last_ok_at,
    } as RouterRec);
  }
  for (const id of [...routers.keys()]) if (!keep.has(id)) routers.delete(id);
}

/** Pindahkan router dari .env (versi awal) ke database bila tabel masih kosong. */
export async function bootstrapFromEnv(log: (m: string) => void) {
  const [{ c }] = await sql<{ c: number }[]>`select count(*)::int c from routers`;
  if (c > 0 || !config.ruijie.password || !config.ruijie.host) return;
  const host = normHost(config.ruijie.host);
  const client = makeClient(host, config.ruijie.user, config.ruijie.password);
  try {
    const p = await probeRouter(client);
    await sql`insert into routers (name, host, username, password_enc, model, product_type, os_version, forward_mode, caps, last_ok_at)
      values (${p.info.model ?? 'Gateway'}, ${host}, ${config.ruijie.user}, ${encryptSecret(config.ruijie.password)}, ${p.info.model},
        ${p.info.productType}, ${p.info.os}, ${p.info.forwardMode}, ${sql.json(p.caps as any)}, now())`;
    // Perangkat lama dicatat lewat gateway ini.
    await sql`update devices set router_id = (select id from routers where host = ${host}) where router_id is null`;
    log(`Router ${host} dipindahkan dari .env ke database (RUIJIE_PASSWORD di .env boleh dikosongkan).`);
  } catch (e) {
    log(`Gagal memindahkan router dari .env: ${(e as Error).message}`);
  }
}

// ---------- pencarian ----------
export interface Found {
  host: string; ip: string; ruijie: boolean; model: string | null; os: string | null; kind: string | null;
  loginSupported: boolean; connectedId: number | null; source: string;
}

async function fetchText(url: string, ms: number) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), redirect: 'follow' });
  return r.text();
}

/** Baca halaman login eWeb tanpa login: model, versi ReyeeOS, jenis perangkat. */
export async function identify(ip: string, ms = 2500): Promise<Omit<Found, 'connectedId' | 'source'> | null> {
  for (const proto of ['http', 'https']) {
    try {
      const t = await fetchText(`${proto}://${ip}/cgi-bin/luci/`, ms);
      const ruijie = /Ruijie|ReyeeOS|eWeb/i.test(t);
      if (!ruijie && proto === 'http') continue;
      if (!ruijie) return null;
      return {
        host: `${proto}://${ip}`,
        ip,
        ruijie,
        model: t.match(/class="device-name">\s*([^<]+?)\s*</)?.[1] ?? null,
        os: t.match(/ReyeeOS [0-9.]+/)?.[0] ?? null,
        kind: t.match(/class="device-icon\s+([a-z]+)/)?.[1] ?? null,
        loginSupported: /GibberishAES\.enc/.test(t),
      };
    } catch {
      /* coba protokol berikutnya */
    }
  }
  return null;
}

function hostSubnets() {
  const out = new Set<string>();
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list ?? []) {
      if (i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.') || i.address.startsWith('172.')) continue;
      out.add(i.address.split('.').slice(0, 3).join('.'));
    }
  }
  return [...out];
}

export async function discover(extraCidr?: string): Promise<Found[]> {
  const cands = new Map<string, string>(); // ip -> sumber
  const add = (ip: string | null | undefined, src: string) => {
    if (ip && isIP(ip) === 4 && !cands.has(ip)) cands.set(ip, src);
  };
  for (const r of routers.values()) add(new URL(r.host).hostname, 'terhubung');
  if (config.ruijie.host) add(new URL(normHost(config.ruijie.host)).hostname, 'gateway (.env)');
  // Subnet yang disebut di .env (berguna saat berjalan di Docker, yang tidak bisa melihat jaringan laptop).
  for (const s of (process.env.LAN_SUBNETS ?? '').split(',').map((x) => x.trim()).filter(Boolean)) {
    add(`${s.split('/')[0].split('.').slice(0, 3).join('.')}.1`, 'LAN_SUBNETS');
  }
  // Alamat bawaan umum: Reyee (192.168.110.1) & router pada umumnya.
  for (const ip of ['192.168.110.1', '192.168.1.1', '192.168.0.1', '192.168.10.1', '10.0.0.1', '10.10.10.1']) add(ip, 'alamat umum');
  const vend = await sql<{ ip: string }[]>`
    select host(ip) ip from devices where ip is not null and (vendor ~* 'ruijie|reyee' or coalesce(name, hostname, '') ~* '^(EW|EG|RG|EAP|ES|EST|RAP)[0-9-]')`;
  for (const v of vend) add(v.ip, 'vendor Ruijie');
  // Gateway .1 dari setiap subnet yang terlihat.
  const subnets = new Set<string>(hostSubnets());
  for (const s of await sql<{ p: string }[]>`select distinct split_part(host(ip), '.', 1) || '.' || split_part(host(ip), '.', 2) || '.' || split_part(host(ip), '.', 3) p from devices where family(ip) = 4`) subnets.add(s.p);
  for (const s of subnets) add(`${s}.1`, 'gateway subnet');
  // Pemindaian subnet yang diminta (maks /22).
  if (extraCidr) {
    const m = extraCidr.trim().match(/^(\d+\.\d+\.\d+)\.(\d+)(?:\/(\d+))?$/);
    if (!m) throw new RouterError('Format subnet salah, contoh: 192.168.21.0/24');
    const bits = Number(m[3] ?? 24);
    if (bits < 22 || bits > 30) throw new RouterError('Subnet terlalu besar/kecil (gunakan /22 s.d. /30)');
    const [a, b, c] = m[1].split('.').map(Number);
    const base = ((a << 24) | (b << 16) | (c << 8) | Number(m[2])) >>> 0;
    const mask = bits === 32 ? 0xffffffff : (0xffffffff << (32 - bits)) >>> 0;
    const net = (base & mask) >>> 0;
    const size = 2 ** (32 - bits);
    for (let i = 1; i < size - 1; i++) {
      const n = (net + i) >>> 0;
      add(`${n >>> 24}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`, `pindai ${extraCidr}`);
    }
  }
  const list = [...cands];
  const found: Found[] = [];
  const connected = new Map([...routers.values()].map((r) => [new URL(r.host).hostname, r.id]));
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(64, list.length) }, async () => {
    while (i < list.length) {
      const [ip, src] = list[i++];
      // Cek port web cepat dulu; eWeb perangkat kecil (mis. EW1200G) bisa butuh ~3 dtk untuk membalas halaman.
      if (!(await portOpen(ip, 80, 900)) && !(await portOpen(ip, 443, 600))) continue;
      const f = await identify(ip, 7000);
      if (f) found.push({ ...f, connectedId: connected.get(ip) ?? null, source: src });
    }
  }));
  // Gateway yang sama sering terlihat di beberapa VLAN (.1 tiap subnet) → tandai sebagai antarmuka router yang sudah terhubung.
  for (const f of found) {
    if (f.connectedId) continue;
    for (const r of routers.values()) {
      if (r.model !== f.model || !r.os_version || !f.os || !r.os_version.startsWith(f.os)) continue;
      const prefix = f.ip.split('.').slice(0, 3).join('.');
      const [hit] = await sql`select 1 from devices where router_id = ${r.id} and host(ip) like ${prefix + '.%'} limit 1`;
      if (hit) {
        f.connectedId = r.id;
        f.source = `antarmuka lain dari ${r.name}`;
        break;
      }
    }
  }
  return found.sort((x, y) => Number(!!x.connectedId) - Number(!!y.connectedId) || x.ip.localeCompare(y.ip, undefined, { numeric: true }));
}

function portOpen(ip: string, port: number, ms: number) {
  return new Promise<boolean>((resolve) => {
    const s = net.connect({ host: ip, port });
    const done = (ok: boolean) => {
      s.destroy();
      resolve(ok);
    };
    s.setTimeout(ms, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

// ---------- deteksi kemampuan ----------
export interface ProbeResult {
  info: { model: string | null; productType: string | null; os: string | null; forwardMode: string | null };
  caps: Caps;
  detail: Record<string, { ok: boolean; count: number | null; error?: string }>;
}

export async function probeRouter(client: RuijieClient): Promise<ProbeResult> {
  await client.login(); // galat login dilempar apa adanya
  const sys = await client.sta<any>('sysinfo').catch(() => null);
  const tests: [keyof Caps, () => Promise<unknown>, (d: any) => unknown[] | null][] = [
    ['clients', () => client.sta('net_tml_list', { start: 0, limit: '', group_name: '' }), (d) => (Array.isArray(d?.nt_group) ? d.nt_group.flatMap((g: any) => g.nt_info ?? []) : null)],
    ['users', () => client.sta('user_list'), (d) => (Array.isArray(d?.list) ? d.list : null)],
    ['arp', () => client.sta('arp'), (d) => (Array.isArray(d?.arpList) ? d.arpList : null)],
    ['dhcp', () => client.sta('dhcp_lease'), (d) => (Array.isArray(d?.List) ? d.List : null)],
    ['flow', () => client.sta('flow', { func: 'dayIpInfo' }), (d) => (Array.isArray(d?.list) ? d.list : null)],
    ['apps', () => client.sta('flow', { func: 'dayAppInfo' }), (d) => (Array.isArray(d?.application) ? d.application : null)],
    ['acl', () => client.call('devConfig.get', 'access_ctrl'), (d) => (Array.isArray(d?.list) ? d.list : null)],
    ['urllog', () => client.call('devConfig.get', 'ca_url_log'), (d) => (d && 'enable' in d ? [] : null)],
  ];
  const caps = {} as Caps;
  const detail: ProbeResult['detail'] = {};
  for (const [k, run, pick] of tests) {
    try {
      const arr = pick(await run());
      caps[k] = arr !== null;
      detail[k] = { ok: arr !== null, count: arr ? arr.length : null };
    } catch (e) {
      caps[k] = false;
      detail[k] = { ok: false, count: null, error: (e as Error).message };
    }
  }
  return {
    info: {
      model: sys?.model || sys?.product_class || null,
      productType: sys?.productType || null,
      os: sys?.software_version?.match(/ReyeeOS [0-9.]+/)?.[0] ?? sys?.software_version ?? null,
      forwardMode: sys?.forwardMode || null,
    },
    caps,
    detail,
  };
}

/** Uji kredensial tanpa menyimpan. */
export async function testConnection(hostRaw: string, username: string, password: string) {
  const host = normHost(hostRaw);
  return { host, ...(await probeRouter(makeClient(host, username || 'admin', password))) };
}

export async function addRouter(input: { host: string; username?: string; password: string; name?: string }) {
  const host = normHost(input.host);
  const username = input.username?.trim() || 'admin';
  if (!input.password) throw new RouterError('Password router wajib diisi');
  const [dup] = await sql`select id from routers where host = ${host}`;
  if (dup) throw new RouterError('Router ini sudah terhubung');
  const p = await probeRouter(makeClient(host, username, input.password));
  const name = input.name?.trim() || p.info.model || new URL(host).hostname;
  const [row] = await sql<{ id: number }[]>`
    insert into routers (name, host, username, password_enc, model, product_type, os_version, forward_mode, caps, last_ok_at)
    values (${name}, ${host}, ${username}, ${encryptSecret(input.password)}, ${p.info.model}, ${p.info.productType}, ${p.info.os},
      ${p.info.forwardMode}, ${sql.json(p.caps as any)}, now())
    returning id`;
  await loadRouters();
  return { id: row.id, ...p };
}

export async function updateRouter(id: number, input: { name?: string; password?: string; username?: string; enabled?: boolean }) {
  const r = routers.get(id);
  if (!r) throw new RouterError('Router tidak ditemukan');
  if (input.password) {
    // Uji password baru dulu sebelum disimpan.
    await probeRouter(makeClient(r.host, input.username?.trim() || r.username, input.password));
  }
  await sql`update routers set
    name = ${input.name?.trim() || r.name},
    username = ${input.username?.trim() || r.username},
    password_enc = ${input.password ? encryptSecret(input.password) : sql`password_enc`},
    enabled = ${input.enabled ?? r.enabled}
    where id = ${id}`;
  await loadRouters();
}

export async function reprobe(id: number) {
  const r = routers.get(id);
  if (!r) throw new RouterError('Router tidak ditemukan');
  const p = await probeRouter(r.client);
  await sql`update routers set model = ${p.info.model}, product_type = ${p.info.productType}, os_version = ${p.info.os},
    forward_mode = ${p.info.forwardMode}, caps = ${sql.json(p.caps as any)}, last_ok_at = now(), last_error = null where id = ${id}`;
  await loadRouters();
  return p;
}

export async function deleteRouter(id: number) {
  await sql`delete from routers where id = ${id}`;
  await loadRouters();
}

export function routerDto(r: RouterRec) {
  return {
    id: r.id, name: r.name, host: r.host, username: r.username, model: r.model, productType: r.product_type,
    os: r.os_version, forwardMode: r.forward_mode, caps: r.caps, enabled: r.enabled, gateway: isGateway(r),
    lastOkAt: r.last_ok_at, lastError: r.last_error, polledAt: r.polledAt || null, pollMs: r.pollMs,
    acl: r.caps.acl ? r.acl.length : null, urlLogEnabled: r.urlLogEnabled,
  };
}
