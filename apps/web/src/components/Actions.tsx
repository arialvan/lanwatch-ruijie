import { fmtDateTime } from '../lib/api';
import { useData } from '../lib/ctx';
import { Badge, Card, Empty, Spinner } from './ui';

interface A { id: number; ts: string; actor: string; action: string; target: string; reason: string | null; ok: boolean; error: string | null }
const LABEL: Record<string, string> = {
  block_device: 'Matikan akses device', unblock_device: 'Pulihkan akses device', block_ip: 'Blokir IP luar', unblock_ip: 'Hapus blokir IP',
  url_log_on: 'Nyalakan log URL', url_log_off: 'Matikan log URL', router_add: 'Hubungkan router', router_delete: 'Lepas router',
};

export default function Actions() {
  const { data } = useData<{ actions: A[] }>('/actions');
  return (
    <Card title="Jejak tindakan admin">
      {!data ? <Spinner /> : data.actions.length ? (
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-zinc-500">
              <tr className="border-b border-zinc-200 dark:border-zinc-800">
                <th className="py-2 pl-4 sm:pl-5">Waktu</th><th className="py-2">Tindakan</th><th className="py-2">Sasaran</th><th className="py-2">Alasan</th><th className="py-2">Oleh</th><th className="py-2 pr-4 sm:pr-5">Hasil</th>
              </tr>
            </thead>
            <tbody>
              {data.actions.map((a) => (
                <tr key={a.id} className="border-b border-zinc-100 dark:border-zinc-800/60">
                  <td className="py-2 pl-4 text-xs whitespace-nowrap text-zinc-500 sm:pl-5">{fmtDateTime(a.ts)}</td>
                  <td className="py-2">{LABEL[a.action] ?? a.action}</td>
                  <td className="py-2 font-mono text-xs">{a.target}</td>
                  <td className="py-2 text-xs">{a.reason ?? '-'}</td>
                  <td className="py-2 text-xs text-zinc-500">{a.actor}</td>
                  <td className="py-2 pr-4 text-xs sm:pr-5">{a.ok ? <Badge tone="teal">berhasil</Badge> : <Badge tone="rose" className="max-w-xs truncate">{a.error ?? 'gagal'}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>Belum ada tindakan.</Empty>}
    </Card>
  );
}
