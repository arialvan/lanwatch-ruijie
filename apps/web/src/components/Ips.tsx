import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DEVICE_TYPES, fmtBytes, fmtRate, TYPE_LABEL, type IpRow } from '../lib/api';
import { TypeIcon } from './TypeIcon';
import { useApp, useData } from '../lib/ctx';
import { Legend } from './charts';
import { Badge, Card, cn, Empty, inputCls, Spinner, UpDownBar } from './ui';

type Sort = 'total' | 'up' | 'down' | 'live';

export default function Ips() {
  const { range, openDevice } = useApp();
  const { data, error } = useData<{ ips: IpRow[] }>(`/ips?range=${range}`);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('total');
  const [onlyOnline, setOnlyOnline] = useState(false);
  const [type, setType] = useState('');
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of data?.ips ?? []) m.set(d.type ?? '', (m.get(d.type ?? '') ?? 0) + 1);
    return m;
  }, [data]);
  const rows = useMemo(() => {
    const s = q.toLowerCase();
    const list = (data?.ips ?? []).filter((d) =>
      (!onlyOnline || d.online) &&
      (!type || (type === '-' ? !d.type : d.type === type)) &&
      (!s || [d.ip, d.name, d.mac, d.vendor, d.deviceName].some((v) => v?.toLowerCase().includes(s))));
    const key = (d: IpRow) => (sort === 'total' ? d.up + d.down : sort === 'live' ? (d.live?.up ?? 0) + (d.live?.down ?? 0) : d[sort]);
    return [...list].sort((a, b) => key(b) - key(a));
  }, [data, q, sort, onlyOnline, type]);
  if (!data) return error ? <Empty>{error}</Empty> : <div className="grid h-64 place-items-center"><Spinner /></div>;
  const max = Math.max(1, ...rows.map((a) => a.up + a.down));
  return (
    <Card title={`${rows.length} IP`} action={<Legend />}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <input className={cn(inputCls, 'pl-9')} placeholder="Cari IP, nama device, MAC, vendor…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={cn(inputCls, 'w-auto')} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="total">Urut: total data</option>
          <option value="up">Urut: unggah terbesar</option>
          <option value="down">Urut: unduh terbesar</option>
          <option value="live">Urut: paling aktif sekarang</option>
        </select>
        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" className="accent-teal-600" checked={onlyOnline} onChange={(e) => setOnlyOnline(e.target.checked)} /> Hanya online
        </label>
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {[['', 'Semua', data.ips.length] as const,
          ...DEVICE_TYPES.filter((t) => counts.get(t)).map((t) => [t, TYPE_LABEL[t], counts.get(t)!] as const),
          ...(counts.get('') ? [['-', 'Belum diketahui', counts.get('')!] as const] : [])].map(([k, label, n]) => (
          <button key={k} onClick={() => setType(k)}
            className={cn('inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-1 text-xs font-medium ring-1 ring-inset transition',
              type === k ? 'bg-teal-600 text-white ring-teal-600' : 'bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-700')}>
            {k ? <TypeIcon type={k === '-' ? null : k} className="size-5" /> : <span className="w-1" />}
            {label} <span className="opacity-70">{n}</span>
          </button>
        ))}
      </div>
      {rows.length ? (
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="w-10 py-2 pl-4 sm:pl-5">#</th>
                <th className="py-2">Perangkat</th>
                <th className="py-2">Jalur</th>
                <th className="py-2 text-right">Unduh</th>
                <th className="py-2 text-right">Unggah</th>
                <th className="py-2 pr-4 text-right sm:pr-5">Sekarang</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d, i) => (
                <tr key={d.ip} onClick={() => openDevice(d.mac ?? d.ip)} className="cursor-pointer border-b border-zinc-100 hover:bg-zinc-50 dark:border-zinc-800/60 dark:hover:bg-zinc-800/40">
                  <td className="py-2.5 pl-4 text-xs text-zinc-400 sm:pl-5">{i + 1}</td>
                  <td className="py-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TypeIcon type={d.type} />
                      <span className={cn('size-1.5 rounded-full', d.online ? 'bg-teal-500' : 'bg-zinc-300 dark:bg-zinc-600')} />
                      <span className="font-medium">{d.name ?? 'Tanpa nama'}</span>
                      <span className="text-xs text-zinc-500">{d.ip}</span>
                                            {d.blocked && <Badge tone="rose">diblokir</Badge>}
                      {!d.known && d.mac && <Badge tone="amber">belum dikenal</Badge>}
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-400">{[d.mac, d.vendor].filter(Boolean).join(' · ') || '-'}</div>
                    <div className="mt-1.5 max-w-xs"><UpDownBar up={d.up} down={d.down} max={max} /></div>
                  </td>
                  <td className="py-2.5 text-xs text-zinc-500">
                    {d.router ? `${d.router} · ${d.port ?? '-'}` : '-'}
                    {(d.apName || d.ssid) && <div className="text-sky-600 dark:text-sky-400">{[d.apName, d.ssid && `SSID ${d.ssid}`].filter(Boolean).join(' · ')}</div>}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap text-teal-700 dark:text-teal-400">{fmtBytes(d.down)}</td>
                  <td className="py-2.5 text-right whitespace-nowrap text-amber-700 dark:text-amber-400">{fmtBytes(d.up)}</td>
                  <td className="py-2.5 pr-4 text-right text-xs whitespace-nowrap text-zinc-500 sm:pr-5">
                    {d.live && (d.live.up || d.live.down) ? <>↓ {fmtRate(d.live.down)}<br />↑ {fmtRate(d.live.up)}</> : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>Tidak ada IP yang cocok.</Empty>}
    </Card>
  );
}
