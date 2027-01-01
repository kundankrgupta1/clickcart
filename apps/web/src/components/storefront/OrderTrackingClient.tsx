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
import { downloadMyInvoice, fetchMyOrder, fetchMyOrderInvoices, trackOrderByNumber } from '@/lib/api-client';
import { Order, OrderStatus, PublicOrderTracking } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { formatMoney } from '@/lib/currency';
import { formatDeliveryDate, formatDeliveryWindow } from '@/components/delivery/deliveryFormat';
import { OrderReturnsSection } from '@/components/storefront/OrderReturnsSection';

// Fixed locale + time zone so the server render and the browser produce identical text
// (locale-default formatting differs between Node and the browser → hydration error).
const IST_DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const IST_DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
const formatIstDate = (iso: string) => IST_DATE.format(new Date(iso));
const formatIstDateTime = (iso: string) => IST_DATE_TIME.format(new Date(iso));

const SHIPMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Being prepared',
  PICKING: 'Being prepared',
  PICKED: 'Being prepared',
  PACKED: 'Packed',
  PICKED_UP: 'Picked up',
  IN_TRANSIT: 'In transit',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  RTO: 'Returning to seller',
  CANCELLED: 'Cancelled',
};

const TIMELINE_STEPS: Array<{
  status: OrderStatus;
  label: string;
  description: string;
}> = [
  { status: 'ORDER_PLACED', label: 'Order Placed', description: 'Payment & inventory verified' },
  { status: 'PACKED', label: 'Packed', description: 'Quality checked & sealed' },
  { status: 'SHIPPED', label: 'Shipped', description: 'Handed to the courier' },
  { status: 'OUT_FOR_DELIVERY', label: 'Out for Delivery', description: 'With local delivery partner' },
  { status: 'DELIVERED', label: 'Delivered', description: 'Signed and received' },
];

export function OrderTrackingClient({
  orderNumber,
  initialOrder,
}: {
  orderNumber: string;
  initialOrder: PublicOrderTracking | null;
}) {
  const { token, user } = useAuth();
  const [order, setOrder] = useState<Order | PublicOrderTracking | null>(initialOrder);
  const [checking, setChecking] = useState(!initialOrder);
  const [invoices, setInvoices] = useState<Record<string, { id: string; invoiceNumber: string }>>({});
  const [invoiceError, setInvoiceError] = useState<string | null>(null);

  // The public tracker has no personal details or prices; the signed-in owner gets the full order.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mine = token ? await fetchMyOrder(orderNumber, token) : null;
      const next = mine ?? (initialOrder ? null : await trackOrderByNumber(orderNumber));
      if (!cancelled && (mine || next)) setOrder(mine ?? next);
      if (mine && token) {
        const list = await fetchMyOrderInvoices(orderNumber, token).catch(() => []);
        if (!cancelled) setInvoices(Object.fromEntries(list.map((i) => [i.shipmentId, { id: i.id, invoiceNumber: i.invoiceNumber }])));
      }
      if (!cancelled) setChecking(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [orderNumber, initialOrder, token]);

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
  const full: Order | null = 'shippingAddress' in order ? order : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-border pb-6">
        <div>
          <Badge variant="trust">Live Order Tracking</Badge>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-brand-ink">
            Order {order.orderNumber}
          </h1>
          <p className="mt-1 text-sm text-brand-muted">
            Placed on {formatIstDate(order.createdAt)} · Payment:{' '}
            <strong className="text-brand-ink">
              {order.paymentProvider === 'COD'
                ? `Cash on Delivery (${order.paymentStatus === 'PAID' ? 'paid' : order.paymentStatus === 'REFUNDED' ? 'refunded' : 'pay on delivery'})`
                : `${order.paymentProvider} (${order.paymentStatus})`}
            </strong>
          </p>
        </div>

        {order.status === 'PAYMENT_PENDING' && (
          <p role="status" className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>Waiting for payment.</strong> Your items are held for a short time. If money has already been
            taken, the order is confirmed automatically once the payment gateway tells us. Otherwise it is cancelled
            and nothing is charged.
          </p>
        )}
        {order.status === 'CANCELLED' && order.paymentStatus === 'PAID' && (
          <p role="status" className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            This order was cancelled after it was paid. The amount will be refunded to your original payment method.
          </p>
        )}
        {full && full.paymentProvider === 'COD' && full.paymentStatus === 'PENDING' && order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && (
          <p role="status" className="w-full rounded-xl border border-brand-border bg-brand-subtle px-4 py-3 text-sm text-brand-ink">
            Please keep <strong className="tabular-nums">{formatMoney(full.totalCents)}</strong> ready to pay the courier in cash when your order arrives.
          </p>
        )}
        {order.courierName && (
          <Card className="bg-brand-subtle px-4 py-3 text-xs">
            <p className="font-bold text-brand-ink">{order.courierName}</p>
            <p className="mt-0.5 font-mono text-brand-primary">
              Tracking: {order.trackingNumber || 'Pending assignment'}
            </p>
          </Card>
        )}
      </div>

      {(order.shipments?.length ?? 0) > 0 && (
        <Card className="mt-8 p-6">
          <h2 className="text-base font-bold text-brand-ink">
            {order.shipments!.length > 1 ? `Your order ships in ${order.shipments!.length} packages` : 'Your package'}
          </h2>
          <ol className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {order.shipments!.map((s, idx) => {
              const lines = order.items.filter((i) => i.shipmentId === s.id);
              return (
                <li key={s.id} className="rounded-xl border border-brand-border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-sm font-bold text-brand-ink">
                      <Package className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                      {s.kind === 'REPLACEMENT' ? 'Free replacement' : `Package ${idx + 1}`}
                      {s.warehouse && <span className="font-medium text-brand-muted">· from {s.warehouse.city}</span>}
                    </p>
                    <Badge variant={s.shipmentStatus === 'DELIVERED' ? 'trust' : s.shipmentStatus === 'RTO' || s.shipmentStatus === 'CANCELLED' ? 'danger' : 'accent'}>
                      {SHIPMENT_STATUS_LABEL[s.shipmentStatus] ?? s.shipmentStatus}
                    </Badge>
                  </div>
                  {s.estimatedDeliveryDate && s.shipmentStatus !== 'DELIVERED' && s.shipmentStatus !== 'CANCELLED' && (
                    <p className="mt-1 text-xs text-brand-muted">
                      Estimated delivery{' '}
                      <strong className="text-brand-ink">
                        {formatDeliveryWindow(s.estimatedDeliveryStart ?? s.estimatedDeliveryDate, s.estimatedDeliveryDate)}
                      </strong>
                      {s.estimatedDispatchDate && !s.awbNumber && <> · ships by {formatDeliveryDate(s.estimatedDispatchDate)}</>}
                      <span className="block text-[11px]">Estimated at checkout, not a guaranteed date.</span>
                    </p>
                  )}
                  <ul className="mt-2 space-y-0.5 text-xs text-brand-muted">
                    {lines.map((l) => (
                      <li key={l.id}>
                        {l.productTitle} × {l.quantity}
                      </li>
                    ))}
                  </ul>
                  {(s.courierName || s.awbNumber) && (
                    <p className="mt-2 font-mono text-[11px] text-brand-primary">
                      {s.courierName}
                      {s.awbNumber ? ` · AWB ${s.awbNumber}` : ''}
                      {s.trackingUrl && (
                        <>
                          {' · '}
                          <a href={s.trackingUrl} target="_blank" rel="noreferrer" className="underline">
                            Track
                          </a>
                        </>
                      )}
                    </p>
                  )}
                  {invoices[s.id] && token && (
                    <button
                      type="button"
                      className="mt-2 text-xs font-semibold text-brand-primary underline"
                      onClick={() => {
                        setInvoiceError(null);
                        downloadMyInvoice(order.orderNumber, invoices[s.id], token).catch((e) => setInvoiceError(e instanceof Error ? e.message : String(e)));
                      }}
                    >
                      Download tax invoice {invoices[s.id].invoiceNumber}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
          {invoiceError && <p className="mt-3 text-xs text-red-700">{invoiceError}</p>}
        </Card>
      )}

      {full && token && <OrderReturnsSection orderNumber={order.orderNumber} token={token} accountName={user?.fullName ?? null} />}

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
                  {formatIstDateTime(ev.createdAt)}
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
                {'lineTotalCents' in item && (
                  <span className="tabular-nums font-bold text-brand-ink">
                    {formatMoney(item.lineTotalCents)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card className="bg-brand-subtle p-6">
          <h2 className="text-base font-bold text-brand-ink">Delivery Destination</h2>
          {full ? (
            <>
              <address className="mt-3 not-italic text-sm leading-relaxed text-brand-muted">
                <strong className="block text-brand-ink">{full.shippingAddress.fullName}</strong>
                {full.shippingAddress.addressLine1}
                <br />
                {full.shippingAddress.city}, {full.shippingAddress.stateProvince}{' '}
                {full.shippingAddress.postalCode}
                <br />
                {full.shippingAddress.countryCode} · {full.shippingAddress.phone}
              </address>
              <div className="mt-4 border-t border-brand-border pt-3 text-sm font-bold text-brand-ink">
                {full.paymentStatus === 'PAID' ? 'Total Paid' : 'Order Total'}:{' '}
                <span className="tabular-nums">{formatMoney(full.totalCents)}</span>
              </div>
              {full.discountCents > 0 && (
                <p className="mt-1 text-xs text-brand-muted">
                  Discount applied: <span className="tabular-nums">{formatMoney(full.discountCents)}</span>
                  {full.couponCode ? ` (includes coupon ${full.couponCode})` : ''}
                </p>
              )}
              {(full.shippingDiscountCents ?? 0) > 0 && (
                <p className="mt-1 text-xs text-brand-muted">
                  Free shipping: <span className="tabular-nums">{formatMoney(full.shippingDiscountCents ?? 0)}</span> waived
                </p>
              )}
              <p className="mt-1 text-xs text-brand-muted">
                {full.pricesIncludeTax ? (
                  <>
                    Includes GST of <span className="tabular-nums">{formatMoney(full.taxCents)}</span>
                  </>
                ) : (
                  <>
                    GST of <span className="tabular-nums">{formatMoney(full.taxCents)}</span> was added to this order
                  </>
                )}
              </p>
            </>
          ) : (
            <p className="mt-3 text-sm leading-relaxed text-brand-muted">
              {'deliveryArea' in order && order.deliveryArea.city
                ? `Delivering to ${order.deliveryArea.city}, ${order.deliveryArea.stateProvince ?? ''}.`
                : 'Delivery address on file.'}{' '}
              <Link href="/auth/login" className="font-semibold text-brand-primary">
                Sign in
              </Link>{' '}
              to see the full address and amounts.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
