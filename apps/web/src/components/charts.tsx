// Grafik SVG ringan (tanpa pustaka): area 24 jam & batang harian.
import { useMemo, useState } from 'react';
import { fmtBytes, fmtRate } from '../lib/api';

export function AreaChart({ data }: { data: { ts: string; up: number; down: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 800, H = 180, P = 4;
  const max = Math.max(1, ...data.map((d) => Math.max(d.up, d.down)));
  const x = (i: number) => P + (i / Math.max(1, data.length - 1)) * (W - 2 * P);
  const y = (v: number) => H - P - (v / max) * (H - 2 * P - 14);
  const path = (k: 'up' | 'down') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join('');
  const area = (k: 'up' | 'down') => `${path(k)}L${x(data.length - 1)},${H - P}L${x(0)},${H - P}Z`;
  if (data.length < 2) return <div className="grid h-44 place-items-center text-sm text-zinc-500">Data grafik terkumpul setiap menit — tunggu beberapa saat.</div>;
  const h = hover !== null ? data[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full" preserveAspectRatio="none"
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setHover(Math.round(((e.clientX - r.left) / r.width) * (data.length - 1)));
        }}
        onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="gd" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#14b8a6" stopOpacity="0.35" /><stop offset="1" stopColor="#14b8a6" stopOpacity="0" /></linearGradient>
          <linearGradient id="gu" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#f59e0b" stopOpacity="0.3" /><stop offset="1" stopColor="#f59e0b" stopOpacity="0" /></linearGradient>
        </defs>
        <path d={area('down')} fill="url(#gd)" />
        <path d={path('down')} fill="none" stroke="#14b8a6" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        <path d={area('up')} fill="url(#gu)" />
        <path d={path('up')} fill="none" stroke="#f59e0b" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} stroke="currentColor" className="text-zinc-300 dark:text-zinc-700" vectorEffect="non-scaling-stroke" />}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-1 right-2 rounded-lg bg-white/90 px-2.5 py-1.5 text-xs shadow ring-1 ring-zinc-200 dark:bg-zinc-900/90 dark:ring-zinc-700">
          <div className="font-medium">{new Date(h.ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })}</div>
          <div className="text-teal-600 dark:text-teal-400">↓ {fmtRate(h.down)}</div>
          <div className="text-amber-600 dark:text-amber-400">↑ {fmtRate(h.up)}</div>
        </div>
      )}
      <div className="mt-1 flex justify-between text-[11px] text-zinc-400">
        <span>{new Date(data[0].ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })}</span>
        <span>puncak {fmtRate(max)}</span>
        <span>sekarang</span>
      </div>
    </div>
  );
}

export function DailyBars({ data }: { data: { day: string; up: number; down: number }[] }) {
  const max = useMemo(() => Math.max(1, ...data.map((d) => d.up + d.down)), [data]);
  if (!data.length) return <div className="grid h-36 place-items-center text-sm text-zinc-500">Belum ada data harian.</div>;
  return (
    <div className="flex h-36 items-end gap-1">
      {data.map((d) => (
        <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.day}\n↓ ${fmtBytes(d.down)}\n↑ ${fmtBytes(d.up)}`}>
          <div className="w-full rounded-t-sm bg-amber-500/80" style={{ height: `${(d.up / max) * 100}%` }} />
          <div className="w-full bg-teal-500/80 group-hover:bg-teal-500" style={{ height: `${(d.down / max) * 100}%` }} />
        </div>
      ))}
    </div>
  );
}

export function Legend() {
  return (
    <div className="flex items-center gap-3 text-xs text-zinc-500">
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-teal-500" />Unduh</span>
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-amber-500" />Unggah</span>
    </div>
  );
}
