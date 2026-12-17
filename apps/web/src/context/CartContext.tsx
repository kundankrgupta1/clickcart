'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { CartLineItem } from '@/lib/types';
import { useAuth } from './AuthContext';

interface CartContextValue {
  items: CartLineItem[];
  isDrawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  addItem: (item: CartLineItem) => void;
  updateQuantity: (variantId: string, quantity: number) => void;
  removeItem: (variantId: string) => void;
  clearCart: () => void;
  itemCount: number;
  subtotalCents: number;
}

const CartContext = createContext<CartContextValue>({
  items: [],
  isDrawerOpen: false,
  openDrawer: () => {},
  closeDrawer: () => {},
  addItem: () => {},
  updateQuantity: () => {},
  removeItem: () => {},
  clearCart: () => {},
  itemCount: 0,
  subtotalCents: 0,
});

const STORAGE_KEY_PREFIX = 'atelier_cart_v1';

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const isSignedIn = Boolean(user && token);
  const storageKey = user ? `${STORAGE_KEY_PREFIX}_${user.id}` : null;

  const [items, setItems] = useState<CartLineItem[]>([]);
  const [isDrawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!isSignedIn || !storageKey) {
      setItems([]);
      setDrawerOpen(false);
      return;
    }
    try {
      const raw = window.localStorage.getItem(storageKey);
      setItems(raw ? JSON.parse(raw) : []);
    } catch {
      setItems([]);
    }
  }, [isSignedIn, storageKey]);

  const persist = (next: CartLineItem[]) => {
    setItems(next);
    if (!storageKey) return;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage quota error
    }
  };

  const openDrawer = () => {
    if (!isSignedIn) return;
    setDrawerOpen(true);
  };

  const addItem = (incoming: CartLineItem) => {
    if (!isSignedIn) return;
    const existing = items.find((i) => i.variantId === incoming.variantId);
    let next: CartLineItem[];
    if (existing) {
      next = items.map((i) =>
        i.variantId === incoming.variantId
          ? { ...i, quantity: Math.min(i.maxStock, i.quantity + incoming.quantity) }
          : i,
      );
    } else {
      next = [...items, incoming];
    }
    persist(next);
    setDrawerOpen(true);
  };

  const updateQuantity = (variantId: string, quantity: number) => {
    if (!isSignedIn) return;
    if (quantity <= 0) {
      removeItem(variantId);
      return;
    }
    persist(
      items.map((i) =>
        i.variantId === variantId
          ? { ...i, quantity: Math.min(i.maxStock, quantity) }
          : i,
      ),
    );
  };

  const removeItem = (variantId: string) => {
    if (!isSignedIn) return;
    persist(items.filter((i) => i.variantId !== variantId));
  };

  const clearCart = () => persist([]);

  const itemCount = isSignedIn ? items.reduce((sum, i) => sum + i.quantity, 0) : 0;
  const subtotalCents = isSignedIn
    ? items.reduce((sum, i) => sum + i.unitPriceCents * i.quantity, 0)
    : 0;

  return (
    <CartContext.Provider
      value={{
        items: isSignedIn ? items : [],
        isDrawerOpen: isSignedIn && isDrawerOpen,
        openDrawer,
        closeDrawer: () => setDrawerOpen(false),
        addItem,
        updateQuantity,
        removeItem,
        clearCart,
        itemCount,
        subtotalCents,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
