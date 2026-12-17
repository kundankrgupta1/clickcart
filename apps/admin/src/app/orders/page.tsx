'use client';

import React, { useEffect, useState } from 'react';
import { Mail, Truck } from 'lucide-react';
import { fetchAdminOrders, STOREFRONT_URL, updateAdminOrderStatus } from '@/lib/api-client';
import { useAdminAuth } from '@/context/AuthContext';
import { formatMoney } from '@/lib/currency';
import { Order, OrderStatus } from '@/lib/types';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

const STATUS_OPTIONS: OrderStatus[] = [
  'ORDER_PLACED',
  'PACKED',
  'SHIPPED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

export default function AdminOrdersPage() {
  const { token } = useAdminAuth();

  const [orders, setOrders] = useState<Order[]>([]);
  const [drafts, setDrafts] = useState<
    Record<string, { status: OrderStatus; courierName: string; trackingNumber: string; note: string }>
  >({});
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchAdminOrders(token)
      .then((list) => {
        setOrders(list);
        const init: typeof drafts = {};
        for (const o of list) {
          init[o.id] = {
            status: o.status,
            courierName: o.courierName || '',
            trackingNumber: o.trackingNumber || '',
            note: '',
          };
        }
        setDrafts(init);
      })
      .catch((err) => {
        setOrders([]);
        setNotice(err instanceof Error ? err.message : 'Unable to load orders from API');
      });
  }, [token]);

  const handleUpdate = async (order: Order) => {
    const draft = drafts[order.id];
    if (!draft) return;
    try {
      const updated = await updateAdminOrderStatus(
        order.id,
        {
          status: draft.status,
          courierName: draft.courierName,
          trackingNumber: draft.trackingNumber,
          note: draft.note || undefined,
        },
        token,
      );
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
      setNotice(
        `Updated ${order.orderNumber} to ${draft.status.replace(/_/g, ' ')} and dispatched email notification to ${order.customerEmail}.`,
      );
    } catch {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id
            ? {
                ...o,
                status: draft.status,
                courierName: draft.courierName,
                trackingNumber: draft.trackingNumber,
              }
            : o,
        ),
      );
      setNotice(
        `Preview updated ${order.orderNumber} to ${draft.status.replace(/_/g, ' ')}.`,
      );
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">
          Order &amp; Delivery Management
        </h1>
        <p className="mt-1 text-sm text-brand-muted">
          Update shipping milestones, assign courier tracking numbers, and trigger customer email updates.
        </p>
      </div>

      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
          <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      )}

      <div className="space-y-4">
        {orders.map((order) => {
          const d = drafts[order.id] || {
            status: order.status,
            courierName: order.courierName || '',
            trackingNumber: order.trackingNumber || '',
            note: '',
          };
          return (
            <Card key={order.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-border pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-sm font-bold text-brand-ink">
                      {order.orderNumber}
                    </span>
                    <Badge variant="accent">{order.status.replace(/_/g, ' ')}</Badge>
                    <Badge variant={order.paymentStatus === 'PAID' ? 'trust' : 'warning'}>
                      {order.paymentProvider} · {order.paymentStatus}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-brand-muted">
                    {order.customerName} ({order.customerEmail}) · {order.items.length} item(s) ·{' '}
                    <strong className="tabular-nums text-brand-ink">{formatMoney(order.totalCents)}</strong>
                  </p>
                </div>
                <a
                  href={`${STOREFRONT_URL}/orders/${order.orderNumber}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-semibold text-brand-primary hover:underline"
                >
                  Open Customer Tracker ↗
                </a>
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase text-brand-muted">
                    Shipping Status
                  </label>
                  <select
                    value={d.status}
                    onChange={(e) =>
                      setDrafts({
                        ...drafts,
                        [order.id]: { ...d, status: e.target.value as OrderStatus },
                      })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-2.5 text-xs font-semibold"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-brand-muted">
                    Courier Partner
                  </label>
                  <input
                    value={d.courierName}
                    onChange={(e) =>
                      setDrafts({ ...drafts, [order.id]: { ...d, courierName: e.target.value } })
                    }
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border px-2.5 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase text-brand-muted">
                    Tracking Number
                  </label>
                  <input
                    value={d.trackingNumber}
                    onChange={(e) =>
                      setDrafts({
                        ...drafts,
                        [order.id]: { ...d, trackingNumber: e.target.value },
                      })
                    }
                    placeholder="e.g., DHL-8842-9910"
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border px-2.5 font-mono text-xs"
                  />
                </div>

                <div className="flex items-end">
                  <Button size="sm" onClick={() => handleUpdate(order)} className="w-full h-10">
                    <Truck className="h-3.5 w-3.5" />
                    Save &amp; Notify
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
