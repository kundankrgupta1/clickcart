'use client';

import { OrderReturnsPanel } from '@/components/OrderReturnsPanel';
import { ShipmentLogisticsPanel } from '@/components/ShipmentLogisticsPanel';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchAdminOrders, fetchLogistics, fetchOrderInvoices, openAdminPdf, STOREFRONT_URL, updateAdminOrderStatus } from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Order, OrderStatus } from '@/lib/types';
import { Mail, Truck } from 'lucide-react';
import { useEffect, useState } from 'react';

// PAYMENT_PENDING is listed so a waiting order shows its real status; from it only Cancelled is allowed.
const STATUS_OPTIONS: OrderStatus[] = [
    'PAYMENT_PENDING',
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
    const [couriers, setCouriers] = useState<string[]>([]);
    /** FR-INVC-001: the invoice issued for each dispatched parcel, by shipment id. */
    const [invoices, setInvoices] = useState<Record<string, { id: string; invoiceNumber: string }>>({});

    useEffect(() => {
        const dispatched = orders.filter((o) => o.shipments?.some((s) => s.inventoryState !== 'RESERVED'));
        if (!dispatched.length) return;
        let live = true;
        Promise.all(dispatched.map((o) => fetchOrderInvoices(o.id, token).catch(() => [])))
            .then((lists) => {
                if (!live) return;
                const map: Record<string, { id: string; invoiceNumber: string }> = {};
                for (const inv of lists.flat()) map[inv.shipmentId] = { id: inv.id, invoiceNumber: inv.invoiceNumber };
                setInvoices(map);
            })
            .catch(() => undefined);
        return () => {
            live = false;
        };
    }, [orders, token]);

    useEffect(() => {
        fetchLogistics(token)
            .then((v) => setCouriers(v.settings.manualCouriers))
            .catch(() => setCouriers([]));
    }, [token]);

    /** After a parcel change, reload so the parcel and the order roll-up show what the API saved. */
    const reloadAfter = async (r: { type: 'ok' | 'err'; msg: string }) => {
        if (r.type === 'err') {
            setNotice(`Could not save: ${r.msg}`);
            return;
        }
        try {
            const list = await fetchAdminOrders(token);
            setOrders(list);
            setNotice(r.msg);
        } catch (err) {
            setNotice(`${r.msg} (reload failed: ${err instanceof Error ? err.message : 'request failed'})`);
        }
    };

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
        } catch (err) {
            // Keep the real status: the API refused the change (e.g. not allowed from this status).
            setDrafts((prev) => ({ ...prev, [order.id]: { ...draft, status: order.status } }));
            setNotice(
                `Could not update ${order.orderNumber}: ${err instanceof Error ? err.message : 'the request failed'}`,
            );
        }
    };

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">
                    Order &amp; Delivery Management
                </h1>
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
                                            {order.paymentConfirmedVia ? ` · ${order.paymentConfirmedVia === 'WEBHOOK' ? 'webhook' : order.paymentConfirmedVia === 'COD_REMITTANCE' ? 'COD remittance' : 'checkout'}` : ''}
                                        </Badge>
                                        {order.paymentIssue && (
                                            <Badge variant="danger">
                                                {order.paymentIssue === 'PAID_AFTER_CANCELLATION' ? 'Paid after cancellation: refund due' : 'Payment amount mismatch'}
                                            </Badge>
                                        )}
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

                            {(order.shipments?.length ?? 0) > 0 && (
                                <div className="mt-4">
                                    <p className="text-[11px] font-semibold uppercase text-brand-muted">
                                        {order.shipments!.length > 1 ? `Split into ${order.shipments!.length} shipments` : 'Shipment'}
                                    </p>
                                    <ul className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-2">
                                        {order.shipments!.map((s) => (
                                            <li key={s.id} className="rounded-lg border border-brand-border bg-brand-subtle/50 p-3 text-xs">
                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <span className="font-mono font-bold text-brand-ink">
                                                        {s.shipmentNumber}
                                                        {s.kind === 'REPLACEMENT' && <Badge variant="warning" className="ml-1.5">Free replacement</Badge>}
                                                    </span>
                                                    <span className="flex gap-1">
                                                        <Badge variant={s.shipmentStatus === 'DELIVERED' ? 'trust' : s.shipmentStatus === 'RTO' || s.shipmentStatus === 'CANCELLED' ? 'danger' : 'accent'}>
                                                            {s.shipmentStatus.replace(/_/g, ' ')}
                                                        </Badge>
                                                        <Badge variant="neutral">Stock {s.inventoryState.toLowerCase()}</Badge>
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-brand-muted">
                                                    From <strong className="text-brand-ink">{s.warehouse?.code ?? ''} {s.warehouse?.city}</strong>
                                                    {' '}· {s.chargeableWeightKg} kg
                                                    {s.courierName ? ` · ${s.courierName}` : ''}
                                                    {s.awbNumber ? ` · AWB ${s.awbNumber}` : ' · no AWB yet'}
                                                </p>
                                                {invoices[s.id] && (
                                                    <p className="mt-1 text-brand-muted">
                                                        Tax invoice{' '}
                                                        <button
                                                            type="button"
                                                            className="font-mono font-semibold text-brand-primary hover:underline"
                                                            onClick={() =>
                                                                void openAdminPdf(`/api/v1/admin/invoices/${invoices[s.id].id}/pdf`, token).catch((e) =>
                                                                    setNotice(e instanceof Error ? e.message : String(e)),
                                                                )
                                                            }
                                                        >
                                                            {invoices[s.id].invoiceNumber}
                                                        </button>
                                                    </p>
                                                )}
                                                {s.estimatedDeliveryDate && (
                                                    <p className="mt-1 text-brand-muted">
                                                        Estimated: dispatch {s.estimatedDispatchDate ?? '—'}, delivery{' '}
                                                        {s.estimatedDeliveryStart && s.estimatedDeliveryStart !== s.estimatedDeliveryDate
                                                            ? `${s.estimatedDeliveryStart} to ${s.estimatedDeliveryDate}`
                                                            : s.estimatedDeliveryDate}
                                                        {s.estimateSource ? ` · ${s.estimateSource.replace(/_/g, ' ').toLowerCase()}` : ''}
                                                        {s.estimateRuleRef ? ` (${s.estimateRuleRef})` : ''}
                                                    </p>
                                                )}
                                                <p className="mt-1 text-brand-muted">
                                                    {order.items
                                                        .filter((i) => i.shipmentId === s.id)
                                                        .map((i) => `${i.sku} × ${i.quantity}`)
                                                        .join(', ')}
                                                </p>
                                                <ShipmentLogisticsPanel
                                                    key={`${s.id}:${s.awbNumber ?? ''}:${s.shipmentStatus}`}
                                                    shipment={s}
                                                    couriers={couriers}
                                                    token={token}
                                                    onChanged={reloadAfter}
                                                />
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <OrderReturnsPanel order={order} token={token} onChanged={(msg) => void reloadAfter({ type: 'ok', msg })} />

                            {(order.shipments?.length ?? 0) > 0 && (
                                <p className="mt-4 text-[11px] text-brand-muted">
                                    Order status follows its parcels. &quot;Shipped&quot; and later need a courier AWB on every parcel: enter them above first.
                                </p>
                            )}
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
