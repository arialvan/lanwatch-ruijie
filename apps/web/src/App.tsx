import { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AppWindow, LayoutDashboard, Router as RouterIcon, LogOut, Menu, Monitor, Moon, RefreshCw, ScrollText, ShieldAlert, Sun, X,
} from 'lucide-react';
import { api, fmtAgo, RANGE_LABEL, Unauthorized, type Range, type Status } from './lib/api';
import { AppCtx } from './lib/ctx';
import { Button, cn, Toast } from './components/ui';
import Login from './components/Login';
import Overview from './components/Overview';
import Apps from './components/Apps';
import Ips from './components/Ips';
import Security from './components/Security';
import Actions from './components/Actions';
import DeviceDrawer from './components/DeviceDrawer';
import AppDrawer from './components/AppDrawer';
import Routers from './components/Routers';

const NAV = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'apps', label: 'Peringkat Aplikasi', icon: AppWindow },
  { id: 'ips', label: 'Peringkat IP & Device', icon: Monitor },
  { id: 'security', label: 'Keamanan & Blokir', icon: ShieldAlert },
  { id: 'routers', label: 'Router', icon: RouterIcon },
  { id: 'actions', label: 'Log Tindakan', icon: ScrollText },
] as const;
type Tab = (typeof NAV)[number]['id'];

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || 'overview');
  const [range, setRange] = useState<Range>('today');
  const [device, setDevice] = useState<string | null>(null);
  const [appName, setAppName] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; ok: boolean } | null>(null);
  const [tick, setTick] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));

  useEffect(() => {
    api('/me').then(() => setAuthed(true), () => setAuthed(false));
  }, []);
  useEffect(() => {
    location.hash = tab;
  }, [tab]);

  const logout = useCallback(() => {
    api('/auth/logout', { method: 'POST' }).catch(() => {});
    setAuthed(false);
  }, []);

  // Segarkan otomatis tiap 30 dtk + status router.
  useEffect(() => {
    if (!authed) return;
    let first = true;
    const load = () => api<Status>('/status').then((s) => {
      setStatus(s);
      // Setting awal: belum ada router → langsung ke halaman Router.
      if (first && !s.routers.length) setTab('routers');
      first = false;
    }, (e) => e instanceof Unauthorized && setAuthed(false));
    load();
    const t = setInterval(() => {
      setTick((x) => x + 1);
      load();
    }, 30_000);
    return () => clearInterval(t);
  }, [authed]);

  const toggleTheme = () => {
    const d = !dark;
    setDark(d);
    document.documentElement.classList.toggle('dark', d);
    try {
      localStorage.setItem('lw-theme', d ? 'dark' : 'light');
    } catch {
      /* abaikan */
    }
  };

  const notify = useCallback((text: string, ok = true) => setToast({ text, ok }), []);
  const [polling, setPolling] = useState(false);
  const pollNow = async () => {
    setPolling(true);
    try {
      await api('/poll', { method: 'POST' });
      setTick((x) => x + 1);
      setStatus(await api<Status>('/status'));
      notify('Data router diperbarui');
    } catch (e) {
      notify((e as Error).message, false);
    } finally {
      setPolling(false);
    }
  };

  if (authed === null) return null;
  if (!authed) return <Login onDone={() => setAuthed(true)} />;

  const routerOk = !!status && status.routers.length > 0 && !status.error && !!status.polledAt && Date.now() - status.polledAt < status.pollSec * 3000;
  const gw = status?.routers.find((r) => r.gateway) ?? status?.routers[0];
  const Nav = (
    <nav className="space-y-1">
      {NAV.map((n) => (
        <button
          key={n.id}
          onClick={() => {
            setTab(n.id);
            setMenu(false);
          }}
          className={cn(
            'relative flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
            tab === n.id ? 'text-teal-700 dark:text-teal-300' : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800/70',
          )}
        >
          {tab === n.id && <motion.span layoutId="nav" className="absolute inset-0 rounded-lg bg-teal-50 dark:bg-teal-500/10" />}
          <n.icon className="relative size-4" />
          <span className="relative">{n.label}</span>
          {n.id === 'security' && !!status?.openAlerts && (
            <span className="relative ml-auto rounded-full bg-rose-500 px-1.5 text-[11px] font-semibold text-white">{status.openAlerts}</span>
          )}
        </button>
      ))}
    </nav>
  );
  const Brand = (
    <div className="flex items-center gap-2.5 px-2">
      <img src="/favicon.svg" className="size-8" alt="" />
      <div>
        <div className="text-sm font-semibold tracking-tight">LanWatch</div>
        <div className="text-[11px] text-zinc-500">Jaringan Kantor</div>
      </div>
    </div>
  );
  const RouterBox = status && (
    <div className="rounded-xl bg-zinc-100/70 p-3 text-xs dark:bg-zinc-900">
      <div className="flex items-center gap-2 font-medium">
        <span className={cn('relative flex size-2', routerOk ? 'text-teal-500' : 'text-rose-500')}>
          {routerOk && <span className="absolute inline-flex size-full animate-ping rounded-full bg-current opacity-60" />}
          <span className="relative inline-flex size-2 rounded-full bg-current" />
        </span>
        {status.routers.length ? `${status.routers.length} router Ruijie` : 'Belum ada router'}
      </div>
      <div className="mt-1 text-zinc-500">{gw ? `${gw.name} · ` : ''}diperbarui {fmtAgo(status.polledAt)}</div>
      {status.error && <button onClick={() => setTab('routers')} className="mt-1 text-left text-rose-600 dark:text-rose-400">{status.error}</button>}
    </div>
  );

  return (
    <AppCtx.Provider value={{ range, openDevice: setDevice, openApp: setAppName, notify, tick, logout }}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col gap-6 border-r border-zinc-200 p-4 lg:flex dark:border-zinc-800">
          {Brand}
          {Nav}
          <div className="mt-auto space-y-3">
            {RouterBox}
            <div className="flex gap-1">
              <button onClick={toggleTheme} className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800" title="Tema">
                {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>
              <button onClick={logout} className="flex items-center gap-2 rounded-lg p-2 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <LogOut className="size-4" /> Keluar
              </button>
            </div>
          </div>
        </aside>

        <AnimatePresence>
          {menu && (
            <>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMenu(false)} className="fixed inset-0 z-40 bg-zinc-950/40 lg:hidden" />
              <motion.aside initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 320, damping: 34 }}
                className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col gap-6 bg-zinc-50 p-4 lg:hidden dark:bg-zinc-950">
                <div className="flex items-center justify-between">{Brand}<button onClick={() => setMenu(false)} className="p-2"><X className="size-4" /></button></div>
                {Nav}
                <div className="mt-auto space-y-3">
                  {RouterBox}
                  <div className="flex gap-1">
                    <button onClick={toggleTheme} className="rounded-lg p-2 text-zinc-500">{dark ? <Sun className="size-4" /> : <Moon className="size-4" />}</button>
                    <button onClick={logout} className="flex items-center gap-2 rounded-lg p-2 text-sm text-zinc-500"><LogOut className="size-4" /> Keluar</button>
                  </div>
                </div>
              </motion.aside>
            </>
          )}
        </AnimatePresence>

        <main className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-zinc-200 bg-zinc-50/80 px-4 py-3 backdrop-blur sm:px-6 dark:border-zinc-800 dark:bg-zinc-950/80">
            <button onClick={() => setMenu(true)} className="-ml-1 rounded-lg p-2 lg:hidden"><Menu className="size-5" /></button>
            <h1 className="truncate text-base font-semibold tracking-tight">{NAV.find((n) => n.id === tab)?.label}</h1>
            <div className="ml-auto flex items-center gap-2">
              {tab !== 'actions' && tab !== 'routers' && (
                <div className="flex rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-900">
                  {(Object.keys(RANGE_LABEL) as Range[]).map((r) => (
                    <button key={r} onClick={() => setRange(r)}
                      className={cn('relative rounded-md px-2.5 py-1 text-xs font-medium sm:px-3', range === r ? 'text-zinc-900 dark:text-white' : 'text-zinc-500')}>
                      {range === r && <motion.span layoutId="range" className="absolute inset-0 rounded-md bg-white shadow-sm dark:bg-zinc-700" />}
                      <span className="relative">{RANGE_LABEL[r]}</span>
                    </button>
                  ))}
                </div>
              )}
              <Button variant="secondary" size="sm" onClick={pollNow} loading={polling} icon={<RefreshCw className="size-3.5" />}>
                <span className="hidden sm:inline">Perbarui</span>
              </Button>
            </div>
          </header>
          <div className="mx-auto max-w-7xl p-4 sm:p-6">
            <AnimatePresence mode="wait">
              <motion.div key={tab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                {tab === 'overview' && <Overview status={status} />}
                {tab === 'apps' && <Apps />}
                {tab === 'ips' && <Ips />}
                {tab === 'security' && <Security status={status} />}
                {tab === 'routers' && <Routers onChanged={() => { setTick((x) => x + 1); api<Status>('/status').then(setStatus).catch(() => {}); }} />}
                {tab === 'actions' && <Actions />}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>
      <DeviceDrawer deviceKey={device} onClose={() => setDevice(null)} />
      <AppDrawer app={appName} onClose={() => setAppName(null)} />
      <Toast msg={toast} onDone={() => setToast(null)} />
    </AppCtx.Provider>
  );
}
