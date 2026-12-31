'use client';

import { useEffect, useMemo, useState } from 'react';
import { estimateCartDelivery } from '@/lib/api-client';
import { CartDeliveryEstimate, CartLineItem } from '@/lib/types';
import { PINCODE_REGEX } from '@/context/PincodeContext';

/** Server-side split-shipment plan for the bag (re-fetched when PIN or bag changes). */
export function useCartDeliveryEstimate(items: CartLineItem[], pincode: string | null | undefined) {
  const [estimate, setEstimate] = useState<CartDeliveryEstimate | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Stable key so quantity edits re-quote but re-renders don't.
  const itemsKey = useMemo(
    () => items.map((i) => `${i.variantId}:${i.quantity}`).sort().join('|'),
    [items],
  );

  useEffect(() => {
    if (!pincode || !PINCODE_REGEX.test(pincode) || items.length === 0) {
      setEstimate(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = setTimeout(() => {
      estimateCartDelivery({
        deliveryPincode: pincode,
        items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      })
        .then((r) => !cancelled && setEstimate(r))
        .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not estimate delivery'))
        .finally(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pincode, itemsKey]);

  return { estimate, loading, error };
}
