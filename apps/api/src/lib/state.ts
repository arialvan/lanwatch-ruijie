// State langsung (di memori) gabungan semua router, dari polling terakhir.
import type { RAclRule } from './ruijie.js';

export interface LiveIp { up: number; down: number; sessions: number }
export interface LiveApp { app: string; group: string; up: number; down: number }
export type AclEntry = RAclRule & { routerId: number; routerName: string };

export const live = {
  polledAt: 0,
  pollMs: 0,
  ipRates: new Map<string, LiveIp>(),
  appRates: [] as LiveApp[],
  acl: [] as AclEntry[],
  aclMax: 50,
  urlLogEnabled: null as boolean | null,
  error: null as string | null,
  pollCount: 0,
};

/** Tanggal (YYYY-MM-DD) zona Asia/Jakarta. */
export function jakartaDay(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(d);
}

/** MAC acak/privat (bit "locally administered" pada oktet pertama) — umum di HP modern. */
export function isRandomMac(mac: string) {
  const b = parseInt(mac.slice(0, 2), 16);
  return Number.isFinite(b) && (b & 0x02) === 0x02;
}

/** Aturan blokir yang dibuat LanWatch diberi awalan ini pada ruleName. */
export const RULE_PREFIX = 'LW-';
