'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ApiError, fetchMe } from '@/lib/api';
import type { WmsMe } from '@/lib/types';

const TOKEN_KEY = 'clickcart_wms_token_v2';
const ME_KEY = 'clickcart_wms_me_v2';

interface WmsAuthValue {
  me: WmsMe | null;
  token: string | null;
  ready: boolean;
  setSession: (token: string, me: WmsMe) => void;
  logout: () => void;
  /** Call on any 401/403 from the API: the account was deactivated or moved. */
  handleAuthError: (err: unknown) => boolean;
}

const Ctx = createContext<WmsAuthValue>({
  me: null,
  token: null,
  ready: false,
  setSession: () => {},
  logout: () => {},
  handleAuthError: () => false,
});

export function WmsAuthProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<WmsMe | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const logout = useCallback(() => {
    setToken(null);
    setMe(null);
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(ME_KEY);
  }, []);

  const setSession = useCallback((nextToken: string, nextMe: WmsMe) => {
    setToken(nextToken);
    setMe(nextMe);
    window.localStorage.setItem(TOKEN_KEY, nextToken);
    window.localStorage.setItem(ME_KEY, JSON.stringify(nextMe));
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem(TOKEN_KEY);
    const savedMe = window.localStorage.getItem(ME_KEY);
    if (!saved) {
      setReady(true);
      return;
    }
    let cached = false;
    try {
      if (savedMe) {
        setToken(saved);
        setMe(JSON.parse(savedMe) as WmsMe);
        cached = true;
      }
    } catch {
      // ignore corrupt cache
    }
    // Show the app from cache immediately; only wait on the network when nothing is cached.
    if (cached) setReady(true);
    // Re-validate in the background: role or warehouse may have changed, or access been revoked.
    fetchMe(saved)
      .then((fresh) => setSession(saved, fresh))
      .catch((err) => {
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) logout();
      })
      .finally(() => setReady(true));
  }, [logout, setSession]);

  const handleAuthError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && (err.status === 401 || (err.status === 403 && /not assigned|deactivated/i.test(err.message)))) {
        logout();
        return true;
      }
      return false;
    },
    [logout],
  );

  return (
    <Ctx.Provider value={{ me, token, ready, setSession, logout, handleAuthError }}>{children}</Ctx.Provider>
  );
}

export const useWmsAuth = () => useContext(Ctx);
