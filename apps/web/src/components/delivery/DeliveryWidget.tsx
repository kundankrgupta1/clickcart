'use client';

import React, { useEffect, useState } from 'react';
import { Banknote, MapPin, PackageX, Truck } from 'lucide-react';
import { checkDelivery } from '@/lib/api-client';
import { DeliveryCheckResult } from '@/lib/types';
import { usePincode } from '@/context/PincodeContext';
import { useCurrency } from '@/context/CurrencyContext';
import { Badge, Skeleton } from '@/components/ui/primitives';
import { PincodeForm } from './PincodeForm';
import { formatDeliveryDate, formatDeliveryWindow } from './deliveryFormat';

/**
 * Product-page delivery availability for the shopper's saved PIN code:
 * ETA window, ships-from city, COD badge, shipping fee, or "out of stock for your location".
 */
export function DeliveryWidget({
  productId,
  variantId,
  quantity,
}: {
  productId: string;
  variantId?: string;
  quantity: number;
}) {
  const { pincode, ready } = usePincode();
  const { format } = useCurrency();
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<DeliveryCheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pincode) {
      setResult(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    checkDelivery({ productId, variantId, deliveryPincode: pincode, quantity })
      .then((r) => !cancelled && setResult(r))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Could not check delivery'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [pincode, productId, variantId, quantity]);

  const showForm = ready && (!pincode || editing);

  return (
    <section aria-labelledby="delivery-widget-title" className="mt-5 rounded-xl border border-brand-border p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="delivery-widget-title" className="flex items-center gap-1.5 text-sm font-bold text-brand-ink">
          <Truck className="h-4 w-4 text-brand-primary" aria-hidden="true" />
          Delivery
        </h2>
        {pincode && !editing && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="tabular-nums">{pincode}</span> · Change
          </button>
        )}
      </div>

      {showForm && (
        <div className="mt-3">
          {!pincode && (
            <p className="mb-2 text-xs text-brand-muted">
              Enter your PIN code to see delivery date, COD and shipping fee.
            </p>
          )}
          <PincodeForm idPrefix="pdp-pin" autoFocus={editing} onSaved={() => setEditing(false)} />
        </div>
      )}

      {pincode && !editing && (
        <div className="mt-3" aria-live="polite">
          {loading && !result ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-4 w-32" />
            </div>
          ) : error ? (
            <p role="alert" className="text-sm text-red-600">{error}</p>
          ) : result && !result.deliverable ? (
            <p className="flex items-start gap-2 text-sm font-semibold text-red-600">
              <PackageX className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {/Out of stock/i.test(result.message) ? 'Out of stock for your location' : result.message}
                <span className="block text-xs font-normal text-brand-muted">
                  Try another PIN code, or check back after restock.
                </span>
              </span>
            </p>
          ) : result && result.estimatedDelivery ? (
            <div className={`space-y-2 ${loading ? 'opacity-60' : ''}`}>
              <p className="text-sm text-brand-ink">
                <span className="font-bold">
                  Estimated delivery{' '}
                  {formatDeliveryWindow(result.estimatedDelivery.earliestDate, result.estimatedDelivery.latestDate)}
                </span>
                <span className="text-brand-muted"> ({result.estimatedDelivery.label})</span>
              </p>
              <p className="text-xs text-brand-muted">
                {result.estimatedDelivery.dispatchDate
                  ? `Ships by ${formatDeliveryDate(result.estimatedDelivery.dispatchDate)} if ordered now. `
                  : ''}
                An estimate from the warehouse working days and courier transit, not a guaranteed date.
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={result.codAvailable ? 'trust' : 'neutral'}>
                  <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                  {result.codAvailable ? 'Cash on Delivery available' : 'COD not available'}
                </Badge>
                <Badge variant={result.shippingChargeCents ? 'neutral' : 'trust'}>
                  {result.shippingChargeCents ? `Shipping ${format(result.shippingChargeCents)}` : 'Free delivery'}
                </Badge>
              </div>
              {result.shipsFrom && (
                <p className="text-xs text-brand-muted">
                  Ships from {result.shipsFrom.city}
                  {result.packageCount > 1 ? ` and ${result.packageCount - 1} more location(s)` : ''}
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </section>
  );
}
