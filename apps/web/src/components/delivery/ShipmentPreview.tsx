'use client';

import React from 'react';
import { AlertTriangle, Banknote, Package } from 'lucide-react';
import { CartDeliveryEstimate } from '@/lib/types';
import { useCurrency } from '@/context/CurrencyContext';
import { Badge, Skeleton } from '@/components/ui/primitives';
import { formatDeliveryDate, formatDeliveryWindow } from './deliveryFormat';

/**
 * Per-warehouse package breakdown for the bag. Shown in cart and checkout;
 * highlights split shipments and lists any line that can't reach the PIN code.
 */
export function ShipmentPreview({
  estimate,
  loading,
  error,
}: {
  estimate: CartDeliveryEstimate | null;
  loading: boolean;
  error: string | null;
}) {
  const { format } = useCurrency();

  if (loading && !estimate) {
    return (
      <div className="space-y-2" aria-busy="true">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }
  if (error) {
    return <p role="alert" className="text-sm text-red-600">{error}</p>;
  }
  if (!estimate) return null;

  const split = estimate.shipments.length > 1;

  return (
    <div className={`space-y-3 ${loading ? 'opacity-60' : ''}`} aria-live="polite">
      {estimate.unavailable.length > 0 && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
          <p className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            {estimate.message}
          </p>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-xs">
            {estimate.unavailable.map((u, i) => (
              <li key={`${u.variantId}-${i}`}>
                {u.productTitle ?? 'An item'}
                {u.reason === 'OUT_OF_STOCK_FOR_LOCATION'
                  ? ` — only ${u.availableQty} available for ${estimate.deliveryPincode}`
                  : u.reason === 'NOT_SERVICEABLE'
                    ? ` — can't ship to ${estimate.deliveryPincode}`
                    : u.reason === 'NO_DELIVERY_DATE'
                      ? ' — no delivery date can be worked out right now'
                      : ' — no longer available'}
              </li>
            ))}
          </ul>
        </div>
      )}

      {split && (
        <p className="text-xs font-semibold text-brand-ink">
          Your order ships in {estimate.shipments.length} packages from different warehouses.
        </p>
      )}

      <ol className="space-y-2">
        {estimate.shipments.map((s) => (
          <li key={s.warehouseId} className="rounded-xl border border-brand-border bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-sm font-bold text-brand-ink">
                <Package className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                {split ? `Package ${s.index}` : 'Your package'}
                <span className="font-medium text-brand-muted">· from {s.shipsFrom.city}</span>
              </p>
              {s.estimatedDelivery && (
                <span className="text-xs font-semibold text-emerald-700">
                  Estimated arrival {formatDeliveryWindow(s.estimatedDelivery.earliestDate, s.estimatedDelivery.latestDate)}
                </span>
              )}
            </div>
            {s.estimatedDelivery?.dispatchDate && (
              <p className="mt-0.5 text-[11px] text-brand-muted">
                Ships by {formatDeliveryDate(s.estimatedDelivery.dispatchDate)} · estimate, not a guaranteed date
              </p>
            )}
            <ul className="mt-1.5 space-y-0.5 text-xs text-brand-muted">
              {s.items.map((it) => (
                <li key={it.variantId}>
                  {it.productTitle} × {it.quantity}
                </li>
              ))}
            </ul>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px]">
              <Badge variant={s.codAvailable ? 'trust' : 'neutral'}>
                <Banknote className="h-3 w-3" aria-hidden="true" />
                {s.codAvailable ? 'COD available' : 'No COD'}
              </Badge>
              {!estimate.freeShippingApplied && (
                <Badge variant="neutral">Shipping {format(s.shippingChargeCents)}</Badge>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
