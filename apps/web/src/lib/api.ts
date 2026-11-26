export class Unauthorized extends Error {}

export async function api<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const r = await fetch(`/api/v1${path}`, {
    credentials: 'same-origin',
    ...rest,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
    headers: { ...(json !== undefined ? { 'content-type': 'application/json' } : {}), ...rest.headers },
  });
  if (r.status === 401) throw new Unauthorized();
  if (!r.ok) throw new Error((await r.json().catch(() => ({})))?.error ?? `HTTP ${r.status}`);
  return r.json();
}

export type Range = 'today' | '7d' | '30d';
export const RANGE_LABEL: Record<Range, string> = { today: 'Hari ini', '7d': '7 hari', '30d': '30 hari' };

export function fmtBytes(n: number, digits = 1) {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('id-ID', { maximumFractionDigits: v >= 100 || i === 0 ? 0 : digits })} ${u[i]}`;
}
/** Laju realtime dari router dalam bit/detik (eWeb membagi 1024 per tingkat: bps/Kbps/Mbps). */
export function fmtRate(bps: number) {
  const u = ['bps', 'Kbps', 'Mbps', 'Gbps'];
  let i = 0;
  let v = bps;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString('id-ID', { maximumFractionDigits: v >= 100 || i === 0 ? 0 : 1 })} ${u[i]}`;
}
export const fmtNum = (n: number) => n.toLocaleString('id-ID');

export function fmtDur(sec: number) {
  if (sec < 60) return `${sec} dtk`;
  const m = Math.floor(sec / 60);
  if (m < 60) return `${m} mnt`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} j ${m % 60} m` : `${Math.floor(h / 24)} hr ${h % 24} j`;
}

export function fmtAgo(t: string | number | null | undefined) {
  if (!t) return '-';
  const s = Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 1000));
  if (s < 60) return `${s} dtk lalu`;
  if (s < 3600) return `${Math.floor(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return `${Math.floor(s / 86400)} hari lalu`;
}

export const fmtDateTime = (t: string | number) =>
  new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

// ---------- tipe ----------
export interface Status {
  routers: RouterInfo[];
  error: string | null;
  canBlock: boolean;
  hasTraffic: boolean;
  polledAt: number | null; pollMs: number; pollSec: number;
  devices: number; online: number; unknown: number; openAlerts: number;
  acl: { used: number; max: number };
  urlLogEnabled: boolean | null;
  feeds: Record<string, { label: string; count: number; updatedAt: string | null; error: string | null }>;
}
export interface AppRow { app: string; group: string; up: number; down: number; ips: number; liveUp: number; liveDown: number }
export interface LiveIp { up: number; down: number; sessions: number }
export interface IpRow {
  ip: string; up: number; down: number; onlineSec: number; mac: string | null; name: string | null; deviceName: string | null;
  type: string | null; typeSource: string | null; vendor: string | null; known: boolean; online: boolean; port: string | null; router: string | null;
  apName: string | null; ssid: string | null; conn: string | null;
  live: LiveIp | null; blocked: boolean;
}
export interface Overview {
  totals: { up: number; down: number; ips: number };
  live: { up: number; down: number; ips: number; apps: { app: string; group: string; up: number; down: number }[] };
  series: { ts: string; up: number; down: number; online: number }[];
  daily: { day: string; up: number; down: number }[];
}
export interface Device {
  mac: string; ip: string | null; name: string | null; hostname: string | null; alias: string | null; type: string | null;
  vendor: string | null; router: string | null; port: string | null; intf: string | null; online: boolean;
  online_since: string | null; known: boolean; note: string | null; first_seen: string; last_seen: string; randomMac: boolean;
  type_override: string | null; typeSource: string | null; routerType: string | null; guessedType: string | null;
  ap_name: string | null; ssid: string | null; band: string | null; rssi: number | null; conn: string | null;
}
export interface DeviceDetail {
  ip: string | null;
  device: Device | null;
  blocked: { uuid: string; ruleName: string; byLanWatch: boolean } | null;
  protected: boolean;
  live: LiveIp | null;
  apps: { app: string; group: string; up: number; down: number }[];
  daily: { day: string; up: number; down: number }[];
  domains: { host: string; hits: number; last: string; threat: string | null }[];
  urlLogEnabled: boolean | null;
  alerts: Alert[];
}
export interface Alert {
  id: number; type: string; severity: 'info' | 'warning' | 'critical'; ip?: string | null; mac?: string | null;
  summary: string; count: number; status: 'open' | 'ack'; first_at: string; last_at: string;
}
export interface Rule {
  uuid: string; ruleName: string; enable: boolean; by: string; target: string; mac: string | null; srcIP: string | null;
  destIP: string | null; dest: string; byLanWatch: boolean; routerName: string; device: { label: string | null; ip: string | null } | null;
}

export const deviceLabel = (d: { alias?: string | null; name?: string | null; hostname?: string | null; mac?: string | null; ip?: string | null }) =>
  d.alias || d.name || d.hostname || d.ip || d.mac || '-';

export const DEVICE_TYPES = ['ROUTER', 'CCTV', 'PC', 'MOBILE', 'PRINTER', 'SERVER', 'TV', 'IOT', 'OTHER'] as const;
export const TYPE_LABEL: Record<string, string> = {
  ROUTER: 'Router/AP', CCTV: 'CCTV', PC: 'Komputer', MOBILE: 'HP', PRINTER: 'Printer', SERVER: 'Server/NAS',
  TV: 'TV/Media', IOT: 'IoT/Smart', OTHER: 'Lainnya', IPC: 'CCTV', NETWORK: 'Router/AP',
};
export const TYPE_SOURCE_LABEL: Record<string, string> = { manual: 'dipilih admin', router: 'dari router', auto: 'tebakan vendor' };

export type CapKey = 'clients' | 'users' | 'arp' | 'dhcp' | 'flow' | 'apps' | 'acl' | 'urllog';
export const CAP_LABEL: Record<CapKey, string> = {
  clients: 'Daftar perangkat', users: 'Klien Wi-Fi/kabel', arp: 'Tabel ARP', dhcp: 'DHCP', flow: 'Trafik per IP',
  apps: 'Statistik aplikasi', acl: 'Blokir akses', urllog: 'Log URL',
};
export interface RouterInfo {
  id: number; name: string; host: string; username: string; model: string | null; productType: string | null; os: string | null;
  forwardMode: string | null; caps: Partial<Record<CapKey, boolean>>; enabled: boolean; gateway: boolean;
  lastOkAt: string | null; lastError: string | null; polledAt: number | null; pollMs: number; acl: number | null; urlLogEnabled: boolean | null;
}
export interface FoundRouter {
  host: string; ip: string; ruijie: boolean; model: string | null; os: string | null; kind: string | null;
  loginSupported: boolean; connectedId: number | null; source: string;
}
export interface ProbeResult {
  host?: string;
  info: { model: string | null; productType: string | null; os: string | null; forwardMode: string | null };
  caps: Record<CapKey, boolean>;
  detail: Record<string, { ok: boolean; count: number | null; error?: string }>;
}
export const KIND_LABEL: Record<string, string> = { egw: 'Gateway', ehr: 'Router', ap: 'Access point', esw: 'Switch', ac: 'Controller' };
