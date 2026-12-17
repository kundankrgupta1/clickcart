'use client';

import React, { createContext, useContext } from 'react';
import { formatMoney, SupportedCurrency } from '@/lib/currency';

interface CurrencyContextValue {
  currency: SupportedCurrency;
  format: (paiseInr: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue>({
  currency: 'INR',
  format: (paise) => formatMoney(paise),
});

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  return (
    <CurrencyContext.Provider
      value={{
        currency: 'INR',
        format: (paiseInr: number) => formatMoney(paiseInr),
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export const useCurrency = () => useContext(CurrencyContext);
