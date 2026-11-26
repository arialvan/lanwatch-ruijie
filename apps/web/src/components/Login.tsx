import { useState } from 'react';
import { motion } from 'motion/react';
import { api } from '../lib/api';
import { Button, inputCls } from './ui';

export default function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api('/auth/login', { method: 'POST', json: { email, password } });
      onDone();
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden p-4">
      <div className="pointer-events-none absolute -top-40 -left-40 size-[32rem] rounded-full bg-teal-400/20 blur-3xl" />
      <div className="pointer-events-none absolute -right-40 -bottom-40 size-[28rem] rounded-full bg-sky-400/15 blur-3xl" />
      <motion.form
        onSubmit={submit}
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="card relative w-full max-w-sm space-y-4 p-6 shadow-xl"
      >
        <div className="flex items-center gap-3">
          <img src="/favicon.svg" className="size-10" alt="" />
          <div>
            <div className="text-lg font-semibold tracking-tight">LanWatch</div>
            <div className="text-xs text-zinc-500">Pemantauan jaringan internal kantor</div>
          </div>
        </div>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Email</span>
          <input className={inputCls} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Password</span>
          <input className={inputCls} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">{err}</div>}
        <Button className="w-full" loading={busy}>Masuk</Button>
      </motion.form>
    </div>
  );
}
