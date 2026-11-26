import { ArrowDown, ArrowUp, BellRing, Laptop, Wifi } from 'lucide-react';
import { fmtBytes, fmtNum, fmtRate, RANGE_LABEL, type AppRow, type IpRow, type Overview as O, type Status } from '../lib/api';
import { useApp, useData } from '../lib/ctx';
import { AreaChart, DailyBars, Legend } from './charts';
import { Badge, Card, Empty, Spinner, Stat, UpDownBar } from './ui';

export default function Overview({ status }: { status: Status | null }) {
  const { range, openDevice, openApp } = useApp();
  const ov = useData<O>(`/overview?range=${range}`);
  const apps = useData<{ apps: AppRow[] }>(`/apps?range=${range}`);
  const ips = useData<{ ips: IpRow[] }>(`/ips?range=${range}`);
  const o = ov.data;
  if (!o) return ov.error ? <Empty>{ov.error}</Empty> : <div className="grid h-64 place-items-center"><Spinner /></div>;
  const topApps = (apps.data?.apps ?? []).slice(0, 8);
  const topIps = (ips.data?.ips ?? []).slice(0, 8);
  const maxApp = Math.max(1, ...topApps.map((a) => a.up + a.down));
  const maxIp = Math.max(1, ...topIps.map((a) => a.up + a.down));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={`Unduh (${RANGE_LABEL[range]})`} value={fmtBytes(o.totals.down)} sub={`sekarang ${fmtRate(o.live.down)}`} icon={<ArrowDown className="size-5" />} tone="teal" />
        <Stat label={`Unggah (${RANGE_LABEL[range]})`} value={fmtBytes(o.totals.up)} sub={`sekarang ${fmtRate(o.live.up)}`} icon={<ArrowUp className="size-5" />} tone="amber" />
        <Stat label="Perangkat online" value={fmtNum(status?.online ?? 0)}
          sub={status ? `${status.unknown} belum ditandai dikenal` : ''} icon={<Laptop className="size-5" />} tone="sky" />
        <Stat label="Peringatan terbuka" value={fmtNum(status?.openAlerts ?? 0)} sub="lihat menu Keamanan" icon={<BellRing className="size-5" />} tone={status?.openAlerts ? 'rose' : 'zinc'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Trafik internet 24 jam terakhir" action={<Legend />} className="lg:col-span-2">
          <AreaChart data={o.series} />
        </Card>
        <Card title={<span className="inline-flex items-center gap-2"><Wifi className="size-4 text-teal-600" />Aplikasi aktif sekarang</span>}>
          {o.live.apps.length ? (
            <ul className="space-y-2.5">
              {o.live.apps.map((a) => (
                <li key={a.app}>
                  <button onClick={() => openApp(a.app)} className="flex w-full items-center justify-between gap-2 text-left text-sm hover:text-teal-600">
                    <span className="truncate">{a.app}</span>
                    <span className="shrink-0 text-xs text-zinc-500">↓ {fmtRate(a.down)} · ↑ {fmtRate(a.up)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Tidak ada aplikasi aktif.</Empty>}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Aplikasi teratas" action={<Legend />}>
          {topApps.length ? (
            <ul className="space-y-3">
              {topApps.map((a, i) => (
                <li key={a.app}>
                  <button onClick={() => openApp(a.app)} className="w-full space-y-1.5 text-left">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="w-5 text-xs text-zinc-400">{i + 1}</span>
                      <span className="truncate font-medium">{a.app}</span>
                      <Badge>{a.group}</Badge>
                      <span className="ml-auto shrink-0 text-xs text-zinc-500">↓ {fmtBytes(a.down)} · ↑ {fmtBytes(a.up)}</span>
                    </div>
                    <div className="pl-7"><UpDownBar up={a.up} down={a.down} max={maxApp} /></div>
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Belum ada data.</Empty>}
        </Card>
        <Card title="Perangkat / IP teratas" action={<Legend />}>
          {topIps.length ? (
            <ul className="space-y-3">
              {topIps.map((d, i) => (
                <li key={d.ip}>
                  <button onClick={() => openDevice(d.ip)} className="w-full space-y-1.5 text-left">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="w-5 text-xs text-zinc-400">{i + 1}</span>
                      <span className="truncate font-medium">{d.name ?? d.ip}</span>
                      <span className="shrink-0 text-xs text-zinc-400">{d.ip}</span>
                      {d.blocked && <Badge tone="rose">diblokir</Badge>}
                      <span className="ml-auto shrink-0 text-xs text-zinc-500">↓ {fmtBytes(d.down)} · ↑ {fmtBytes(d.up)}</span>
                    </div>
                    <div className="pl-7"><UpDownBar up={d.up} down={d.down} max={maxIp} /></div>
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Belum ada data.</Empty>}
        </Card>
      </div>

      <Card title="Pemakaian harian (30 hari)" action={<Legend />}>
        <DailyBars data={o.daily} />
        <p className="mt-2 text-xs text-zinc-500">Riwayat dikumpulkan sejak LanWatch pertama berjalan (hanya saat laptop menyala & tersambung ke jaringan kantor).</p>
      </Card>
    </div>
  );
}
