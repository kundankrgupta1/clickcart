'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useWmsAuth } from '@/context/AuthContext';

/**
 * Loads data with the session token; re-runs when `deps` change. Ignores stale responses
 * and signs out on 401/revoked access. `reload()` refetches without clearing the data.
 */
export function useLoad<T>(fetcher: (token: string) => Promise<T>, deps: unknown[]) {
  const { token, handleAuthError } = useWmsAuth();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const seq = useRef(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const run = useCallback(async () => {
    if (!token) return;
    const id = ++seq.current;
    setLoading(true);
    try {
      const result = await fetcherRef.current(token);
      if (id === seq.current) {
        setData(result);
        setError(null);
      }
    } catch (err) {
      if (id !== seq.current || handleAuthError(err)) return;
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      if (id === seq.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, handleAuthError, ...deps]);

  useEffect(() => {
    void run();
  }, [run]);

  return { data, error, loading, reload: run, setData };
}

/** Wraps a mutation: tracks busy state and turns thrown errors into a message. */
export function useAction() {
  const { token, handleAuthError } = useWmsAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async <R,>(fn: (token: string) => Promise<R>): Promise<R | undefined> => {
      if (!token) return undefined;
      setBusy(true);
      setError(null);
      try {
        return await fn(token);
      } catch (err) {
        if (!handleAuthError(err)) setError(err instanceof Error ? err.message : 'Something went wrong');
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [token, handleAuthError],
  );

  return { run, busy, error, setError };
}
