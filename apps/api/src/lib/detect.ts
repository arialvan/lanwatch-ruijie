// Aturan deteksi perilaku mencurigakan (fungsi murni agar mudah diuji).
import type { Thresholds } from '../config.js';

export interface Candidate {
  key: string;
  type: 'new_device' | 'upload' | 'cloud_upload' | 'ratio' | 'sessions' | 'threat';
  severity: 'info' | 'warning' | 'critical';
  ip: string | null;
  mac: string | null;
  summary: string;
  detail: Record<string, unknown>;
}

export interface IpTotal { ip: string; mac: string | null; name: string | null; up: number; down: number }
export interface IpAppTotal { ip: string; app: string; up: number; down: number }

/** Aplikasi tempat data bisa dikirim keluar (penyimpanan awan, transfer file, pesan dengan lampiran). */
export const EXFIL_APP_RE =
  /drive|dropbox|sharepoint|wetransfer|^mega|icloud|^box$|baidu(pan|yun|netdisk)|terabox|mediafire|pcloud|send-?anywhere|telegram|whatsapp|wechat|^line$|github|gitlab|bitbucket|ftp|filezilla|anydesk|teamviewer/i;

export const fmtBytes = (n: number) => {
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
};

const who = (t: { ip: string; name?: string | null }) => (t.name ? `${t.name} (${t.ip})` : t.ip);

export function evaluate(
  day: string,
  ips: IpTotal[],
  ipApps: IpAppTotal[],
  sessions: Map<string, number>,
  th: Thresholds,
): Candidate[] {
  const out: Candidate[] = [];
  const byIp = new Map(ips.map((t) => [t.ip, t]));

  for (const t of ips) {
    if (t.up >= th.uploadCrit) {
      out.push({ key: `upload:${day}:${t.ip}:crit`, type: 'upload', severity: 'critical', ip: t.ip, mac: t.mac,
        summary: `${who(t)} mengunggah ${fmtBytes(t.up)} hari ini`, detail: { up: t.up, down: t.down } });
    } else if (t.up >= th.uploadWarn) {
      out.push({ key: `upload:${day}:${t.ip}:warn`, type: 'upload', severity: 'warning', ip: t.ip, mac: t.mac,
        summary: `${who(t)} mengunggah ${fmtBytes(t.up)} hari ini`, detail: { up: t.up, down: t.down } });
    }
    if (t.up >= th.ratioMinUp && t.up > t.down * th.ratio) {
      out.push({ key: `ratio:${day}:${t.ip}`, type: 'ratio', severity: 'warning', ip: t.ip, mac: t.mac,
        summary: `${who(t)} lebih banyak mengirim (${fmtBytes(t.up)}) daripada menerima (${fmtBytes(t.down)})`,
        detail: { up: t.up, down: t.down } });
    }
  }

  for (const a of ipApps) {
    if (a.up < th.cloudUpload || !EXFIL_APP_RE.test(a.app)) continue;
    const t = byIp.get(a.ip);
    out.push({ key: `cloud:${day}:${a.ip}:${a.app}`, type: 'cloud_upload', severity: a.up >= th.uploadWarn ? 'critical' : 'warning',
      ip: a.ip, mac: t?.mac ?? null,
      summary: `${who({ ip: a.ip, name: t?.name })} mengunggah ${fmtBytes(a.up)} ke ${a.app}`,
      detail: { app: a.app, up: a.up, down: a.down } });
  }

  for (const [ip, n] of sessions) {
    if (n < th.sessionsWarn) continue;
    const t = byIp.get(ip);
    out.push({ key: `sessions:${day}:${ip}`, type: 'sessions', severity: n >= th.sessionsWarn * 3 ? 'critical' : 'warning',
      ip, mac: t?.mac ?? null,
      summary: `${who({ ip, name: t?.name })} membuka ${n} koneksi sekaligus (indikasi pemindaian/malware)`,
      detail: { sessions: n } });
  }
  return out;
}
