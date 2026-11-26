import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft, Check, CircleAlert, KeyRound, Pencil, Plus, Power, Radar, RefreshCw, Router as RouterIcon, Search, Trash2, Wifi, X,
} from 'lucide-react';
import {
  api, CAP_LABEL, fmtAgo, KIND_LABEL, type CapKey, type FoundRouter, type ProbeResult, type RouterInfo,
} from '../lib/api';
import { useApp, useData } from '../lib/ctx';
import { Badge, Button, Card, cn, Empty, inputCls, Modal, Spinner } from './ui';

const CAP_ORDER: CapKey[] = ['clients', 'users', 'flow', 'apps', 'acl', 'urllog', 'arp', 'dhcp'];

function CapChips({ caps }: { caps: Partial<Record<CapKey, boolean>> }) {
  return (
    <div className="flex flex-wrap gap-1">
      {CAP_ORDER.map((k) => (
        <Badge key={k} tone={caps[k] ? 'teal' : 'zinc'} className={cn(!caps[k] && 'line-through opacity-60')}>
          {caps[k] ? <Check className="size-3" /> : <X className="size-3" />}{CAP_LABEL[k]}
        </Badge>
      ))}
    </div>
  );
}

export default function Routers({ onChanged }: { onChanged: () => void }) {
  const { notify } = useApp();
  const { data, reload } = useData<{ routers: RouterInfo[] }>('/routers');
  const [wizard, setWizard] = useState(false);
  const [edit, setEdit] = useState<RouterInfo | null>(null);
  const [del, setDel] = useState<RouterInfo | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const refresh = () => {
    reload();
    onChanged();
  };
  const probe = async (r: RouterInfo) => {
    setBusy(r.id);
    try {
      await api(`/routers/${r.id}/probe`, { method: 'POST' });
      notify(`Kemampuan ${r.name} diperiksa ulang`);
      refresh();
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setBusy(null);
    }
  };
  const toggle = async (r: RouterInfo) => {
    await api(`/routers/${r.id}`, { method: 'PATCH', json: { enabled: !r.enabled } }).catch((e) => notify(e.message, false));
    refresh();
  };
  const remove = async () => {
    if (!del) return;
    await api(`/routers/${del.id}`, { method: 'DELETE' }).catch((e) => notify(e.message, false));
    notify(`${del.name} dilepas dari LanWatch`);
    setDel(null);
    refresh();
  };

  const list = data?.routers ?? [];
  return (
    <div className="space-y-4">
      <Card
        title={<span className="inline-flex items-center gap-2"><RouterIcon className="size-4 text-teal-600" />Router Ruijie terhubung ({list.length})</span>}
        action={<Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setWizard(true)}>Tambah router</Button>}
      >
        {!data ? <Spinner /> : list.length ? (
          <ul className="space-y-3">
            {list.map((r) => {
              const ok = r.enabled && !r.lastError && r.polledAt;
              return (
                <motion.li key={r.id} layout className="rounded-xl p-4 ring-1 ring-zinc-200 dark:ring-zinc-800">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className={cn('grid size-10 place-items-center rounded-xl', r.gateway ? 'bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300')}>
                      {r.gateway ? <RouterIcon className="size-5" /> : <Wifi className="size-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{r.name}</span>
                        <Badge tone={r.gateway ? 'teal' : 'sky'}>{r.gateway ? 'Gateway' : KIND_LABEL[r.productType ?? ''] ?? r.productType ?? 'Perangkat'}</Badge>
                        {!r.enabled && <Badge>dijeda</Badge>}
                        <span className={cn('inline-flex items-center gap-1 text-xs', ok ? 'text-teal-600' : r.enabled ? 'text-rose-600' : 'text-zinc-400')}>
                          <span className={cn('size-1.5 rounded-full', ok ? 'bg-teal-500' : r.enabled ? 'bg-rose-500' : 'bg-zinc-400')} />
                          {ok ? `aktif · ${fmtAgo(r.polledAt)}` : r.enabled ? 'bermasalah' : 'tidak dipantau'}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-zinc-500">
                        {[r.model, r.os, r.host.replace(/^https?:\/\//, ''), r.forwardMode && `mode ${r.forwardMode}`].filter(Boolean).join(' · ')}
                      </div>
                      {r.lastError && <div className="mt-1 flex items-center gap-1 text-xs text-rose-600 dark:text-rose-400"><CircleAlert className="size-3.5" />{r.lastError}</div>}
                      <div className="mt-2"><CapChips caps={r.caps} /></div>
                    </div>
                    <div className="flex gap-1">
                      <button title="Periksa ulang kemampuan" onClick={() => probe(r)} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                        <RefreshCw className={cn('size-4', busy === r.id && 'animate-spin')} />
                      </button>
                      <button title="Ubah nama / password" onClick={() => setEdit(r)} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Pencil className="size-4" /></button>
                      <button title={r.enabled ? 'Jeda pemantauan' : 'Lanjutkan pemantauan'} onClick={() => toggle(r)} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"><Power className="size-4" /></button>
                      <button title="Lepas router" onClick={() => setDel(r)} className="rounded-lg p-2 text-zinc-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10"><Trash2 className="size-4" /></button>
                    </div>
                  </div>
                </motion.li>
              );
            })}
          </ul>
        ) : (
          <div className="py-8 text-center">
            <Radar className="mx-auto mb-3 size-10 text-teal-500" />
            <div className="font-medium">Belum ada router terhubung</div>
            <p className="mx-auto mt-1 max-w-sm text-sm text-zinc-500">Cari router Ruijie Reyee di jaringan ini, masukkan password eWeb-nya, dan data langsung muncul.</p>
            <Button className="mt-4" icon={<Search className="size-4" />} onClick={() => setWizard(true)}>Cari router</Button>
          </div>
        )}
        <p className="mt-4 text-xs text-zinc-500">
          Didukung: Ruijie <b>Reyee</b> (ReyeeOS/eWeb) — gateway EG, router EW/EHR, access point RAP/EAP. Gateway memberi trafik, aplikasi &amp; blokir;
          AP/router lain menambah info klien Wi-Fi (SSID, sinyal). Password disimpan terenkripsi di database LanWatch.
        </p>
      </Card>

      <Wizard open={wizard} onClose={() => setWizard(false)} onDone={() => { setWizard(false); refresh(); }} />
      <EditRouter r={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); refresh(); }} />
      <Modal open={!!del} onClose={() => setDel(null)} title="Lepas router dari LanWatch?">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          <b>{del?.name}</b> tidak lagi dipantau dan password-nya dihapus dari LanWatch. Konfigurasi router dan aturan blokir yang sudah ada di router tidak berubah.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDel(null)}>Batal</Button>
          <Button variant="danger" onClick={remove}>Lepas</Button>
        </div>
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Wizard: 1 cari → 2 login → 3 hasil deteksi
// ---------------------------------------------------------------------------
function Wizard({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const { notify } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [found, setFound] = useState<FoundRouter[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cidr, setCidr] = useState('');
  const [manual, setManual] = useState('');
  const [pick, setPick] = useState<{ host: string; model: string | null; os: string | null; kind: string | null } | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<ProbeResult | null>(null);

  const reset = () => {
    setStep(1); setFound(null); setPick(null); setPassword(''); setName(''); setErr(null); setResult(null); setCidr(''); setManual('');
  };
  const close = () => { reset(); onClose(); };

  const scan = async (withCidr?: string) => {
    setScanning(true);
    setErr(null);
    try {
      const r = await api<{ found: FoundRouter[] }>('/routers/discover', { method: 'POST', json: { cidr: withCidr ?? '' } });
      setFound(r.found);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setScanning(false);
    }
  };
  const choose = (f: { host: string; model: string | null; os: string | null; kind: string | null }) => {
    setPick(f);
    setName(f.model ?? '');
    setStep(2);
    setErr(null);
  };
  const connect = async () => {
    if (!pick) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<ProbeResult>('/routers', { method: 'POST', json: { host: pick.host, username, password, name } });
      setPassword('');
      setResult(r);
      setStep(3);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={() => !busy && close()} title={
      <span className="flex items-center gap-2">
        {step === 2 && <button onClick={() => setStep(1)} className="rounded p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"><ArrowLeft className="size-4" /></button>}
        {step === 1 ? 'Cari router Ruijie' : step === 2 ? 'Hubungkan router' : 'Router terhubung'}
        <span className="ml-auto text-xs font-normal text-zinc-400">Langkah {step}/3</span>
      </span>
    }>
      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>
          {step === 1 && (
            <div className="space-y-3">
              {!found && !scanning && (
                <p className="text-sm text-zinc-600 dark:text-zinc-400">LanWatch akan mencari gateway & perangkat Ruijie Reyee di jaringan kantor (membaca halaman eWeb tanpa login).</p>
              )}
              {scanning ? (
                <div className="flex items-center gap-3 py-6 text-sm text-zinc-500"><Spinner />Mencari router… (± 10 detik)</div>
              ) : found ? (
                found.length ? (
                  <ul className="max-h-72 space-y-2 overflow-y-auto">
                    {found.map((f) => (
                      <li key={f.ip}>
                        <button disabled={!!f.connectedId || !f.loginSupported} onClick={() => choose(f)}
                          className="flex w-full items-center gap-3 rounded-xl p-3 text-left ring-1 ring-zinc-200 transition hover:bg-teal-50/60 hover:ring-teal-300 disabled:cursor-default disabled:opacity-55 disabled:hover:bg-transparent disabled:hover:ring-zinc-200 dark:ring-zinc-800 dark:hover:bg-teal-500/5">
                          {f.kind === 'egw' ? <RouterIcon className="size-5 text-teal-600" /> : <Wifi className="size-5 text-sky-600" />}
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium">{f.model ?? 'Ruijie'} <span className="font-normal text-zinc-400">{f.ip}</span></span>
                            <span className="block truncate text-xs text-zinc-500">{[KIND_LABEL[f.kind ?? ''] ?? f.kind, f.os, f.source].filter(Boolean).join(' · ')}</span>
                          </span>
                          {f.connectedId ? <Badge tone="teal">terhubung</Badge> : !f.loginSupported ? <Badge tone="amber">tidak didukung</Badge> : <Badge>pilih</Badge>}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : <Empty>Tidak ada router Ruijie yang ditemukan.</Empty>
              ) : null}
              {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{err}</div>}
              <div className="flex flex-wrap gap-2">
                <Button icon={<Radar className="size-4" />} loading={scanning} onClick={() => scan()}>{found ? 'Cari lagi' : 'Cari otomatis'}</Button>
              </div>
              <details className="rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-800/40">
                <summary className="cursor-pointer text-zinc-600 dark:text-zinc-400">Tidak ketemu? Pindai subnet / masukkan IP</summary>
                <div className="mt-3 space-y-2">
                  <div className="flex gap-2">
                    <input className={inputCls} placeholder="Subnet, mis. 192.168.21.0/24" value={cidr} onChange={(e) => setCidr(e.target.value)} />
                    <Button variant="secondary" disabled={!cidr || scanning} onClick={() => scan(cidr)}>Pindai</Button>
                  </div>
                  <div className="flex gap-2">
                    <input className={inputCls} placeholder="IP router, mis. 192.168.21.9" value={manual} onChange={(e) => setManual(e.target.value)} />
                    <Button variant="secondary" disabled={!manual} onClick={() => choose({ host: manual, model: null, os: null, kind: null })}>Lanjut</Button>
                  </div>
                </div>
              </details>
            </div>
          )}

          {step === 2 && pick && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); connect(); }}>
              <div className="rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/40">
                <div className="font-medium">{pick.model ?? 'Router Ruijie'}</div>
                <div className="text-xs text-zinc-500">{[pick.host.replace(/^https?:\/\//, ''), pick.os].filter(Boolean).join(' · ')}</div>
              </div>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-500">Nama di LanWatch</span>
                <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="mis. AP Lantai 2" />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-zinc-500">Username eWeb</span>
                <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" />
              </label>
              <label className="block space-y-1.5">
                <span className="flex items-center gap-1 text-xs font-medium text-zinc-500"><KeyRound className="size-3" />Password eWeb (admin router)</span>
                <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus required />
              </label>
              <p className="text-xs text-zinc-500">Router mengunci login 1 menit setelah 5x salah. Password disimpan terenkripsi dan hanya dipakai untuk membaca data & menjalankan blokir yang Anda minta.</p>
              {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{err}</div>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={close} disabled={busy}>Batal</Button>
                <Button loading={busy} disabled={!password}>{busy ? 'Menghubungkan & memeriksa…' : 'Hubungkan'}</Button>
              </div>
            </form>
          )}

          {step === 3 && result && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl bg-teal-50 p-3 dark:bg-teal-500/10">
                <div className="grid size-9 place-items-center rounded-full bg-teal-600 text-white"><Check className="size-5" /></div>
                <div className="text-sm">
                  <div className="font-semibold">{result.info.model ?? name} terhubung</div>
                  <div className="text-xs text-zinc-600 dark:text-zinc-400">{[KIND_LABEL[result.info.productType ?? ''] ?? result.info.productType, result.info.os, result.info.forwardMode && `mode ${result.info.forwardMode}`].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              <div className="text-xs font-medium text-zinc-500">Kemampuan yang terdeteksi</div>
              <ul className="grid grid-cols-2 gap-1.5 text-sm">
                {CAP_ORDER.map((k) => (
                  <li key={k} className={cn('flex items-center gap-1.5', !result.caps[k] && 'text-zinc-400')}>
                    {result.caps[k] ? <Check className="size-4 text-teal-600" /> : <X className="size-4" />}
                    {CAP_LABEL[k]}
                    {result.detail[k]?.count != null && result.caps[k] && <span className="text-xs text-zinc-400">({result.detail[k].count})</span>}
                  </li>
                ))}
              </ul>
              <p className="text-xs text-zinc-500">Data pertama sedang ditarik; menu lain akan terisi dalam beberapa detik.</p>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => { reset(); }}>Tambah router lain</Button>
                <Button onClick={() => { reset(); onDone(); notify('Router terhubung'); }}>Selesai</Button>
              </div>
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </Modal>
  );
}

function EditRouter({ r, onClose, onDone }: { r: RouterInfo | null; onClose: () => void; onDone: () => void }) {
  const { notify } = useApp();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [last, setLast] = useState<number | null>(null);
  if (r && last !== r.id) {
    setLast(r.id);
    setName(r.name);
    setUsername(r.username);
    setPassword('');
    setErr(null);
  }
  const save = async () => {
    if (!r) return;
    setBusy(true);
    setErr(null);
    try {
      await api(`/routers/${r.id}`, { method: 'PATCH', json: { name, username, password: password || undefined } });
      notify('Router diperbarui');
      setLast(null);
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={!!r} onClose={() => { setLast(null); onClose(); }} title={`Ubah ${r?.name ?? ''}`}>
      <div className="space-y-3">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nama" />
        <input className={inputCls} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Username eWeb" />
        <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password baru (kosongkan bila tetap)" autoComplete="new-password" />
        {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{err}</div>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => { setLast(null); onClose(); }}>Batal</Button>
          <Button loading={busy} onClick={save}>Simpan</Button>
        </div>
      </div>
    </Modal>
  );
}
