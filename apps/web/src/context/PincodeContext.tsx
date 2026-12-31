'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export const PINCODE_REGEX = /^[1-9][0-9]{5}$/;
const STORAGE_KEY = 'clickcart_delivery_pincode_v1';

interface PincodeContextValue {
  /** Saved 6-digit delivery PIN code, or null if the shopper has not set one. */
  pincode: string | null;
  /** True once localStorage has been read (avoids a flash of "Enter PIN"). */
  ready: boolean;
  /** Saves a valid PIN code; returns false (and saves nothing) if invalid. */
  setPincode: (value: string) => boolean;
  clearPincode: () => void;
}

const PincodeContext = createContext<PincodeContextValue>({
  pincode: null,
  ready: false,
  setPincode: () => false,
  clearPincode: () => {},
});

/**
 * Global delivery PIN code, persisted in localStorage so the shopper enters it once and
 * every product page, the cart and checkout reuse it. Synced across open tabs.
 */
export function PincodeProvider({ children }: { children: React.ReactNode }) {
  const [pincode, setPincodeState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved && PINCODE_REGEX.test(saved)) setPincodeState(saved);
    } catch {
      // Storage unavailable (private mode): keep in memory only.
    }
    setReady(true);

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      setPincodeState(e.newValue && PINCODE_REGEX.test(e.newValue) ? e.newValue : null);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const setPincode = useCallback((value: string) => {
    const next = value.trim();
    if (!PINCODE_REGEX.test(next)) return false;
    setPincodeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
    return true;
  }, []);

  const clearPincode = useCallback(() => {
    setPincodeState(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors.
    }
  }, []);

  return (
    <PincodeContext.Provider value={{ pincode, ready, setPincode, clearPincode }}>
      {children}
    </PincodeContext.Provider>
  );
}

export const usePincode = () => useContext(PincodeContext);
