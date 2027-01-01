'use client';

import { Notice } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    approveReturn,
    cancelRefund,
    confirmRazorpayRefund,
    fetchLogistics,
    fetchRefund,
    fetchRefunds,
    fetchReturns,
    inspectReturn,
    markRefundFailed,
    Paged,
    recordRefundBankTransfer,
    refundInstead,
    RefundStatus,
    RefundView,
    rejectReturn,
    retryReplacement,
    ReturnStatus,
    ReturnView,
    scheduleReturnPickup,
    sendRefund,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Info, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

const input = 'h-9 rounded-lg border border-brand-border bg-white px-2 text-xs';
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '—');

const RETURN_LABEL: Record<ReturnStatus, string> = {
    REQUESTED: 'Requested',
    APPROVED: 'Approved: arrange pickup',
    REJECTED: 'Not accepted',
    PICKUP_SCHEDULED: 'Pickup booked',
    INSPECTED: 'Checked: refund pending',
    REPLACEMENT_UNAVAILABLE: 'Replacement out of stock',
    COMPLETED: 'Completed',
    CANCELLED: 'Cancelled',
};
const RETURN_VARIANT: Record<ReturnStatus, 'neutral' | 'trust' | 'warning' | 'danger' | 'accent'> = {
    REQUESTED: 'warning',
    APPROVED: 'accent',
    REJECTED: 'neutral',
    PICKUP_SCHEDULED: 'accent',
    INSPECTED: 'warning',
    REPLACEMENT_UNAVAILABLE: 'danger',
    COMPLETED: 'trust',
    CANCELLED: 'neutral',
};
const REFUND_LABEL: Record<RefundStatus, string> = {
    AWAITING_BANK_DETAILS: 'Waiting for customer bank details',
    READY: 'Ready to pay',
    SENDING: 'Sent, answer unknown',
    PROCESSING: 'Processing at Razorpay',
    PROCESSED: 'Refunded',
    FAILED: 'Failed',
    CANCELLED: 'Cancelled',
};
const OPEN_RETURNS = 'REQUESTED,APPROVED,PICKUP_SCHEDULED,INSPECTED,REPLACEMENT_UNAVAILABLE';
const OPEN_REFUNDS = 'AWAITING_BANK_DETAILS,READY,SENDING,PROCESSING,FAILED';

/** FR-RET-001: returns, replacements and refunds, in the order the work happens. */
export default function ReturnsPage() {
    const [tab, setTab] = useState<'returns' | 'refunds'>('returns');
    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">Returns &amp; Refunds</h1>
                <p className="mt-1 text-sm text-brand-muted">
                    Customers ask within each product&apos;s return window (7 days after delivery by default). Approve, book the courier pickup (free
                    for the customer), and check the goods when they arrive. Then a refund with a credit note, or a free replacement parcel, is
                    created. Refunds are only sent when you send them.
                </p>
            </div>
            <div className="flex gap-2" role="tablist">
                {(
                    [
                        ['returns', 'Returns'],
                        ['refunds', 'Refunds'],
                    ] as const
                ).map(([k, label]) => (
                    <Button key={k} size="sm" role="tab" aria-selected={tab === k} variant={tab === k ? 'primary' : 'outline'} onClick={() => setTab(k)}>
                        {label}
                    </Button>
                ))}
            </div>
            {tab === 'returns' ? <ReturnsTab /> : <RefundsTab />}
        </div>
    );
}

function useList<T>(fetcher: (q: { status?: string; q?: string; page?: number }) => Promise<Paged<T>>, initialStatus: string) {
    const [query, setQuery] = useState<{ status?: string; q?: string; page?: number }>({ status: initialStatus });
    const [data, setData] = useState<Paged<T> | null>(null);
    const [loading, setLoading] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const load = useCallback(async () => {
        setLoading(true);
        try {
            setData(await fetcher(query));
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [query]);
    useEffect(() => {
        void load();
    }, [load]);
    return { query, setQuery, data, loading, notice, setNotice, load };
}

function Filters({
    statuses,
    openValue,
    value,
    onApply,
    loading,
    placeholder,
}: {
    statuses: Record<string, string>;
    openValue: string;
    value: { status?: string; q?: string };
    onApply: (v: { status?: string; q?: string }) => void;
    loading: boolean;
    placeholder: string;
}) {
    const [draft, setDraft] = useState(value);
    return (
        <Card className="p-4">
            <form
                className="flex flex-wrap items-end gap-3 text-sm"
                onSubmit={(e) => {
                    e.preventDefault();
                    onApply(draft);
                }}
            >
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase text-brand-muted">Status</span>
                    <select className={input} value={draft.status ?? ''} onChange={(e) => setDraft({ ...draft, status: e.target.value || undefined })}>
                        <option value={openValue}>Needs action</option>
                        <option value="">All</option>
                        {Object.entries(statuses).map(([k, v]) => (
                            <option key={k} value={k}>
                                {v}
                            </option>
                        ))}
                    </select>
                </label>
                <label className="flex min-w-[220px] flex-1 flex-col gap-1">
                    <span className="text-[11px] font-semibold uppercase text-brand-muted">Search</span>
                    <input className={input} placeholder={placeholder} value={draft.q ?? ''} onChange={(e) => setDraft({ ...draft, q: e.target.value || undefined })} />
                </label>
                <Button type="submit" size="sm" disabled={loading}>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    {loading ? 'Loading…' : 'Apply'}
                </Button>
            </form>
        </Card>
    );
}

function Pager<T>({ data, onPage }: { data: Paged<T>; onPage: (p: number) => void }) {
    const pages = Math.max(1, Math.ceil(data.total / data.limit));
    if (pages <= 1) return null;
    return (
        <div className="mt-3 flex items-center justify-end gap-2 text-xs">
            <Button size="sm" variant="outline" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
                Previous
            </Button>
            <span>
                Page {data.page} of {pages}
            </span>
            <Button size="sm" variant="outline" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>
                Next
            </Button>
        </div>
    );
}

// ---------------------------------------------------------------- returns

function ReturnsTab() {
    const { token } = useAdminAuth();
    const list = useList<ReturnView>((q) => fetchReturns(q, token), OPEN_RETURNS);
    const [couriers, setCouriers] = useState<string[]>([]);
    useEffect(() => {
        fetchLogistics(token)
            .then((v) => setCouriers(v.settings.manualCouriers))
            .catch(() => setCouriers([]));
    }, [token]);

    const run = async (fn: () => Promise<unknown>, msg: string) => {
        list.setNotice(null);
        try {
            await fn();
            list.setNotice({ type: 'ok', msg });
            await list.load();
            return true;
        } catch (err) {
            list.setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
            return false;
        }
    };

    return (
        <div className="space-y-4">
            <Notice notice={list.notice} />
            <Filters
                statuses={RETURN_LABEL}
                openValue={OPEN_RETURNS}
                value={list.query}
                loading={list.loading}
                placeholder="Return, order, customer or pickup AWB"
                onApply={(v) => list.setQuery({ ...v, page: 1 })}
            />
            {!list.data || list.data.items.length === 0 ? (
                <Card className="p-5 text-sm text-brand-muted">{list.loading ? 'Loading…' : 'No returns match.'}</Card>
            ) : (
                <>
                    {list.data.items.map((r) => (
                        <ReturnCard key={r.id} r={r} couriers={couriers} token={token} run={run} />
                    ))}
                    <Pager data={list.data} onPage={(page) => list.setQuery({ ...list.query, page })} />
                </>
            )}
        </div>
    );
}

function ReturnCard({
    r,
    couriers,
    token,
    run,
}: {
    r: ReturnView;
    couriers: string[];
    token: string | null;
    run: (fn: () => Promise<unknown>, msg: string) => Promise<boolean>;
}) {
    const [rejecting, setRejecting] = useState('');
    const [showReject, setShowReject] = useState(false);
    const [pickup, setPickup] = useState({ courierName: couriers[0] ?? '', awbNumber: '', trackingUrl: '' });
    const [inspecting, setInspecting] = useState(false);
    const [counts, setCounts] = useState<Record<string, { restocked: number; damaged: number; rejected: number }>>(
        Object.fromEntries(r.items.map((i) => [i.id, { restocked: i.quantity, damaged: 0, rejected: 0 }])),
    );
    const [inspectNote, setInspectNote] = useState('');
    const addr = r.pickupAddress;

    return (
        <Card className="space-y-3 p-5 text-xs">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-brand-ink">{r.returnNumber}</span>
                        <Badge variant={RETURN_VARIANT[r.status]}>{RETURN_LABEL[r.status]}</Badge>
                        <Badge variant="neutral">{r.resolution === 'REFUND' ? 'Refund' : 'Replacement'}</Badge>
                        {r.paymentProvider === 'COD' && <Badge variant="neutral">COD order</Badge>}
                        {r.requestedBy === 'ADMIN' && <Badge variant="neutral">Raised by admin</Badge>}
                    </div>
                    <p className="mt-1 text-brand-muted">
                        Order <span className="font-mono">{r.orderNumber}</span> · parcel <span className="font-mono">{r.shipmentNumber}</span> · {r.customerName} · asked{' '}
                        {when(r.createdAt)} · delivered {when(r.deliveredAt)}
                    </p>
                </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
                <div>
                    <p className="font-semibold text-brand-ink">{r.reasonLabel}</p>
                    {r.customerNote && <p className="mt-0.5 text-brand-muted">“{r.customerNote}”</p>}
                    {r.policyOverrideNote && <p className="mt-0.5 text-amber-700">Policy exception: {r.policyOverrideNote}</p>}
                    {r.rejectionReason && <p className="mt-0.5 text-red-700">Not accepted: {r.rejectionReason}</p>}
                    <ul className="mt-2 space-y-0.5">
                        {r.items.map((i) => (
                            <li key={i.id}>
                                {i.quantity} × {i.productTitle} <span className="font-mono text-brand-muted">({i.sku})</span>
                                {r.inspectedAt && (
                                    <span className="text-brand-muted">
                                        {' '}
                                        · restocked {i.restockedQty}, damaged {i.damagedQty}, rejected {i.rejectedQty}
                                        {i.refundCents > 0 ? ` · ${formatMoney(i.refundCents)}` : ''}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </div>
                <div className="text-brand-muted">
                    {addr && (
                        <p>
                            Pickup from: {addr.fullName}, {addr.addressLine1}
                            {addr.addressLine2 ? `, ${addr.addressLine2}` : ''}, {addr.city}, {addr.stateProvince} {addr.postalCode} · {addr.phone}
                        </p>
                    )}
                    {r.pickupAwbNumber && (
                        <p className="mt-1">
                            Pickup: {r.pickupCourierName}, AWB <span className="font-mono">{r.pickupAwbNumber}</span>
                            {r.pickupTrackingUrl && (
                                <>
                                    {' '}
                                    ·{' '}
                                    <a className="text-brand-primary hover:underline" href={r.pickupTrackingUrl} target="_blank" rel="noreferrer">
                                        track
                                    </a>
                                </>
                            )}
                        </p>
                    )}
                    {r.inspectionNote && <p className="mt-1">Inspection: {r.inspectionNote}</p>}
                    {r.replacement && (
                        <p className="mt-1">
                            Replacement parcel <span className="font-mono">{r.replacement.shipmentNumber}</span> · {r.replacement.shipmentStatus.replace(/_/g, ' ').toLowerCase()} (ship it from
                            Orders &amp; Delivery / WMS like any parcel)
                        </p>
                    )}
                </div>
            </div>

            {r.status === 'REQUESTED' && (
                <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => void run(() => approveReturn(r.id, undefined, token), `${r.returnNumber} approved. Book the pickup next.`)}>
                        Approve
                    </Button>
                    {!showReject ? (
                        <Button size="sm" variant="outline" onClick={() => setShowReject(true)}>
                            Reject
                        </Button>
                    ) : (
                        <>
                            <input className={`${input} min-w-[260px] flex-1`} placeholder="Reason, shown to the customer" value={rejecting} onChange={(e) => setRejecting(e.target.value)} />
                            <Button size="sm" variant="danger" disabled={rejecting.trim().length < 3} onClick={() => void run(() => rejectReturn(r.id, rejecting.trim(), token), `${r.returnNumber} rejected.`)}>
                                Reject return
                            </Button>
                        </>
                    )}
                </div>
            )}

            {r.status === 'APPROVED' && (
                <div className="flex flex-wrap items-end gap-2">
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Pickup courier</span>
                        <input className={input} list={`couriers-${r.id}`} value={pickup.courierName} onChange={(e) => setPickup({ ...pickup, courierName: e.target.value })} />
                        <datalist id={`couriers-${r.id}`}>
                            {couriers.map((c) => (
                                <option key={c} value={c} />
                            ))}
                        </datalist>
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Pickup AWB (from the courier)</span>
                        <input className={`${input} font-mono`} value={pickup.awbNumber} onChange={(e) => setPickup({ ...pickup, awbNumber: e.target.value })} />
                    </label>
                    <label className="flex min-w-[220px] flex-1 flex-col gap-1">
                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Tracking link (optional)</span>
                        <input className={input} placeholder="https://" value={pickup.trackingUrl} onChange={(e) => setPickup({ ...pickup, trackingUrl: e.target.value })} />
                    </label>
                    <Button
                        size="sm"
                        disabled={!pickup.courierName.trim() || !pickup.awbNumber.trim()}
                        onClick={() =>
                            void run(
                                () => scheduleReturnPickup(r.id, { courierName: pickup.courierName, awbNumber: pickup.awbNumber, trackingUrl: pickup.trackingUrl || undefined }, token),
                                `Pickup recorded for ${r.returnNumber}.`,
                            )
                        }
                    >
                        Save pickup
                    </Button>
                </div>
            )}

            {(r.status === 'APPROVED' || r.status === 'PICKUP_SCHEDULED') &&
                (!inspecting ? (
                    <Button size="sm" variant="outline" onClick={() => setInspecting(true)}>
                        Goods arrived: check them
                    </Button>
                ) : (
                    <div className="space-y-2 rounded-lg bg-brand-subtle/60 p-3">
                        <p className="font-semibold text-brand-ink">Count every unit (stock moves when you save)</p>
                        {r.items.map((i) => {
                            const c = counts[i.id];
                            const sum = c.restocked + c.damaged + c.rejected;
                            return (
                                <div key={i.id} className="flex flex-wrap items-center gap-2">
                                    <span className="min-w-[200px]">
                                        {i.productTitle} ({i.quantity})
                                    </span>
                                    {(['restocked', 'damaged', 'rejected'] as const).map((k) => (
                                        <label key={k} className="flex items-center gap-1">
                                            <span className="text-brand-muted">{k === 'restocked' ? 'Sellable' : k === 'damaged' ? 'Damaged' : 'Rejected'}</span>
                                            <input
                                                type="number"
                                                min={0}
                                                max={i.quantity}
                                                className={`${input} w-16`}
                                                value={c[k]}
                                                onChange={(e) => setCounts({ ...counts, [i.id]: { ...c, [k]: Math.max(0, Number(e.target.value) || 0) } })}
                                            />
                                        </label>
                                    ))}
                                    {sum !== i.quantity && <span className="text-red-700">adds up to {sum}, expected {i.quantity}</span>}
                                </div>
                            );
                        })}
                        <p className="text-brand-muted">
                            Sellable and damaged units are accepted ({r.resolution === 'REFUND' ? 'refunded with a credit note' : 'replaced free'}). Rejected units are not accepted and do
                            not enter stock; tell the customer why in the note.
                        </p>
                        <input className={`${input} w-full`} placeholder="Inspection note" value={inspectNote} onChange={(e) => setInspectNote(e.target.value)} />
                        <div className="flex gap-2">
                            <Button
                                size="sm"
                                disabled={r.items.some((i) => counts[i.id].restocked + counts[i.id].damaged + counts[i.id].rejected !== i.quantity)}
                                onClick={() =>
                                    void run(
                                        () =>
                                            inspectReturn(
                                                r.id,
                                                { items: r.items.map((i) => ({ returnItemId: i.id, ...counts[i.id] })), note: inspectNote || undefined },
                                                token,
                                            ),
                                        r.resolution === 'REFUND'
                                            ? `${r.returnNumber} checked. Its refund is on the Refunds tab.`
                                            : `${r.returnNumber} checked. The replacement parcel is created (if in stock).`,
                                    )
                                }
                            >
                                Save inspection
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => setInspecting(false)}>
                                Cancel
                            </Button>
                        </div>
                    </div>
                ))}

            {r.status === 'REPLACEMENT_UNAVAILABLE' && (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-brand-muted">The goods were accepted but no warehouse can ship the replacement.</span>
                    <Button size="sm" onClick={() => void run(() => retryReplacement(r.id, token), `Replacement parcel created for ${r.returnNumber}.`)}>
                        Try again
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => void run(() => refundInstead(r.id, token), `${r.returnNumber} will be refunded instead. See the Refunds tab.`)}>
                        Refund instead
                    </Button>
                </div>
            )}
        </Card>
    );
}

// ---------------------------------------------------------------- refunds

function RefundsTab() {
    const { token } = useAdminAuth();
    const list = useList<RefundView>((q) => fetchRefunds(q, token), OPEN_REFUNDS);
    const [open, setOpen] = useState<RefundView | null>(null);

    const openDetail = async (id: string) => {
        try {
            setOpen(await fetchRefund(id, token));
        } catch (err) {
            list.setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
        }
    };
    const run = async (fn: () => Promise<RefundView | unknown>, msg: string) => {
        list.setNotice(null);
        try {
            const r = (await fn()) as RefundView;
            const status = r && typeof r === 'object' && 'status' in r ? ` Status: ${REFUND_LABEL[r.status as RefundStatus] ?? r.status}.` : '';
            list.setNotice({ type: 'ok', msg: msg + status });
            await list.load();
            if (open) await openDetail(open.id);
        } catch (err) {
            list.setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
        }
    };

    return (
        <div className="space-y-4">
            <Notice notice={list.notice} />
            <Filters
                statuses={REFUND_LABEL}
                openValue={OPEN_REFUNDS}
                value={list.query}
                loading={list.loading}
                placeholder="Refund, order or customer"
                onApply={(v) => list.setQuery({ ...v, page: 1 })}
            />
            <Card className="p-5">
                {!list.data || list.data.items.length === 0 ? (
                    <p className="text-sm text-brand-muted">{list.loading ? 'Loading…' : 'No refunds match.'}</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="text-[11px] uppercase text-brand-muted">
                                <tr>
                                    <th className="py-2 pr-3">Refund</th>
                                    <th className="py-2 pr-3">Order</th>
                                    <th className="py-2 pr-3">Why</th>
                                    <th className="py-2 pr-3">How</th>
                                    <th className="py-2 pr-3 text-right">Amount</th>
                                    <th className="py-2 pr-3">Status</th>
                                    <th className="py-2 pr-3"></th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border">
                                {list.data.items.map((r) => (
                                    <tr key={r.id} className="align-top">
                                        <td className="py-2 pr-3 font-mono font-bold text-brand-ink">{r.refundNumber}</td>
                                        <td className="py-2 pr-3">
                                            <span className="font-mono">{r.orderNumber}</span>
                                            <div className="text-[11px] text-brand-muted">{r.customerName}</div>
                                        </td>
                                        <td className="py-2 pr-3">{r.reason === 'RETURN' ? 'Return' : r.reason === 'ORDER_CANCELLED' ? 'Order cancelled' : 'Paid after cancellation'}</td>
                                        <td className="py-2 pr-3">
                                            {r.method === 'RAZORPAY' ? 'Razorpay (original payment)' : r.method === 'BANK_TRANSFER' ? 'Bank transfer (COD)' : 'Sandbox test payment'}
                                        </td>
                                        <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatMoney(r.amountCents)}</td>
                                        <td className="py-2 pr-3">
                                            <Badge variant={r.status === 'PROCESSED' ? 'trust' : r.status === 'FAILED' || r.status === 'SENDING' ? 'danger' : 'warning'}>{REFUND_LABEL[r.status]}</Badge>
                                            {r.failureReason && <div className="mt-1 text-[11px] text-red-700">{r.failureReason}</div>}
                                        </td>
                                        <td className="py-2 pr-3 text-right">
                                            <Button size="sm" variant="outline" onClick={() => void openDetail(r.id)}>
                                                Open
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <Pager data={list.data} onPage={(page) => list.setQuery({ ...list.query, page })} />
                    </div>
                )}
            </Card>
            {open && <RefundDetail r={open} token={token} run={run} onClose={() => setOpen(null)} />}
            <p className="flex items-start gap-2 rounded-lg bg-brand-subtle px-3 py-2 text-xs text-brand-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                    Online payments are refunded through Razorpay to the original payment method (Razorpay live keys needed; not yet tested against
                    live Razorpay). Cash on Delivery refunds are paid by you from the bank to the customer&apos;s own account: the account holder
                    name must match their ClickCart account name. The bank account is not verified with the bank, so check it before paying.
                </span>
            </p>
        </div>
    );
}

function RefundDetail({
    r,
    token,
    run,
    onClose,
}: {
    r: RefundView;
    token: string | null;
    run: (fn: () => Promise<unknown>, msg: string) => Promise<void>;
    onClose: () => void;
}) {
    const [utr, setUtr] = useState('');
    const [rfnd, setRfnd] = useState('');
    const [note, setNote] = useState('');
    const live = r.status !== 'PROCESSED' && r.status !== 'CANCELLED';

    return (
        <Card className="space-y-3 p-5 text-xs">
            <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-brand-ink">
                    {r.refundNumber} · {formatMoney(r.amountCents)} · {REFUND_LABEL[r.status]}
                </h2>
                <Button size="sm" variant="outline" onClick={onClose}>
                    Close
                </Button>
            </div>
            <p className="text-brand-muted">
                Order <span className="font-mono">{r.orderNumber}</span> · account name <strong className="text-brand-ink">{r.accountName ?? '—'}</strong> · created {when(r.createdAt)}
                {r.sentAt ? ` · sent ${when(r.sentAt)}` : ''}
                {r.processedAt ? ` · refunded ${when(r.processedAt)}` : ''}
            </p>
            {r.gatewayRefundId && (
                <p>
                    Razorpay refund id <span className="font-mono">{r.gatewayRefundId}</span> (payment {r.gatewayPaymentId})
                </p>
            )}
            {r.bankReference && (
                <p>
                    Bank reference (UTR) <span className="font-mono">{r.bankReference}</span>
                </p>
            )}
            {r.note && <p className="text-brand-muted">Note: {r.note}</p>}

            {(r.status === 'READY' || r.status === 'FAILED') && r.method !== 'BANK_TRANSFER' && (
                <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => void run(() => sendRefund(r.id, token), `${r.refundNumber} sent.`)}>
                        {r.method === 'SANDBOX' ? 'Record test refund' : `Send ${formatMoney(r.amountCents)} via Razorpay`}
                    </Button>
                    {r.method === 'SANDBOX' && <span className="text-amber-700">Test (sandbox) payment: no money moves. Refused in production.</span>}
                </div>
            )}

            {r.status === 'SENDING' && (
                <div className="space-y-2 rounded-lg bg-amber-50 p-3 text-amber-900">
                    <p>
                        Razorpay did not answer when this refund was sent. Look for it in the Razorpay dashboard before doing anything else, so the
                        customer is not refunded twice.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                        <input className={`${input} font-mono`} placeholder="rfnd_…" value={rfnd} onChange={(e) => setRfnd(e.target.value)} />
                        <Button size="sm" disabled={!rfnd.trim()} onClick={() => void run(() => confirmRazorpayRefund(r.id, rfnd.trim(), token), `${r.refundNumber} linked to ${rfnd.trim()}.`)}>
                            It is in Razorpay: link it
                        </Button>
                        <input className={`${input} min-w-[200px] flex-1`} placeholder="Note: not in Razorpay" value={note} onChange={(e) => setNote(e.target.value)} />
                        <Button size="sm" variant="outline" disabled={note.trim().length < 3} onClick={() => void run(() => markRefundFailed(r.id, note.trim(), token), `${r.refundNumber} marked failed; it can be sent again.`)}>
                            Not in Razorpay: mark failed
                        </Button>
                    </div>
                </div>
            )}

            {r.method === 'BANK_TRANSFER' && live && (
                <div className="space-y-2 rounded-lg bg-brand-subtle/60 p-3">
                    {r.status === 'AWAITING_BANK_DETAILS' || !r.bank ? (
                        <p>The customer has not added a bank account yet. They are asked for it on their order page.</p>
                    ) : (
                        <>
                            <p className="font-semibold text-brand-ink">Pay {formatMoney(r.amountCents)} by bank transfer (NEFT/IMPS) to:</p>
                            <p>
                                {r.bank.holderName} · A/c <span className="font-mono">{r.bank.accountNumber}</span> · IFSC <span className="font-mono">{r.bank.ifsc}</span>
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                                <input className={`${input} font-mono`} placeholder="UTR / bank reference" value={utr} onChange={(e) => setUtr(e.target.value)} />
                                <Button size="sm" disabled={utr.trim().length < 6} onClick={() => void run(() => recordRefundBankTransfer(r.id, utr.trim(), token), `${r.refundNumber} recorded as paid.`)}>
                                    I have paid it: record UTR
                                </Button>
                            </div>
                        </>
                    )}
                </div>
            )}

            {live && r.status !== 'SENDING' && r.status !== 'PROCESSING' && (
                <div className="flex flex-wrap items-center gap-2 border-t border-brand-border pt-3">
                    <input className={`${input} min-w-[260px] flex-1`} placeholder="Why this refund is not needed" value={note} onChange={(e) => setNote(e.target.value)} />
                    <Button size="sm" variant="danger" disabled={note.trim().length < 3} onClick={() => void run(() => cancelRefund(r.id, note.trim(), token), `${r.refundNumber} cancelled.`)}>
                        Cancel refund
                    </Button>
                </div>
            )}
        </Card>
    );
}
