// Daftar ancaman publik (diunduh harian, disimpan di data/threat): domain malware & IP C2/Tor.
import fs from 'node:fs';
import path from 'node:path';
import { isIP } from 'node:net';
import { config } from '../config.js';

const FEEDS = [
  // Cermin domain URLhaus (abuse.ch kini menolak unduhan hostfile tanpa kunci → HTTP 410).
  { id: 'urlhaus', label: 'URLhaus (domain malware)', url: 'https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-domains.txt', kind: 'host' as const },
  { id: 'feodo', label: 'Feodo Tracker (IP C2 botnet)', url: 'https://feodotracker.abuse.ch/downloads/ipblocklist.txt', kind: 'ip' as const },
  { id: 'ipsum', label: 'IPsum (IP penyerang, ≥3 daftar)', url: 'https://raw.githubusercontent.com/stamparm/ipsum/master/levels/3.txt', kind: 'ip' as const },
  { id: 'tor', label: 'Tor exit node', url: 'https://check.torproject.org/torbulkexitlist', kind: 'ip' as const },
];

const hosts = new Map<string, string>(); // host -> feed id
const ips = new Map<string, string>();
export const feedStatus: Record<string, { label: string; count: number; updatedAt: string | null; error: string | null }> = {};
for (const f of FEEDS) feedStatus[f.id] = { label: f.label, count: 0, updatedAt: null, error: null };

const dir = () => path.join(config.dataDir, 'threat');

function load(id: string, kind: 'host' | 'ip', text: string) {
  const target = kind === 'host' ? hosts : ips;
  let n = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    // hostfile: "127.0.0.1\tdomain"
    const tok = line.split(/\s+/).pop()!.toLowerCase();
    if (kind === 'ip' ? isIP(tok) : tok.includes('.') && tok !== 'localhost') {
      target.set(tok, id);
      n++;
    }
  }
  return n;
}

export async function refreshFeeds(force = false) {
  fs.mkdirSync(dir(), { recursive: true });
  hosts.clear();
  ips.clear();
  for (const f of FEEDS) {
    const file = path.join(dir(), `${f.id}.txt`);
    const st = feedStatus[f.id];
    try {
      const age = fs.existsSync(file) ? Date.now() - fs.statSync(file).mtimeMs : Infinity;
      if (force || age > 24 * 3600_000) {
        const r = await fetch(f.url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'lanwatch/0.1' } });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        fs.writeFileSync(file, await r.text());
      }
      st.count = load(f.id, f.kind, fs.readFileSync(file, 'utf8'));
      st.updatedAt = new Date(fs.statSync(file).mtimeMs).toISOString();
      st.error = null;
    } catch (e) {
      st.error = (e as Error).message;
      if (fs.existsSync(file)) st.count = load(f.id, f.kind, fs.readFileSync(file, 'utf8'));
    }
  }
}

/** Cocokkan host/IP tujuan dengan daftar ancaman; juga mencocokkan domain induk (a.b.evil.com → evil.com). */
export function threatOf(hostOrIp: string): string | null {
  const h = hostOrIp.toLowerCase().replace(/:\d+$/, '');
  if (isIP(h)) return ips.get(h) ?? null;
  const parts = h.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    const hit = hosts.get(parts.slice(i).join('.'));
    if (hit) return hit;
  }
  return null;
}

export const feedLabel = (id: string) => feedStatus[id]?.label ?? id;
