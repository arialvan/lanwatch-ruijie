import { fmtBytes, RANGE_LABEL, TYPE_LABEL } from '../lib/api';
import { useApp, useData } from '../lib/ctx';
import { Legend } from './charts';
import { Badge, Drawer, Empty, Spinner, UpDownBar } from './ui';

interface R { app: string; ips: { ip: string; up: number; down: number; mac: string | null; name: string | null; alias: string | null; type: string | null }[] }

export default function AppDrawer({ app, onClose }: { app: string | null; onClose: () => void }) {
  const { range, openDevice } = useApp();
  const { data } = useData<R>(app ? `/apps/${encodeURIComponent(app)}?range=${range}` : null);
  const d = data?.app === app ? data : null;
  const max = Math.max(1, ...(d?.ips ?? []).map((x) => x.up + x.down));
  return (
    <Drawer open={!!app} onClose={onClose} title={<div><div className="text-base font-semibold">{app}</div><div className="text-xs text-zinc-500">Pengguna aplikasi · {RANGE_LABEL[range]}</div></div>}>
      {!d ? <div className="grid h-40 place-items-center"><Spinner /></div> : d.ips.length ? (
        <>
          <div className="mb-3 flex justify-end"><Legend /></div>
          <ul className="space-y-3">
            {d.ips.map((x, i) => (
              <li key={x.ip}>
                <button onClick={() => openDevice(x.mac ?? x.ip)} className="w-full space-y-1.5 text-left">
                  <div className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-xs text-zinc-400">{i + 1}</span>
                    <span className="truncate font-medium">{x.alias || x.name || x.ip}</span>
                    <span className="text-xs text-zinc-400">{x.ip}</span>
                    {x.type && <Badge>{TYPE_LABEL[x.type] ?? x.type}</Badge>}
                    <span className="ml-auto shrink-0 text-xs text-zinc-500">↓ {fmtBytes(x.down)} · ↑ {fmtBytes(x.up)}</span>
                  </div>
                  <div className="pl-7"><UpDownBar up={x.up} down={x.down} max={max} /></div>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : <Empty>Tidak ada pengguna.</Empty>}
    </Drawer>
  );
}
