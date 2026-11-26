// Enkripsi password router di database (AES-256-GCM). Kunci = ROUTER_KEY atau turunan SESSION_SECRET.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

function key() {
  const base = process.env.ROUTER_KEY || process.env.SESSION_SECRET || '';
  if (base.length < 16) throw new Error('SESSION_SECRET/ROUTER_KEY belum diisi');
  return createHash('sha256').update(`lanwatch-router:${base}`).digest();
}

export function encryptSecret(plain: string) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1:${iv.toString('base64')}:${c.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
}

export function decryptSecret(blob: string) {
  const [v, iv, tag, data] = blob.split(':');
  if (v !== 'v1') throw new Error('Format rahasia tidak dikenal');
  const d = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(data, 'base64')), d.final()]).toString('utf8');
}
