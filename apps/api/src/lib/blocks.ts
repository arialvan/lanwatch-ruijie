// Blokir/pulihkan akses lewat "Access Control" router (aturan REJECT LAN→WAN).
// Device diblokir per MAC di gateway yang dilewatinya. IP luar diblokir di semua gateway yang mendukung blokir.
import { isIP } from 'node:net';
import { sql } from '../db.js';
import { refreshAcl } from './collector.js';
import { live, RULE_PREFIX, type AclEntry } from './state.js';
import { normMac, RouterError, type RAclRule } from './ruijie.js';
import { isGateway, routers, type RouterRec } from './routers.js';

export class BlockError extends Error {}

const MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/;
const ACL_MAX = 50;

/** Nama aturan: huruf/angka/-, maks 28 karakter (batas aman eWeb). */
export function ruleName(label: string) {
  const clean = label.normalize('NFKD').replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return (RULE_PREFIX + (clean || 'blok')).slice(0, 28);
}

function timeGroup(r: RouterRec) {
  // Pakai nama grup waktu "sepanjang waktu" yang sama dengan aturan yang sudah ada di router itu.
  return r.acl.find((x) => x.type === 'cycle' && x.tmngtName)?.tmngtName ?? '所有时段';
}

async function audit(actor: string, action: string, target: string, reason: string | null, ok: boolean, error?: string) {
  await sql`insert into actions (actor, action, target, reason, ok, error) values (${actor}, ${action}, ${target}, ${reason}, ${ok}, ${error ?? null})`;
}

export function findMacRule(mac: string): AclEntry | undefined {
  return live.acl.find((r) => r.by === 'mac' && r.target === 'REJECT' && normMac(r.mac ?? '') === mac && r.dest === 'wan');
}
const findIpRule = (ip: string, routerId: number) => live.acl.find((r) => r.routerId === routerId && r.by === 'ip' && r.target === 'REJECT' && r.destIP === ip);

const aclRouters = () => [...routers.values()].filter((r) => r.enabled && r.caps.acl && isGateway(r));

async function addRule(r: RouterRec, rule: Partial<RAclRule>) {
  await refreshAcl(r.id);
  if (r.acl.length >= ACL_MAX) throw new BlockError(`Aturan Access Control di ${r.name} penuh (${r.acl.length}/${ACL_MAX}). Hapus aturan lama dulu.`);
  await r.client.call('devConfig.add', 'access_ctrl', { list: [rule] });
  await refreshAcl(r.id);
}

/** Gateway untuk memblokir device: gateway tempat device tercatat, atau gateway pertama yang mendukung blokir. */
async function gatewayFor(mac: string) {
  const [d] = await sql<{ router_id: number | null }[]>`select router_id from devices where mac = ${mac}`;
  const list = aclRouters();
  return list.find((r) => r.id === d?.router_id) ?? list[0];
}

export async function blockDevice(macRaw: string, label: string, reason: string, actor: string, protect: string[]) {
  const mac = normMac(macRaw);
  if (!MAC_RE.test(mac)) throw new BlockError('MAC tidak valid');
  if (protect.includes(mac)) throw new BlockError('Perangkat ini dilindungi (komputer LanWatch) dan tidak boleh diblokir');
  const r = await gatewayFor(mac);
  if (!r) throw new BlockError('Tidak ada router terhubung yang mendukung blokir akses');
  await refreshAcl();
  if (findMacRule(mac)) throw new BlockError('Perangkat ini sudah diblokir');
  try {
    await addRule(r, {
      enable: '1', src: 'lan', dest: 'wan', by: 'mac', mac, target: 'REJECT', proto: 'all', netProto: 'ipv4',
      srcIP: '', destIP: '', srcPort: '', destPort: '', state: '0', type: 'cycle', tmngtName: timeGroup(r), ruleName: ruleName(label),
    } as Partial<RAclRule>);
    if (!findMacRule(mac)) throw new BlockError('Router menerima perintah tetapi aturan tidak muncul — cek di eWeb');
    await audit(actor, 'block_device', mac, `${reason} [${r.name}]`, true);
  } catch (e) {
    await audit(actor, 'block_device', mac, reason, false, (e as Error).message);
    throw e instanceof RouterError ? new BlockError((e as Error).message) : e;
  }
}

export async function blockIp(ipRaw: string, reason: string, actor: string) {
  const ip = ipRaw.trim();
  if (isIP(ip) !== 4) throw new BlockError('Masukkan alamat IPv4 tujuan yang valid');
  if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)/.test(ip)) throw new BlockError('IP lokal tidak bisa diblokir sebagai IP luar; blokir perangkatnya');
  const list = aclRouters();
  if (!list.length) throw new BlockError('Tidak ada router terhubung yang mendukung blokir akses');
  await refreshAcl();
  const todo = list.filter((r) => !findIpRule(ip, r.id));
  if (!todo.length) throw new BlockError('IP ini sudah diblokir');
  const done: string[] = [];
  try {
    for (const r of todo) {
      await addRule(r, {
        enable: '1', src: 'lan', dest: 'wan', by: 'ip', mac: '', target: 'REJECT', proto: 'all', netProto: 'ipv4',
        srcIP: '', destIP: ip, srcPort: '', destPort: '', state: '0', type: 'cycle', tmngtName: timeGroup(r), ruleName: ruleName(`IP-${ip.replace(/\./g, '-')}`),
      } as Partial<RAclRule>);
      if (!findIpRule(ip, r.id)) throw new BlockError(`${r.name} menerima perintah tetapi aturan tidak muncul — cek di eWeb`);
      done.push(r.name);
    }
    await audit(actor, 'block_ip', ip, `${reason} [${done.join(', ')}]`, true);
  } catch (e) {
    await audit(actor, 'block_ip', ip, reason, false, (e as Error).message + (done.length ? ` (sudah: ${done.join(', ')})` : ''));
    throw e instanceof RouterError ? new BlockError((e as Error).message) : e;
  }
}

export async function removeRule(uuid: string, actor: string, reason: string | null) {
  await refreshAcl();
  const rule = live.acl.find((x) => x.uuid === uuid);
  if (!rule) throw new BlockError('Aturan tidak ditemukan di router');
  const r = routers.get(rule.routerId);
  if (!r) throw new BlockError('Router pemilik aturan tidak terhubung');
  const target = rule.by === 'mac' ? normMac(rule.mac ?? '') : rule.destIP || rule.srcIP || rule.ruleName;
  const action = rule.by === 'mac' ? 'unblock_device' : 'unblock_ip';
  try {
    await r.client.call('devConfig.del', 'access_ctrl', { uuid: [uuid] });
    await refreshAcl(r.id);
    if (live.acl.some((x) => x.uuid === uuid)) throw new BlockError('Router belum menghapus aturan — cek di eWeb');
    await audit(actor, action, target, reason ? `${reason} [${r.name}]` : `[${r.name}]`, true);
  } catch (e) {
    await audit(actor, action, target, reason, false, (e as Error).message);
    throw e instanceof RouterError ? new BlockError((e as Error).message) : e;
  }
}
