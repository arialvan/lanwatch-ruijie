import { useEffect, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import { LoaderCircle, X } from 'lucide-react';

export const cn = clsx;

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-teal-600 text-white shadow-sm shadow-teal-600/20 hover:bg-teal-500 disabled:bg-teal-600/50',
  secondary: 'bg-white text-zinc-700 ring-1 ring-inset ring-zinc-200 hover:bg-zinc-50 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-zinc-700 dark:hover:bg-zinc-800',
  ghost: 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800',
  danger: 'bg-rose-600 text-white shadow-sm shadow-rose-600/20 hover:bg-rose-500 disabled:bg-rose-600/50',
};

export function Button({
  variant = 'primary', size = 'md', loading, icon, className, children, disabled, ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode }) {
  return (
    <button
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-lg font-medium transition active:scale-[0.97] disabled:cursor-not-allowed',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9.5 px-4 text-sm',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Card({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className={cn('card p-4 sm:p-5', className)}
    >
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-800 dark:text-zinc-100">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </motion.section>
  );
}

export function Stat({ label, value, sub, icon, tone = 'zinc' }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: 'zinc' | 'teal' | 'rose' | 'amber' | 'sky' }) {
  const toneCls = {
    zinc: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
    teal: 'bg-teal-50 text-teal-700 dark:bg-teal-500/10 dark:text-teal-300',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
    sky: 'bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-300',
  }[tone];
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} whileHover={{ y: -2 }} className="card flex items-start gap-3 p-4">
      {icon && <div className={cn('grid size-10 shrink-0 place-items-center rounded-xl', toneCls)}>{icon}</div>}
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</div>
        <div className="mt-0.5 truncate text-xl font-semibold tracking-tight">{value}</div>
        {sub && <div className="mt-0.5 truncate text-xs text-zinc-500 dark:text-zinc-400">{sub}</div>}
      </div>
    </motion.div>
  );
}

export function Badge({ tone = 'zinc', children, className }: { tone?: 'zinc' | 'teal' | 'rose' | 'amber' | 'sky' | 'violet'; children: ReactNode; className?: string }) {
  const cls = {
    zinc: 'bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700',
    teal: 'bg-teal-50 text-teal-700 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-500/30',
    rose: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30',
    amber: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
    sky: 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:ring-sky-500/30',
    violet: 'bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:ring-violet-500/30',
  }[tone];
  return <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset', cls, className)}>{children}</span>;
}

/** Batang dua warna: unggah (amber) & unduh (teal), relatif terhadap max. */
export function UpDownBar({ up, down, max }: { up: number; down: number; max: number }) {
  const w = (v: number) => `${max > 0 ? Math.max(v > 0 ? 1.5 : 0, (v / max) * 100) : 0}%`;
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
      <motion.div initial={{ width: 0 }} animate={{ width: w(down) }} transition={{ duration: 0.6 }} className="bg-teal-500" />
      <motion.div initial={{ width: 0 }} animate={{ width: w(up) }} transition={{ duration: 0.6, delay: 0.05 }} className="bg-amber-500" />
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <LoaderCircle className={cn('size-5 animate-spin text-teal-600', className)} />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">{children}</div>;
}

export function Drawer({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="fixed inset-0 z-40 bg-zinc-950/40 backdrop-blur-[2px]" />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className={cn('fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-zinc-50 shadow-2xl dark:bg-zinc-950', wide ? 'max-w-3xl' : 'max-w-xl')}
          >
            <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
              <div className="min-w-0 flex-1">{title}</div>
              <button onClick={onClose} aria-label="Tutup" className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">{children}</div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode }) {
  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60] grid place-items-center p-4">
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-zinc-950/50 backdrop-blur-sm" />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className="card relative w-full max-w-md p-5 shadow-2xl"
          >
            <h3 className="mb-3 text-base font-semibold">{title}</h3>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

export const inputCls =
  'h-9.5 w-full rounded-lg bg-white px-3 text-sm ring-1 ring-inset ring-zinc-200 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500 dark:bg-zinc-900 dark:ring-zinc-700';

export function Toast({ msg, onDone }: { msg: { text: string; ok: boolean } | null; onDone: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onDone, 4000);
    return () => clearTimeout(t);
  }, [msg, onDone]);
  return (
    <AnimatePresence>
      {msg && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          className={cn('fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 rounded-xl px-4 py-2.5 text-sm font-medium text-white shadow-lg', msg.ok ? 'bg-teal-600' : 'bg-rose-600')}
        >
          {msg.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
