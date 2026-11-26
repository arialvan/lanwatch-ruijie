import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';

export const COOKIE = 'lw_session';
const TTL_MS = 12 * 3600_000;

export function sha256(s: string) {
  return crypto.createHash('sha256').update(s).digest('hex');
}

function safeEqual(a: string, b: string) {
  const ha = Buffer.from(sha256(a));
  const hb = Buffer.from(sha256(b));
  return crypto.timingSafeEqual(ha, hb);
}

export function checkCredentials(email: string, password: string) {
  if (!config.adminEmail || !config.adminPassword) return false;
  // Evaluasi keduanya agar waktu respon tidak membocorkan mana yang salah.
  const e = safeEqual(email.trim().toLowerCase(), config.adminEmail.toLowerCase());
  const p = safeEqual(password, config.adminPassword);
  return e && p;
}

export function issueSession(reply: FastifyReply) {
  const exp = Date.now() + TTL_MS;
  reply.setCookie(COOKIE, `admin.${exp}`, {
    path: '/',
    httpOnly: true,
    sameSite: 'strict',
    secure: config.secureCookie,
    signed: true,
    maxAge: TTL_MS / 1000,
  });
}

export function sessionUser(req: FastifyRequest): string | null {
  const raw = req.cookies[COOKIE];
  if (!raw) return null;
  const u = req.unsignCookie(raw);
  if (!u.valid || !u.value) return null;
  const [user, exp] = u.value.split('.');
  if (!exp || Number(exp) < Date.now()) return null;
  return user;
}

export async function requireSession(req: FastifyRequest, reply: FastifyReply) {
  if (!sessionUser(req)) return reply.code(401).send({ error: 'unauthorized' });
}

/** Batas percobaan login sederhana per IP. */
const attempts = new Map<string, number[]>();
export function loginAllowed(ip: string, now = Date.now()) {
  const arr = (attempts.get(ip) ?? []).filter((t) => now - t < 60_000);
  arr.push(now);
  attempts.set(ip, arr);
  return arr.length <= 10;
}
