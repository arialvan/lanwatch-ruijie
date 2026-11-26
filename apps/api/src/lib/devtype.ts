// Jenis perangkat: pilihan manual admin > tebakan dari vendor/nama > jenis dari router Ruijie.
export const DEVICE_TYPES = ['ROUTER', 'CCTV', 'PC', 'MOBILE', 'PRINTER', 'SERVER', 'TV', 'IOT', 'OTHER'] as const;
export type DeviceType = (typeof DEVICE_TYPES)[number];

const RULES: { type: DeviceType; re: RegExp }[] = [
  { type: 'CCTV', re: /hikvision|dahua|ezviz|imou|uniview|hanwha|axis comm|vivotek|reolink|\bipc\b|\bnvr\b|\bdvr\b|xvr|^ds-2cd|^dh-/i },
  { type: 'ROUTER', re: /tenda|tp-?link|ruijie|reyee|mikrotik|ubiquiti|zte corp|fiberhome|huawei technologies.*(ont|router)|totolink|mercusys|netgear|d-link|linksys|^ew\d|^tl-|router|access ?point|\bap\b|\bonu\b|\bont\b/i },
  { type: 'PRINTER', re: /epson|canon|brother|hp.*(laserjet|deskjet|officejet)|printer|kyocera|fuji ?xerox|ricoh/i },
  { type: 'TV', re: /android ?tv|smart ?tv|chromecast|roku|bravia|webos/i },
];

/** Tebak jenis dari vendor & nama (null bila tidak yakin). */
export function guessType(vendor: string | null, ...names: (string | null)[]): DeviceType | null {
  const text = [vendor, ...names].filter(Boolean).join(' ');
  if (!text) return null;
  for (const r of RULES) if (r.re.test(text)) return r.type;
  return null;
}

/** Peta jenis bawaan router Ruijie ke jenis LanWatch. */
function fromRouter(t: string | null): DeviceType | null {
  if (!t) return null;
  const u = t.toUpperCase();
  if (u === 'IPC') return 'CCTV';
  if (u === 'NETWORK') return 'ROUTER';
  return (DEVICE_TYPES as readonly string[]).includes(u) ? (u as DeviceType) : null;
}

export interface TypedDevice { type: string | null; type_override?: string | null; vendor: string | null; name?: string | null; hostname?: string | null }

export function effectiveType(d: TypedDevice): { type: DeviceType | null; typeSource: 'manual' | 'router' | 'auto' | null } {
  if (d.type_override) return { type: d.type_override as DeviceType, typeSource: 'manual' };
  const r = fromRouter(d.type);
  // Router Ruijie sering memberi "PC"/"OTHER" pada router & kamera — tebakan vendor lebih tepat untuk dua jenis itu.
  const g = guessType(d.vendor, d.name ?? null, d.hostname ?? null);
  if (g && (g === 'CCTV' || g === 'ROUTER') && r !== g) return { type: g, typeSource: 'auto' };
  if (r && r !== 'OTHER') return { type: r, typeSource: 'router' };
  if (g) return { type: g, typeSource: 'auto' };
  return { type: r, typeSource: r ? 'router' : null };
}
