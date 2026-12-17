'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Product } from '@/lib/types';
import { useAuth } from './AuthContext';
import { fetchWishlist, toggleWishlistApi } from '@/lib/api-client';

interface WishlistContextValue {
  items: Product[];
  loading: boolean;
  count: number;
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (product: Product) => Promise<void>;
}

const WishlistContext = createContext<WishlistContextValue>({
  items: [],
  loading: false,
  count: 0,
  isWishlisted: () => false,
  toggleWishlist: async () => {},
});

export function WishlistProvider({ children }: { children: React.ReactNode }) {
  const { user, token } = useAuth();
  const isSignedIn = Boolean(user && token);
  const [items, setItems] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!isSignedIn || !token) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await fetchWishlist(token);
      setItems(list);
    } finally {
      setLoading(false);
    }
  }, [isSignedIn, token]);

  useEffect(() => {
    load();
  }, [load]);

  const idSet = useMemo(() => new Set(items.map((p) => p.id)), [items]);

  const isWishlisted = useCallback(
    (productId: string) => isSignedIn && idSet.has(productId),
    [idSet, isSignedIn],
  );

  const toggleWishlist = useCallback(
    async (product: Product) => {
      if (!isSignedIn || !token) return;
      const currentlySaved = idSet.has(product.id);
      // Optimistic toggle
      setItems((prev) =>
        currentlySaved ? prev.filter((p) => p.id !== product.id) : [product, ...prev],
      );
      try {
        const res = await toggleWishlistApi(product.id, token);
        setItems(res.items);
      } catch {
        // Revert if request failed
        setItems((prev) =>
          currentlySaved ? [product, ...prev] : prev.filter((p) => p.id !== product.id),
        );
      }
    },
    [idSet, isSignedIn, token],
  );

  return (
    <WishlistContext.Provider
      value={{
        items: isSignedIn ? items : [],
        loading,
        count: isSignedIn ? items.length : 0,
        isWishlisted,
        toggleWishlist,
      }}
    >
      {children}
    </WishlistContext.Provider>
  );
}

export const useWishlist = () => useContext(WishlistContext);
