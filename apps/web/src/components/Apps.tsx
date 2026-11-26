import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { fmtBytes, fmtRate, type AppRow } from '../lib/api';
import { useApp, useData } from '../lib/ctx';
import { Legend } from './charts';
import { Badge, Card, cn, Empty, inputCls, Spinner, UpDownBar } from './ui';

type Sort = 'total' | 'up' | 'down' | 'ips';

export default function Apps() {
  const { range, openApp } = useApp();
  const { data, error } = useData<{ apps: AppRow[] }>(`/apps?range=${range}`);
  const [q, setQ] = useState('');
  const [group, setGroup] = useState('');
  const [sort, setSort] = useState<Sort>('total');
  const groups = useMemo(() => [...new Set((data?.apps ?? []).map((a) => a.group))].sort(), [data]);
  const rows = useMemo(() => {
    const list = (data?.apps ?? []).filter((a) => (!q || a.app.toLowerCase().includes(q.toLowerCase())) && (!group || a.group === group));
    const key = (a: AppRow) => (sort === 'total' ? a.up + a.down : sort === 'ips' ? a.ips : a[sort]);
    return [...list].sort((a, b) => key(b) - key(a));
  }, [data, q, group, sort]);
  if (!data) return error ? <Empty>{error}</Empty> : <div className="grid h-64 place-items-center"><Spinner /></div>;
  const max = Math.max(1, ...rows.map((a) => a.up + a.down));
  return (
    <Card
      title={`${rows.length} aplikasi`}
      action={<Legend />}
    >
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" />
          <input className={cn(inputCls, 'pl-9')} placeholder="Cari aplikasi…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={cn(inputCls, 'w-auto')} value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">Semua kategori</option>
          {groups.map((g) => <option key={g}>{g}</option>)}
        </select>
        <select className={cn(inputCls, 'w-auto')} value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
          <option value="total">Urut: total data</option>
          <option value="up">Urut: unggah terbesar</option>
          <option value="down">Urut: unduh terbesar</option>
          <option value="ips">Urut: jumlah pengguna</option>
        </select>
      </div>
      {rows.length ? (
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="w-10 py-2 pl-4 sm:pl-5">#</th>
                <th className="py-2">Aplikasi</th>
                <th className="py-2 text-right">Unduh</th>
                <th className="py-2 text-right">Unggah</th>
                <th className="py-2 text-right">Pengguna</th>
                <th className="py-2 pr-4 text-right sm:pr-5">Sekarang</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a, i) => (
                <tr key={a.app} onClick={() => openApp(a.app)} className="cursor-pointer border-b border-zinc-100 hover:bg-zinc-50 dark:border-zinc-800/60 dark:hover:bg-zinc-800/40">
                  <td className="py-2.5 pl-4 text-xs text-zinc-400 sm:pl-5">{i + 1}</td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="font-medium">{a.app}</span>
                      <Badge>{a.group}</Badge>
                    </div>
                    <div className="mt-1.5 max-w-xs"><UpDownBar up={a.up} down={a.down} max={max} /></div>
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap text-teal-700 dark:text-teal-400">{fmtBytes(a.down)}</td>
                  <td className="py-2.5 text-right whitespace-nowrap text-amber-700 dark:text-amber-400">{fmtBytes(a.up)}</td>
                  <td className="py-2.5 text-right">{a.ips}</td>
                  <td className="py-2.5 pr-4 text-right text-xs whitespace-nowrap text-zinc-500 sm:pr-5">
                    {a.liveDown || a.liveUp ? `↓ ${fmtRate(a.liveDown)} ↑ ${fmtRate(a.liveUp)}` : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>Tidak ada aplikasi yang cocok.</Empty>}
      <p className="mt-3 text-xs text-zinc-500">
        Nama aplikasi dikenali oleh mesin DPI router Ruijie. "HTTPS", "HTTP-BROWSE", "OTHER-UDP" = trafik yang tidak dapat dikenali aplikasinya.
      </p>
    </Card>
  );
}
