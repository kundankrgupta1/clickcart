'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  MapPin,
  Package,
  PackageCheck,
  Truck,
} from 'lucide-react';
import { trackOrderByNumber } from '@/lib/api-client';
import { Order, OrderStatus } from '@/lib/types';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { formatMoney } from '@/lib/currency';

const TIMELINE_STEPS: Array<{
  status: OrderStatus;
  label: string;
  description: string;
}> = [
  { status: 'ORDER_PLACED', label: 'Order Placed', description: 'Payment & inventory verified' },
  { status: 'PACKED', label: 'Packed', description: 'Quality checked & sealed' },
  { status: 'SHIPPED', label: 'Shipped', description: 'Dispatched with global courier' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', description: 'With local delivery partner' },
  { status: 'DELIVERED', label: 'Delivered', description: 'Signed and received' },
];

export function OrderTrackingClient({
  orderNumber,
  initialOrder,
}: {
  orderNumber: string;
  initialOrder: Order | null;
}) {
  const [order, setOrder] = useState<Order | null>(initialOrder);
  const [checking, setChecking] = useState(!initialOrder);

  useEffect(() => {
    if (!initialOrder) {
      trackOrderByNumber(orderNumber)
        .then(setOrder)
        .finally(() => setChecking(false));
    }
  }, [orderNumber, initialOrder]);

  if (checking) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="mt-6 h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-bold text-brand-ink">Order Not Found</h1>
        <p className="mt-2 text-sm text-brand-muted">
          We couldn&apos;t locate order <code className="font-mono">{orderNumber}</code>.
        </p>
        <Link
          href="/orders"
          className="mt-5 inline-flex h-10 items-center rounded-lg bg-brand-primary px-4 text-sm font-semibold text-white"
        >
          Search Another Order
        </Link>
      </div>
    );
  }

  const currentIdx = TIMELINE_STEPS.findIndex((s) => s.status === order.status);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-border pb-6">
        <div>
          <Badge variant="trust">Live Order Tracking</Badge>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-brand-ink">
            Order {order.orderNumber}
          </h1>
          <p className="mt-1 text-sm text-brand-muted">
            Placed on {new Date(order.createdAt).toLocaleDateString()} · Payment:{' '}
            <strong className="text-brand-ink">
              {order.paymentProvider} ({order.paymentStatus})
            </strong>
          </p>
        </div>

        {order.courierName && (
          <Card className="bg-brand-subtle px-4 py-3 text-xs">
            <p className="font-bold text-brand-ink">{order.courierName}</p>
            <p className="mt-0.5 font-mono text-brand-primary">
              Tracking: {order.trackingNumber || 'Pending assignment'}
            </p>
          </Card>
        )}
      </div>

      <Card className="mt-8 p-6 sm:p-8">
        <h2 className="text-base font-bold text-brand-ink">Fulfillment Progress</h2>
        <ol className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-5">
          {TIMELINE_STEPS.map((step, idx) => {
            const completed = idx <= currentIdx;
            const isCurrent = idx === currentIdx;
            return (
              <li
                key={step.status}
                className={`relative rounded-xl border p-4 ${
                  isCurrent
                    ? 'border-brand-primary bg-blue-50/60'
                    : completed
                      ? 'border-emerald-200 bg-emerald-50/40'
                      : 'border-brand-border bg-white opacity-60'
                }`}
              >
                <div className="flex items-center gap-2">
                  {completed ? (
                    <CheckCircle2
                      className={`h-5 w-5 ${
                        isCurrent ? 'text-brand-primary' : 'text-brand-trust'
                      }`}
                      aria-hidden="true"
                    />
                  ) : (
                    <Package className="h-5 w-5 text-slate-300" aria-hidden="true" />
                  )}
                  <span className="text-xs font-bold uppercase tracking-wide text-brand-ink">
                    {step.label}
                  </span>
                </div>
                <p className="mt-2 text-xs text-brand-muted">{step.description}</p>
              </li>
            );
          })}
        </ol>

        <div className="mt-8 border-t border-brand-border pt-6">
          <h3 className="text-sm font-bold text-brand-ink">Shipment Activity Log</h3>
          <ul className="mt-4 space-y-3">
            {order.statusHistory.map((ev) => (
              <li key={ev.id} className="flex items-start gap-3 text-sm">
                <Truck className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                <div className="flex-1">
                  <p className="font-semibold text-brand-ink">
                    {ev.status.replace(/_/g, ' ')}
                    {ev.location && (
                      <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-brand-muted">
                        <MapPin className="h-3 w-3" aria-hidden="true" />
                        {ev.location}
                      </span>
                    )}
                  </p>
                  {ev.note && <p className="text-xs text-brand-muted">{ev.note}</p>}
                </div>
                <span className="tabular-nums text-xs text-brand-muted">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
        <Card className="p-6 md:col-span-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
            <PackageCheck className="h-4 w-4 text-brand-primary" aria-hidden="true" />
            Items in Shipment
          </h2>
          <ul className="mt-4 divide-y divide-slate-100 text-sm">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between py-3">
                <div>
                  <p className="font-semibold text-brand-ink">{item.productTitle}</p>
                  <p className="text-xs text-brand-muted">
                    SKU: {item.sku} · Qty: {item.quantity}
                  </p>
                </div>
                <span className="tabular-nums font-bold text-brand-ink">
                  {formatMoney(item.lineTotalCents)}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="bg-brand-subtle p-6">
          <h2 className="text-base font-bold text-brand-ink">Delivery Destination</h2>
          <address className="mt-3 not-italic text-sm leading-relaxed text-brand-muted">
            <strong className="block text-brand-ink">{order.shippingAddress.fullName}</strong>
            {order.shippingAddress.addressLine1}
            <br />
            {order.shippingAddress.city}, {order.shippingAddress.stateProvince}{' '}
            {order.shippingAddress.postalCode}
            <br />
            {order.shippingAddress.countryCode} · {order.shippingAddress.phone}
          </address>
          <div className="mt-4 border-t border-brand-border pt-3 text-sm font-bold text-brand-ink">
            Total Paid: <span className="tabular-nums">{formatMoney(order.totalCents)}</span>
          </div>
        </Card>
      </div>
    </div>
  );
}
