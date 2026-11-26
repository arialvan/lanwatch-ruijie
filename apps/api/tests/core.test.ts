import { describe, expect, it } from 'vitest';
import { createDecipheriv, createHash } from 'node:crypto';
import { gibberishEnc, normMac } from '../src/lib/ruijie.js';
import { evaluate, EXFIL_APP_RE } from '../src/lib/detect.js';
import { isRandomMac } from '../src/lib/state.js';
import { ruleName } from '../src/lib/blocks.js';

const MB = 1024 * 1024;
const th = { uploadWarn: 500 * MB, uploadCrit: 2000 * MB, cloudUpload: 100 * MB, ratioMinUp: 200 * MB, ratio: 2, sessionsWarn: 800 };

function gibberishDec(b64: string, pass: string) {
  const buf = Buffer.from(b64, 'base64');
  const salt = buf.subarray(8, 16);
  let d = Buffer.alloc(0), prev = Buffer.alloc(0);
  while (d.length < 48) { prev = createHash('md5').update(Buffer.concat([prev, Buffer.from(pass), salt])).digest(); d = Buffer.concat([d, prev]); }
  const c = createDecipheriv('aes-256-cbc', d.subarray(0, 32), d.subarray(32, 48));
  return Buffer.concat([c.update(buf.subarray(16)), c.final()]).toString('utf8');
}

describe('ruijie', () => {
  it('enkripsi password format OpenSSL Salted__ dapat dibuka kembali', () => {
    const enc = gibberishEnc('rahasia-123', '0a398efcbb884bad11f6e01a10e68eb5');
    expect(Buffer.from(enc, 'base64').subarray(0, 8).toString()).toBe('Salted__');
    expect(gibberishDec(enc, '0a398efcbb884bad11f6e01a10e68eb5')).toBe('rahasia-123');
  });
  it('normalisasi MAC', () => {
    expect(normMac('7C-4D-8F-98-08-29')).toBe('7c:4d:8f:98:08:29');
  });
  it('MAC acak', () => {
    expect(isRandomMac('6e:a0:fe:ab:6c:6e')).toBe(true);
    expect(isRandomMac('7c:4d:8f:98:08:29')).toBe(false);
  });
  it('nama aturan router aman & berawalan LW-', () => {
    expect(ruleName('Laptop Keuangan – Budi!')).toBe('LW-Laptop-Keuangan-Budi');
    expect(ruleName('x'.repeat(50)).length).toBe(28);
  });
});

describe('deteksi', () => {
  it('unggah besar, rasio, cloud, koneksi', () => {
    const c = evaluate('2026-11-25',
      [{ ip: '192.168.21.5', mac: 'aa', name: 'PC-A', up: 2500 * MB, down: 100 * MB },
       { ip: '192.168.21.6', mac: 'bb', name: null, up: 10 * MB, down: 900 * MB }],
      [{ ip: '192.168.21.6', app: 'Drive', up: 150 * MB, down: 1 * MB }, { ip: '192.168.21.6', app: 'YouTube', up: 300 * MB, down: 1 }],
      new Map([['192.168.21.7', 900]]), th);
    const types = c.map((x) => `${x.type}:${x.ip}:${x.severity}`);
    expect(types).toContain('upload:192.168.21.5:critical');
    expect(types).toContain('ratio:192.168.21.5:warning');
    expect(types).toContain('cloud_upload:192.168.21.6:warning');
    expect(types).toContain('sessions:192.168.21.7:warning');
    expect(types.some((t) => t.includes('YouTube'))).toBe(false);
  });
  it('daftar aplikasi pengiriman data', () => {
    for (const a of ['Drive', 'Dropbox', 'OneDrive', 'WeTransfer', 'Telegram', 'WhatsApp', 'GitHub']) expect(EXFIL_APP_RE.test(a)).toBe(true);
    for (const a of ['YouTube', 'Xbox', 'Online-Game', 'HTTPS', 'Facebook']) expect(EXFIL_APP_RE.test(a)).toBe(false);
  });
});

import { effectiveType } from '../src/lib/devtype.js';
describe('jenis perangkat', () => {
  it('manual > tebakan vendor CCTV/Router > router', () => {
    expect(effectiveType({ type: 'PC', type_override: 'SERVER', vendor: null })).toEqual({ type: 'SERVER', typeSource: 'manual' });
    expect(effectiveType({ type: null, vendor: 'Hangzhou Hikvision Digital Technology Co.,Ltd.' }).type).toBe('CCTV');
    expect(effectiveType({ type: 'IPC', vendor: 'Zhejiang Dahua Technology Co., Ltd.' })).toEqual({ type: 'CCTV', typeSource: 'router' });
    expect(effectiveType({ type: 'OTHER', vendor: 'Tenda Technology Co.,Ltd.Dongguan branch', name: 'tenda' }).type).toBe('ROUTER');
    expect(effectiveType({ type: null, vendor: null, name: 'EW1200G-PRO-9A927C' }).type).toBe('ROUTER');
    expect(effectiveType({ type: 'PC', vendor: 'TP-LINK TECHNOLOGIES CO.,LTD.', name: 'TL-WR940N' }).type).toBe('ROUTER');
    expect(effectiveType({ type: 'MOBILE', vendor: 'Samsung', name: 'Galaxy-A36-5G' })).toEqual({ type: 'MOBILE', typeSource: 'router' });
    expect(effectiveType({ type: null, vendor: null })).toEqual({ type: null, typeSource: null });
  });
});

import { decryptSecret, encryptSecret } from '../src/lib/secret.js';
import { normHost } from '../src/lib/routers.js';
describe('router', () => {
  it('password router terenkripsi & dapat dibuka, acak tiap kali', () => {
    process.env.SESSION_SECRET ??= 'x'.repeat(40);
    const a = encryptSecret('rahasia'), b = encryptSecret('rahasia');
    expect(a).not.toBe(b);
    expect(a).not.toContain('rahasia');
    expect(decryptSecret(a)).toBe('rahasia');
    // Ubah tag autentikasi → harus ditolak (GCM).
    const parts = a.split(':');
    const tag = Buffer.from(parts[2], 'base64');
    tag[0] ^= 0xff;
    parts[2] = tag.toString('base64');
    expect(() => decryptSecret(parts.join(':'))).toThrow();
  });
  it('normalisasi host', () => {
    expect(normHost('192.168.21.9')).toBe('http://192.168.21.9');
    expect(normHost('https://192.168.21.1/cgi-bin/luci/')).toBe('https://192.168.21.1');
  });
});
