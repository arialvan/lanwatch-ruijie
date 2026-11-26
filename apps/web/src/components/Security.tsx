import { useState } from 'react';
import { Ban, BellRing, CheckCheck, Globe, PlugZap, RefreshCw, ShieldAlert, ShieldX, UserX } from 'lucide-react';
import { api, deviceLabel, fmtAgo, fmtNum, type Alert, type Rule, type Status } from '../lib/api';
import { useApp, useData } from '../lib/ctx';
import { TypeIcon } from './TypeIcon';
import { Badge, Button, Card, cn, Empty, inputCls, Modal, Spinner } from './ui';

interface Sec {
  unknown: { mac: string; ip: string | null; label: string | null; type: string | null; vendor: string | null; port: string | null; intf: string | null;
    first_seen: string; last_seen: string; online: boolean; randomMac: boolean; blocked: boolean; live: { up: number; down: number; sessions: number } | null }[];
  threats: { ip: string | null; host: string; threat: string; hits: number; last: string }[];
  urlLogEnabled: boolean | null;
  feeds: Status['feeds'];
  topSessions: { ip: string; sessions: number }[];
}

const TYPE_LABEL: Record<string, string> = {
  new_device: 'Device baru', upload: 'Unggah besar', cloud_upload: 'Unggah ke cloud', ratio: 'Kirim > terima', sessions: 'Koneksi berlebih', threat: 'IP/domain berbahaya',
};

export default function Security({ status }: { status: Status | null }) {
  const { openDevice, notify } = useApp();
  const [showAll, setShowAll] = useState(false);
  const alerts = useData<{ alerts: Alert[] }>(`/alerts${showAll ? '?status=all' : ''}`, [showAll]);
  const sec = useData<Sec>('/security');
  const blocks = useData<{ max: number; rules: Rule[] }>('/blocks');
  const [ipModal, setIpModal] = useState(false);
  const [ip, setIp] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [unblock, setUnblock] = useState<Rule | null>(null);
  const [urlModal, setUrlModal] = useState(false);

  const ack = async (id?: number) => {
    await api(id ? `/alerts/${id}/ack` : '/alerts/ack-all', { method: 'POST' }).catch((e) => notify(e.message, false));
    alerts.reload();
  };
  const blockIp = async () => {
    setBusy(true);
    try {
      await api('/blocks/ip', { method: 'POST', json: { ip, reason } });
      notify(`IP ${ip} diblokir di router`);
      setIpModal(false);
      setIp('');
      setReason('');
      blocks.reload();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setBusy(false);
    }
  };
  const removeRule = async () => {
    if (!unblock) return;
    setBusy(true);
    try {
      await api(`/blocks/${unblock.uuid}`, { method: 'DELETE', json: {} });
      notify('Aturan blokir dihapus');
      setUnblock(null);
      blocks.reload();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setBusy(false);
    }
  };
  const setUrlLog = async (enable: boolean) => {
    setBusy(true);
    try {
      await api('/router/url-log', { method: 'POST', json: { enable } });
      notify(enable ? 'Log URL router dinyalakan' : 'Log URL router dimatikan');
      setUrlModal(false);
      sec.reload();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setBusy(false);
    }
  };

  const sevTone = (s: string) => (s === 'critical' ? 'rose' : s === 'warning' ? 'amber' : 'sky') as 'rose' | 'amber' | 'sky';

  return (
    <div className="space-y-4">
      <Card
        title={<span className="inline-flex items-center gap-2"><BellRing className="size-4 text-rose-500" />Peringatan perilaku mencurigakan</span>}
        action={
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-zinc-500">
              <input type="checkbox" className="accent-teal-600" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />Tampilkan yang sudah dibaca
            </label>
            <Button size="sm" variant="secondary" icon={<CheckCheck className="size-3.5" />} onClick={() => ack()}>Tandai semua dibaca</Button>
          </div>
        }
      >
        {!alerts.data ? <Spinner /> : alerts.data.alerts.length ? (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {alerts.data.alerts.map((a) => (
              <li key={a.id} className={cn('flex flex-wrap items-center gap-2 py-2.5 text-sm', a.status === 'ack' && 'opacity-60')}>
                <Badge tone={sevTone(a.severity)}>{a.severity === 'critical' ? 'Kritis' : a.severity === 'warning' ? 'Waspada' : 'Info'}</Badge>
                <Badge>{TYPE_LABEL[a.type] ?? a.type}</Badge>
                <button onClick={() => (a.mac || a.ip) && openDevice(a.mac ?? a.ip!)} className="min-w-0 flex-1 text-left hover:text-teal-600">{a.summary}</button>
                <span className="text-xs text-zinc-400">{fmtAgo(a.last_at)}</span>
                {a.status === 'open' && <button onClick={() => ack(a.id)} className="rounded-md px-2 py-0.5 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">Dibaca</button>}
              </li>
            ))}
          </ul>
        ) : <Empty>Tidak ada peringatan. 👍</Empty>}
        {status && (
          <p className="mt-3 text-xs text-zinc-500">
            Ambang: unggah ≥ {fmtNum(Math.round((status as any).thresholds?.uploadWarn / 1048576))} MB/hari, unggah ke layanan cloud/transfer file ≥ {fmtNum(Math.round((status as any).thresholds?.cloudUpload / 1048576))} MB,
            kirim &gt; 2× terima, ≥ {(status as any).thresholds?.sessionsWarn} koneksi sekaligus, perangkat baru, dan akses ke domain/IP berbahaya. Ubah di file .env (TH_*).
          </p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span className="inline-flex items-center gap-2"><UserX className="size-4 text-amber-500" />Perangkat belum dikenal ({sec.data?.unknown.filter((u) => u.online).length ?? 0} online)</span>}>
          {!sec.data ? <Spinner /> : sec.data.unknown.length ? (
            <ul className="max-h-[28rem] divide-y divide-zinc-100 overflow-y-auto text-sm dark:divide-zinc-800">
              {sec.data.unknown.map((u) => (
                <li key={u.mac}>
                  <button onClick={() => openDevice(u.mac)} className="flex w-full items-center gap-2 py-2 text-left hover:text-teal-600">
                    <TypeIcon type={u.type} />
                    <span className={cn('size-1.5 shrink-0 rounded-full', u.online ? 'bg-teal-500' : 'bg-zinc-400')} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{u.label ?? 'Tanpa nama'} <span className="text-xs font-normal text-zinc-400">{u.ip}</span></span>
                      <span className="block truncate text-xs text-zinc-500">{u.mac} · {u.vendor || 'vendor tidak dikenal'} · {u.port ?? '-'} · pertama {fmtAgo(u.first_seen)}</span>
                    </span>
                    {u.randomMac && <Badge tone="violet">MAC acak</Badge>}
                    {u.blocked && <Badge tone="rose">diblokir</Badge>}
                  </button>
                </li>
              ))}
            </ul>
          ) : <Empty>Semua perangkat sudah ditandai dikenal.</Empty>}
          <p className="mt-3 text-xs text-zinc-500">Buka perangkat → klik "tandai dikenal" untuk perangkat resmi kantor. Sisanya patut dicek; "MAC acak" biasanya HP dengan fitur privasi Wi-Fi.</p>
        </Card>

        <div className="space-y-4">
          <Card title={<span className="inline-flex items-center gap-2"><Globe className="size-4 text-teal-600" />Akses ke IP/domain berbahaya</span>}
            action={sec.data && (sec.data.urlLogEnabled
              ? <Button size="sm" variant="ghost" onClick={() => setUrlModal(true)}>Log URL: aktif</Button>
              : <Button size="sm" onClick={() => setUrlModal(true)}>Nyalakan log URL</Button>)}>
            {!sec.data ? <Spinner /> : sec.data.urlLogEnabled === false ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Untuk mendeteksi perangkat yang menghubungi domain/IP berbahaya, fitur <b>Log URL</b> router (Content Audit) perlu dinyalakan.
                Setelah aktif, LanWatch mencocokkan setiap situs yang diakses dengan daftar ancaman.
              </p>
            ) : sec.data.threats.length ? (
              <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
                {sec.data.threats.map((t) => (
                  <li key={`${t.ip}-${t.host}`} className="flex items-center gap-2 py-2">
                    <ShieldX className="size-4 shrink-0 text-rose-500" />
                    <button onClick={() => t.ip && openDevice(t.ip)} className="min-w-0 flex-1 truncate text-left"><b>{t.ip}</b> → {t.host}</button>
                    <span className="text-xs text-zinc-400">{t.hits}× · {fmtAgo(t.last)}</span>
                  </li>
                ))}
              </ul>
            ) : <Empty>Belum ada akses ke domain/IP berbahaya (30 hari).</Empty>}
            {sec.data && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                Daftar ancaman:
                {Object.entries(sec.data.feeds).map(([k, f]) => (
                  <Badge key={k} tone={f.error && !f.count ? 'rose' : 'zinc'}>{f.label}: {fmtNum(f.count)}</Badge>
                ))}
                <button className="inline-flex items-center gap-1 hover:text-teal-600" onClick={() => api('/security/feeds/refresh', { method: 'POST' }).then(() => sec.reload())}>
                  <RefreshCw className="size-3" />perbarui
                </button>
              </div>
            )}
          </Card>

          <Card title={<span className="inline-flex items-center gap-2"><ShieldAlert className="size-4 text-amber-500" />Koneksi terbanyak sekarang</span>}>
            {!sec.data ? <Spinner /> : (
              <ul className="space-y-1.5 text-sm">
                {sec.data.topSessions.map((s) => (
                  <li key={s.ip} className="flex items-center gap-2">
                    <button onClick={() => openDevice(s.ip)} className="hover:text-teal-600">{s.ip}</button>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                      <div className={cn('h-full', s.sessions >= ((status as any)?.thresholds?.sessionsWarn ?? 800) ? 'bg-rose-500' : 'bg-teal-500')}
                        style={{ width: `${Math.min(100, (s.sessions / Math.max(1, sec.data!.topSessions[0]?.sessions ?? 1)) * 100)}%` }} />
                    </div>
                    <span className="w-16 text-right text-xs text-zinc-500">{s.sessions}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-zinc-500">Ratusan koneksi dari satu perangkat bisa menandakan pemindaian jaringan, torrent, atau malware.</p>
          </Card>
        </div>
      </div>

      <Card
        title={<span className="inline-flex items-center gap-2"><Ban className="size-4 text-rose-500" />Daftar blokir di router ({blocks.data?.rules.length ?? 0}/{blocks.data?.max ?? 50})</span>}
        action={<Button size="sm" variant="danger" icon={<Ban className="size-3.5" />} onClick={() => setIpModal(true)}>Blokir IP luar</Button>}
      >
        {!blocks.data ? <Spinner /> : blocks.data.rules.length ? (
          <div className="-mx-4 overflow-x-auto sm:-mx-5">
            <table className="w-full min-w-[600px] text-sm">
              <thead className="text-left text-xs text-zinc-500">
                <tr className="border-b border-zinc-200 dark:border-zinc-800">
                  <th className="py-2 pl-4 sm:pl-5">Nama aturan</th><th className="py-2">Sasaran</th><th className="py-2">Aksi</th><th className="py-2">Sumber</th><th className="py-2 pr-4 sm:pr-5" />
                </tr>
              </thead>
              <tbody>
                {blocks.data.rules.map((r) => (
                  <tr key={r.uuid} className="border-b border-zinc-100 dark:border-zinc-800/60">
                    <td className="py-2 pl-4 font-medium sm:pl-5">{r.ruleName}{!r.enable && <Badge className="ml-2">nonaktif</Badge>}</td>
                    <td className="py-2 text-xs">
                      {r.by === 'mac' ? (
                        <button onClick={() => openDevice(r.mac!)} className="text-left hover:text-teal-600">
                          Device {r.device ? deviceLabel({ name: r.device.label, ip: r.device.ip }) : ''} <span className="font-mono text-zinc-400">{r.mac}</span>
                        </button>
                      ) : <>IP {r.srcIP ? `${r.srcIP} → ` : ''}{r.destIP ?? 'semua'}</>}
                    </td>
                    <td className="py-2 text-xs">{r.target === 'REJECT' ? <Badge tone="rose">Tolak → {r.dest}</Badge> : <Badge tone="teal">{r.target}</Badge>}</td>
                    <td className="py-2 text-xs text-zinc-500">{r.byLanWatch ? 'LanWatch' : 'eWeb/manual'} · {r.routerName}</td>
                    <td className="py-2 pr-4 text-right sm:pr-5">
                      {r.target === 'REJECT' && <Button size="sm" variant="ghost" icon={<PlugZap className="size-3.5" />} onClick={() => setUnblock(r)}>Pulihkan</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty>Belum ada aturan blokir.</Empty>}
        <p className="mt-3 text-xs text-zinc-500">Aturan disimpan di Access Control router Ruijie, jadi tetap berlaku walau laptop LanWatch mati.</p>
      </Card>

      <Modal open={ipModal} onClose={() => !busy && setIpModal(false)} title="Blokir IP luar">
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">Semua perangkat kantor tidak akan bisa terhubung ke IP ini.</p>
        <div className="space-y-2">
          <input className={inputCls} placeholder="IP tujuan, mis. 185.220.101.1" value={ip} onChange={(e) => setIp(e.target.value)} autoFocus />
          <input className={inputCls} placeholder="Alasan (wajib)" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setIpModal(false)} disabled={busy}>Batal</Button>
          <Button variant="danger" loading={busy} disabled={!ip || reason.trim().length < 3} onClick={blockIp}>Blokir</Button>
        </div>
      </Modal>
      <Modal open={!!unblock} onClose={() => !busy && setUnblock(null)} title="Hapus aturan blokir?">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">Aturan <b>{unblock?.ruleName}</b> akan dihapus dari router dan aksesnya pulih.</p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setUnblock(null)} disabled={busy}>Batal</Button>
          <Button loading={busy} onClick={removeRule}>Ya, pulihkan</Button>
        </div>
      </Modal>
      <Modal open={urlModal} onClose={() => !busy && setUrlModal(false)} title={sec.data?.urlLogEnabled ? 'Matikan log URL router?' : 'Nyalakan log URL router?'}>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {sec.data?.urlLogEnabled
            ? 'Router berhenti mencatat situs yang dikunjungi; deteksi domain berbahaya tidak berjalan.'
            : 'Router mulai mencatat domain/situs yang dikunjungi setiap perangkat (Content Audit → URL Log). Ini mengubah konfigurasi router dan menambah sedikit beban CPU. Beritahukan kebijakan pemantauan ini kepada karyawan.'}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setUrlModal(false)} disabled={busy}>Batal</Button>
          <Button loading={busy} variant={sec.data?.urlLogEnabled ? 'danger' : 'primary'} onClick={() => setUrlLog(!sec.data?.urlLogEnabled)}>
            {sec.data?.urlLogEnabled ? 'Matikan' : 'Nyalakan'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
