'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.ts';

export interface DataState<T> {
  /** The answer, once it has arrived. */
  readonly data: T | undefined;
  /** The failure, if the load failed. */
  readonly error: unknown;
  /** True until the first answer, good or bad. Skeleton time. */
  readonly loading: boolean;
  /** Load again: after a failure, the next try fetches the file afresh. */
  readonly refresh: () => void;
}

/**
 * Load once per `key`. The archive never changes under a page, so nothing
 * polls. A new `key` (a timeframe switch, say) resets to loading, so a page
 * never shows one window's numbers under another's label while the new file
 * is in flight.
 */
export function useData<T>(load: () => Promise<T>, key: string): DataState<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setData(undefined);
    setError(undefined);
    loadRef.current().then(
      (next) => {
        if (!alive) return;
        setData(next);
        setLoading(false);
      },
      (failure: unknown) => {
        if (!alive) return;
        setError(failure);
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [key, tick]);

  const refresh = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, loading, refresh };
}

/** Where the data ends: the last indexed block, its time, and how it was exported. */
export function useMeta() {
  return useData(() => api.meta(), 'meta').data?.data;
}

/**
 * The timestamp of the last indexed block: the "now" of every figure in the
 * archive. Undefined until meta.json has loaded.
 */
export function useDataEnd(): number | undefined {
  return useMeta()?.blockAtMs;
}
