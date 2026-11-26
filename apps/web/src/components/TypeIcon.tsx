import { Cctv, CircleHelp, Cpu, HardDrive, Monitor, Printer, Router, Smartphone, Tv } from 'lucide-react';
import { TYPE_LABEL } from '../lib/api';
import { cn } from './ui';

const ICONS: Record<string, typeof Router> = {
  ROUTER: Router, NETWORK: Router, CCTV: Cctv, IPC: Cctv, PC: Monitor, MOBILE: Smartphone, PRINTER: Printer,
  SERVER: HardDrive, TV: Tv, IOT: Cpu,
};
const TONE: Record<string, string> = {
  ROUTER: 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300',
  CCTV: 'bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300',
  PRINTER: 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300',
};

/** Ikon bulat kecil sesuai jenis perangkat. */
export function TypeIcon({ type, className }: { type: string | null | undefined; className?: string }) {
  const t = type === 'NETWORK' ? 'ROUTER' : type === 'IPC' ? 'CCTV' : type ?? '';
  const I = ICONS[t] ?? CircleHelp;
  return (
    <span title={TYPE_LABEL[t] ?? 'Jenis belum diketahui'}
      className={cn('inline-grid size-6 shrink-0 place-items-center rounded-md', TONE[t] ?? 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400', className)}>
      <I className="size-3.5" />
    </span>
  );
}
