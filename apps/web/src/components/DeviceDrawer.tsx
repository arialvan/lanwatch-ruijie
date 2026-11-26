import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Ban, Check, Globe, Pencil, PlugZap, Router, ShieldCheck, TriangleAlert } from 'lucide-react';
import { api, deviceLabel, fmtAgo, fmtBytes, fmtDateTime, fmtRate, DEVICE_TYPES, RANGE_LABEL, TYPE_LABEL, TYPE_SOURCE_LABEL, type DeviceDetail } from '../lib/api';
import { TypeIcon } from './TypeIcon';
import { useApp, useData } from '../lib/ctx';
import { DailyBars, Legend } from './charts';
import { Badge, Button, cn, Drawer, Empty, inputCls, Modal, Spinner, UpDownBar } from './ui';

export default function DeviceDrawer({ deviceKey, onClose }: { deviceKey: string | null; onClose: () => void }) {
  const { range, notify } = useApp();
  const { data, reload } = useData<DeviceDetail>(deviceKey ? `/devices/${encodeURIComponent(deviceKey)}?range=${range}` : null);
  const d = data && deviceKey && (data.device?.mac === deviceKey || data.ip === deviceKey) ? data : null;
  const dev = d?.device;
  const [confirm, setConfirm] = useState<'block' | 'unblock' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [alias, setAlias] = useState('');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState('');
  const [view, setView] = useState<'up' | 'down'>('up');

  useEffect(() => {
    setAlias(dev?.alias ?? '');
    setNote(dev?.note ?? '');
    setKind(dev?.type_override ?? '');
    setEdit(false);
  }, [dev?.mac, dev?.alias, dev?.note, dev?.type_override]);

  const doBlock = async () => {
    if (!dev) return;
    setBusy(true);
    try {
      if (confirm === 'block') await api(`/devices/${dev.mac}/block`, { method: 'POST', json: { reason } });
      else await api(`/devices/${dev.mac}/block`, { method: 'DELETE', json: { reason } });
      notify(confirm === 'block' ? 'Akses internet perangkat dimatikan' : 'Akses internet perangkat dipulihkan');
      setConfirm(null);
      setReason('');
      reload();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setBusy(false);
    }
  };

  const save = async (patch: Record<string, unknown>) => {
    if (!dev) return;
    try {
      await api(`/devices/${dev.mac}`, { method: 'PATCH', json: patch });
      notify('Tersimpan');
      setEdit(false);
      reload();
    } catch (e) {
      notify((e as Error).message, false);
    }
  };

  // Jenis bila tidak dipilih manual: dari router, kecuali tebakan vendor CCTV/Router.
  const autoType = dev ? (dev.guessedType === 'CCTV' || dev.guessedType === 'ROUTER' ? dev.guessedType : dev.routerType === 'IPC' ? 'CCTV' : dev.routerType === 'NETWORK' ? 'ROUTER' : dev.routerType || dev.guessedType) : null;
  const apps = d ? [...d.apps].sort((a, b) => b[view] - a[view]).filter((a) => a[view] > 0) : [];
  const maxApp = Math.max(1, ...apps.map((a) => a[view]));
  const tot = d ? d.apps.reduce((s, a) => ({ up: s.up + a.up, down: s.down + a.down }), { up: 0, down: 0 }) : { up: 0, down: 0 };

  return (
    <Drawer
      open={!!deviceKey}
      onClose={onClose}
      wide
      title={
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <TypeIcon type={dev?.type} />
            <span className={cn('size-2 shrink-0 rounded-full', dev?.online ? 'bg-teal-500' : 'bg-zinc-400')} />
            <span className="truncate text-base font-semibold">{dev ? deviceLabel(dev) : d?.ip ?? deviceKey}</span>
            {d?.blocked && <Badge tone="rose">akses diblokir</Badge>}
          </div>
          <div className="truncate text-xs text-zinc-500">{[d?.ip, dev?.mac].filter(Boolean).join(' · ')}</div>
        </div>
      }
    >
      {!d ? (
        <div className="grid h-40 place-items-center"><Spinner /></div>
      ) : (
        <div className="space-y-5">
          {/* Tombol blokir */}
          {dev && (
            <div className={cn('flex flex-wrap items-center gap-3 rounded-xl p-4 ring-1', d.blocked
              ? 'bg-rose-50 ring-rose-200 dark:bg-rose-500/10 dark:ring-rose-500/30'
              : 'bg-white ring-zinc-200 dark:bg-zinc-900 dark:ring-zinc-800')}>
              <div className="min-w-0 flex-1 text-sm">
                {d.blocked ? (
                  <>
                    <div className="font-semibold text-rose-700 dark:text-rose-300">Akses internet perangkat ini sedang dimatikan</div>
                    <div className="text-xs text-zinc-500">Aturan router: {d.blocked.ruleName}{d.blocked.byLanWatch ? '' : ' (dibuat di luar LanWatch)'}</div>
                  </>
                ) : d.protected ? (
                  <div className="text-zinc-500">Perangkat ini menjalankan LanWatch — tidak bisa diblokir.</div>
                ) : (
                  <>
                    <div className="font-medium">Kendali akses</div>
                    <div className="text-xs text-zinc-500">Memutus semua koneksi perangkat ini ke internet (data tidak bisa dikirim keluar). Akses ke jaringan lokal tetap jalan.</div>
                  </>
                )}
              </div>
              {d.blocked ? (
                <Button variant="secondary" icon={<PlugZap className="size-4" />} onClick={() => setConfirm('unblock')}>Pulihkan akses</Button>
              ) : !d.protected && (
                <Button variant="danger" icon={<Ban className="size-4" />} onClick={() => setConfirm('block')}>Matikan akses</Button>
              )}
            </div>
          )}

          {/* Identitas */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="card space-y-2 p-4 text-sm">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-semibold">Identitas perangkat</span>
                {dev && <button onClick={() => setEdit((x) => !x)} className="rounded p-1 text-zinc-400 hover:text-teal-600" title="Beri nama"><Pencil className="size-3.5" /></button>}
              </div>
              {edit && dev ? (
                <div className="space-y-2">
                  <input className={inputCls} placeholder="Nama, mis. Router Tenda Lt.2 / CCTV Pintu Depan / Laptop Keuangan - Budi" value={alias} onChange={(e) => setAlias(e.target.value)} />
                  <select className={inputCls} value={kind} onChange={(e) => setKind(e.target.value)}>
                    <option value="">Jenis: otomatis{autoType ? ` (${TYPE_LABEL[autoType] ?? autoType})` : ''}</option>
                    {DEVICE_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
                  </select>
                  <textarea className={cn(inputCls, 'h-16 py-2')} placeholder="Catatan" value={note} onChange={(e) => setNote(e.target.value)} />
                  <Button size="sm" onClick={() => save({ alias, note, type: kind })}>Simpan</Button>
                </div>
              ) : (
                <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
                  <dt className="text-zinc-500">Nama device</dt><dd className="truncate">{dev?.name ?? dev?.hostname ?? '-'}</dd>
                  <dt className="text-zinc-500">Hostname</dt><dd className="truncate">{dev?.hostname ?? '-'}</dd>
                  <dt className="text-zinc-500">Jenis</dt><dd>{dev?.type ? TYPE_LABEL[dev.type] ?? dev.type : '-'}{dev?.typeSource && <span className="text-zinc-400"> · {TYPE_SOURCE_LABEL[dev.typeSource]}</span>}</dd>
                  <dt className="text-zinc-500">Vendor</dt><dd className="truncate">{dev?.vendor || '-'}</dd>
                  <dt className="text-zinc-500">MAC</dt><dd className="font-mono">{dev?.mac ?? '-'} {dev?.randomMac && <Badge tone="violet">acak</Badge>}</dd>
                  <dt className="text-zinc-500">Catatan</dt><dd className="truncate">{dev?.note || '-'}</dd>
                </dl>
              )}
              {dev && (
                <button onClick={() => save({ known: !dev.known })}
                  className={cn('mt-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium', dev.known
                    ? 'bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300')}>
                  {dev.known ? <><ShieldCheck className="size-3.5" />Perangkat dikenal</> : <><TriangleAlert className="size-3.5" />Belum dikenal — tandai dikenal</>}
                </button>
              )}
            </div>
            <div className="card space-y-2 p-4 text-sm">
              <div className="mb-1 flex items-center gap-2 font-semibold"><Router className="size-4 text-teal-600" />Router yang diakses</div>
              <dl className="grid grid-cols-[7rem_1fr] gap-y-1 text-xs">
                <dt className="text-zinc-500">Gateway</dt><dd>{dev?.router ?? '-'} (Ruijie)</dd>
                {dev?.ap_name && <><dt className="text-zinc-500">Access point</dt><dd>{dev.ap_name}</dd></>}
                {dev?.conn && <><dt className="text-zinc-500">Koneksi</dt><dd>{dev.conn === 'wire' ? 'Kabel' : 'Wi-Fi'}{dev.ssid ? ` · SSID ${dev.ssid}` : ''}{dev.band ? ` · ${dev.band}` : ''}</dd></>}
                {dev?.rssi != null && <><dt className="text-zinc-500">Sinyal</dt><dd>{dev.rssi} dBm {dev.rssi >= -60 ? '(kuat)' : dev.rssi >= -72 ? '(sedang)' : '(lemah)'}</dd></>}
                <dt className="text-zinc-500">Port</dt><dd>{dev?.port ?? '-'}</dd>
                <dt className="text-zinc-500">Segmen/VLAN</dt><dd>{dev?.intf ?? '-'}</dd>
                <dt className="text-zinc-500">Status</dt><dd>{dev?.online ? `online sejak ${dev.online_since ? fmtDateTime(dev.online_since) : '-'}` : `offline · terakhir ${fmtAgo(dev?.last_seen)}`}</dd>
                <dt className="text-zinc-500">Pertama terlihat</dt><dd>{dev ? fmtDateTime(dev.first_seen) : '-'}</dd>
                <dt className="text-zinc-500">Sekarang</dt>
                <dd>{d.live ? `↓ ${fmtRate(d.live.down)} · ↑ ${fmtRate(d.live.up)} · ${d.live.sessions} koneksi` : '-'}</dd>
              </dl>
            </div>
          </div>

          {/* Ringkasan */}
          <div className="grid grid-cols-2 gap-3">
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500"><ArrowUp className="size-3.5 text-amber-500" />Dikirim keluar ({RANGE_LABEL[range]})</div>
              <div className="text-xl font-semibold">{fmtBytes(tot.up)}</div>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-1.5 text-xs text-zinc-500"><ArrowDown className="size-3.5 text-teal-500" />Diunduh ({RANGE_LABEL[range]})</div>
              <div className="text-xl font-semibold">{fmtBytes(tot.down)}</div>
            </div>
          </div>

          {/* Aplikasi */}
          <div className="card p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">Data per aplikasi</span>
              <div className="flex rounded-lg bg-zinc-100 p-0.5 text-xs dark:bg-zinc-800">
                <button onClick={() => setView('up')} className={cn('rounded-md px-2.5 py-1', view === 'up' && 'bg-white shadow-sm dark:bg-zinc-700')}>Dikirim keluar</button>
                <button onClick={() => setView('down')} className={cn('rounded-md px-2.5 py-1', view === 'down' && 'bg-white shadow-sm dark:bg-zinc-700')}>Diunduh</button>
              </div>
            </div>
            {apps.length ? (
              <ul className="space-y-2">
                {apps.map((a) => (
                  <li key={a.app} className="text-sm">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium">{a.app}</span>
                      <Badge>{a.group}</Badge>
                      <span className={cn('ml-auto shrink-0 text-xs', view === 'up' ? 'text-amber-700 dark:text-amber-400' : 'text-teal-700 dark:text-teal-400')}>{fmtBytes(a[view])}</span>
                    </div>
                    <div className="mt-1"><UpDownBar up={view === 'up' ? a.up : 0} down={view === 'down' ? a.down : 0} max={maxApp} /></div>
                  </li>
                ))}
              </ul>
            ) : <Empty>Belum ada data aplikasi untuk periode ini.</Empty>}
            <p className="mt-3 text-xs text-zinc-500">Isi file tidak dapat dilihat (trafik terenkripsi HTTPS). Yang terlihat: aplikasi/layanan tujuan dan jumlah datanya.</p>
          </div>

          {/* Domain */}
          <div className="card p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold"><Globe className="size-4 text-teal-600" />Situs/domain yang diakses (7 hari)</div>
            {d.urlLogEnabled === false ? (
              <p className="text-xs text-zinc-500">Log URL di router masih nonaktif. Nyalakan di menu Keamanan agar daftar situs per perangkat tercatat.</p>
            ) : d.domains.length ? (
              <ul className="max-h-72 divide-y divide-zinc-100 overflow-y-auto text-xs dark:divide-zinc-800">
                {d.domains.map((x) => (
                  <li key={x.host} className="flex items-center gap-2 py-1.5">
                    <span className={cn('truncate', x.threat && 'font-semibold text-rose-600')}>{x.host}</span>
                    {x.threat && <Badge tone="rose">berbahaya</Badge>}
                    <span className="ml-auto shrink-0 text-zinc-400">{x.hits}× · {fmtAgo(x.last)}</span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-xs text-zinc-500">Belum ada catatan situs.</p>}
          </div>

          <div className="card p-4">
            <div className="mb-3 flex items-center justify-between text-sm font-semibold">Riwayat harian <Legend /></div>
            <DailyBars data={d.daily} />
          </div>

          {d.alerts.length > 0 && (
            <div className="card p-4">
              <div className="mb-2 text-sm font-semibold">Peringatan</div>
              <ul className="space-y-1.5 text-xs">
                {d.alerts.map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <Badge tone={a.severity === 'critical' ? 'rose' : a.severity === 'warning' ? 'amber' : 'sky'}>{a.severity}</Badge>
                    <span className="flex-1">{a.summary}</span>
                    <span className="shrink-0 text-zinc-400">{fmtAgo(a.last_at)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <Modal open={!!confirm} onClose={() => !busy && setConfirm(null)} title={confirm === 'block' ? 'Matikan akses internet?' : 'Pulihkan akses internet?'}>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          {confirm === 'block'
            ? <>Router akan menolak semua koneksi <b>{dev && deviceLabel(dev)}</b> ({dev?.mac}) ke internet, berlaku segera sampai dipulihkan.</>
            : <>Aturan blokir untuk <b>{dev && deviceLabel(dev)}</b> akan dihapus dari router.</>}
        </p>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-zinc-500">Alasan {confirm === 'block' ? '(wajib, tercatat di log)' : '(opsional)'}</span>
          <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={confirm === 'block' ? 'mis. unggah data besar ke Drive pribadi' : ''} autoFocus />
        </label>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirm(null)} disabled={busy}>Batal</Button>
          <Button variant={confirm === 'block' ? 'danger' : 'primary'} loading={busy} disabled={confirm === 'block' && reason.trim().length < 3}
            icon={confirm === 'block' ? <Ban className="size-4" /> : <Check className="size-4" />} onClick={doBlock}>
            {confirm === 'block' ? 'Ya, matikan' : 'Ya, pulihkan'}
          </Button>
        </div>
      </Modal>
    </Drawer>
  );
}
