'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { AdminAccount } from '@/lib/types';

// v2: sessions now come from the `admins` table (older customer-style sessions are ignored).
const TOKEN_KEY = 'clickcart_admin_token_v2';
const USER_KEY = 'clickcart_admin_account_v2';
const isCentralAdmin = (a: AdminAccount | null | undefined) => a?.role === 'SUPER_ADMIN' || a?.role === 'ADMIN';

interface AdminAuthContextValue {
  user: AdminAccount | null;
  token: string | null;
  ready: boolean;
  setSession: (token: string, user: AdminAccount) => void;
  logout: () => void;
}

const AuthContext = createContext<AdminAuthContextValue>({
  user: null,
  token: null,
  ready: false,
  setSession: () => {},
  logout: () => {},
});

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminAccount | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const savedToken = window.localStorage.getItem(TOKEN_KEY);
      const savedUser = window.localStorage.getItem(USER_KEY);
      if (savedToken && savedUser) {
        const parsed = JSON.parse(savedUser) as AdminAccount;
        if (isCentralAdmin(parsed)) {
          setToken(savedToken);
          setUser(parsed);
        }
      }
    } catch {
      // ignore
    } finally {
      setReady(true);
    }
  }, []);

  const setSession = (nextToken: string, nextUser: AdminAccount) => {
    setToken(nextToken);
    setUser(nextUser);
    window.localStorage.setItem(TOKEN_KEY, nextToken);
    window.localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem('atelier_admin_token');
    window.localStorage.removeItem(USER_KEY);
    window.localStorage.removeItem('atelier_admin_user');
  };

  return (
    <AuthContext.Provider value={{ user, token, ready, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAdminAuth = () => useContext(AuthContext);
