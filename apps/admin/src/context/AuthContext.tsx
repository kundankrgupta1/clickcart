'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { AuthUser } from '@/lib/types';

interface AdminAuthContextValue {
  user: AuthUser | null;
  token: string | null;
  ready: boolean;
  setSession: (token: string, user: AuthUser) => void;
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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const savedToken = window.localStorage.getItem('atelier_admin_token');
      const savedUser = window.localStorage.getItem('atelier_admin_user');
      if (savedToken && savedUser) {
        const parsed = JSON.parse(savedUser) as AuthUser;
        if (parsed.role === 'ADMIN') {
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

  const setSession = (nextToken: string, nextUser: AuthUser) => {
    setToken(nextToken);
    setUser(nextUser);
    window.localStorage.setItem('atelier_admin_token', nextToken);
    window.localStorage.setItem('atelier_admin_user', JSON.stringify(nextUser));
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    window.localStorage.removeItem('atelier_admin_token');
    window.localStorage.removeItem('atelier_admin_user');
  };

  return (
    <AuthContext.Provider value={{ user, token, ready, setSession, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAdminAuth = () => useContext(AuthContext);
