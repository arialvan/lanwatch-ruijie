import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, Unauthorized, type Range } from './api';

export interface Ctx {
  range: Range;
  openDevice: (key: string) => void;
  openApp: (app: string) => void;
  notify: (text: string, ok?: boolean) => void;
  tick: number; // naik tiap refresh otomatis
  logout: () => void;
}
export const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

/** Ambil data & segarkan saat range/tick berubah. */
export function useData<T>(path: string | null, deps: unknown[] = []) {
  const { tick, logout } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const s = ++seq.current;
    setLoading(true);
    try {
      const d = await api<T>(path);
      if (s === seq.current) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (e instanceof Unauthorized) logout();
      else if (s === seq.current) setError((e as Error).message);
    } finally {
      if (s === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, ...deps]);
  useEffect(() => {
    load();
  }, [load, tick]);
  return { data, error, loading, reload: load };
}
