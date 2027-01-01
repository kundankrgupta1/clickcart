'use client';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/primitives';
import {
    createAdminReturn,
    fetchOrderCreditNotes,
    fetchOrderRefunds,
    fetchOrderReturns,
    openAdminPdf,
    recordCodRemittance,
    refundCancelledOrder,
    ReturnReason,
    ReturnResolution,
    ReturnView,
    RefundView,
    CreditNoteSummary,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Order } from '@/lib/types';
import { RotateCcw } from 'lucide-react';
import { useCallback, useState } from 'react';

export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
    DAMAGED: 'Arrived damaged',
    DEFECTIVE: 'Defective / not working',
    WRONG_ITEM: 'Wrong item sent',
    NOT_AS_DESCRIBED: 'Not as described',
    SIZE_FIT: 'Size or fit',
    CHANGED_MIND: 'Changed mind',
    OTHER: 'Other',
};

const input = 'h-9 rounded-lg border border-brand-border bg-white px-2 text-xs';

/**
 * FR-RET-001 / FR-PAY-008 on one order: COD cash, refunds, returns and credit notes. Loaded on
 * demand so the order list stays one request.
 */
export function OrderReturnsPanel({ order, token, onChanged }: { order: Order; token: string | null; onChanged: (msg: string) => void }) {
    const [open, setOpen] = useState(false);
    const [data, setData] = useState<{ returns: ReturnView[]; refunds: RefundView[]; notes: CreditNoteSummary[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [cod, setCod] = useState({ amount: (order.totalCents / 100).toFixed(2), reference: '' });
    const [form, setForm] = useState<{ shipmentId: string; resolution: ReturnResolution; reason: ReturnReason; note: string; overrideNote: string; qty: Record<string, number> } | null>(null);

    const isCod = order.paymentProvider === 'COD';
    const codDue = isCod && order.paymentStatus !== 'PAID' && order.paymentStatus !== 'REFUNDED';
    const delivered = (order.shipments ?? []).filter((s) => s.shipmentStatus === 'DELIVERED');

    const load = useCallback(async () => {
        setError(null);
        try {
            const [returns, refunds, notes] = await Promise.all([fetchOrderReturns(order.id, token), fetchOrderRefunds(order.id, token), fetchOrderCreditNotes(order.id, token)]);
            setData({ returns, refunds, notes });
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        }
    }, [order.id, token]);

    const act = async (fn: () => Promise<unknown>, msg: string) => {
        setBusy(true);
        setError(null);
        try {
            await fn();
            await load();
            onChanged(msg);
            return true;
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
            return false;
        } finally {
            setBusy(false);
        }
    };

    const startReturn = (shipmentId: string) =>
        setForm({ shipmentId, resolution: 'REFUND', reason: 'DAMAGED', note: '', overrideNote: '', qty: {} });

    const submitReturn = async () => {
        if (!form) return;
        const items = Object.entries(form.qty)
            .filter(([, q]) => q > 0)
            .map(([orderItemId, quantity]) => ({ orderItemId, quantity }));
        const ok = await act(
            () =>
                createAdminReturn(
                    order.id,
                    { shipmentId: form.shipmentId, resolution: form.resolution, reason: form.reason, note: form.note || undefined, overrideNote: form.overrideNote || undefined, items },
                    token,
                ),
            `Return raised for ${order.orderNumber}. Arrange the pickup on the Returns & Refunds page.`,
        );
        if (ok) setForm(null);
    };

    return (
        <div className="mt-4 rounded-lg border border-brand-border p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
                <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                        setOpen(!open);
                        if (!open && !data) void load();
                    }}
                    aria-expanded={open}
                >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Returns, refunds{isCod ? ' & COD cash' : ''}
                </Button>
                {isCod && <Badge variant={codDue ? 'warning' : 'trust'}>{codDue ? 'Cash on Delivery: cash not yet received' : `COD cash received${order.codRemittanceRef ? ` (ref ${order.codRemittanceRef})` : ''}`}</Badge>}
                {(order.refundedCents ?? 0) > 0 && <Badge variant="neutral">Refunded {formatMoney(order.refundedCents ?? 0)}</Badge>}
            </div>

            {open && (
                <div className="mt-3 space-y-4">
                    {error && <p className="text-red-700">{error}</p>}

                    {codDue && (
                        <div className="space-y-2">
                            <p className="font-semibold text-brand-ink">Record the COD cash paid over by the courier</p>
                            {order.status !== 'DELIVERED' ? (
                                <p className="text-brand-muted">Cash is collected on delivery. Record it once the order is delivered and the courier has remitted it.</p>
                            ) : (
                                <div className="flex flex-wrap items-end gap-2">
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Amount (₹)</span>
                                        <input className={`${input} w-28 tabular-nums`} inputMode="decimal" value={cod.amount} onChange={(e) => setCod({ ...cod, amount: e.target.value })} />
                                    </label>
                                    <label className="flex flex-col gap-1">
                                        <span className="text-[11px] font-semibold uppercase text-brand-muted">Remittance reference</span>
                                        <input className={`${input} w-48 font-mono`} value={cod.reference} onChange={(e) => setCod({ ...cod, reference: e.target.value })} />
                                    </label>
                                    <Button
                                        size="sm"
                                        disabled={busy || !cod.reference.trim()}
                                        onClick={() =>
                                            void act(
                                                () => recordCodRemittance(order.id, { amountCents: Math.round(Number(cod.amount) * 100), reference: cod.reference.trim() }, token),
                                                `COD cash recorded for ${order.orderNumber}.`,
                                            )
                                        }
                                    >
                                        Record cash received
                                    </Button>
                                </div>
                            )}
                        </div>
                    )}

                    {order.status === 'CANCELLED' && order.paymentStatus === 'PAID' && data && !data.refunds.some((r) => r.reason !== 'RETURN' && r.status !== 'CANCELLED') && (
                        <div className="flex flex-wrap items-center gap-2">
                            <p className="text-brand-ink">This cancelled order was paid and has no refund yet.</p>
                            <Button size="sm" disabled={busy} onClick={() => void act(() => refundCancelledOrder(order.id, token), `Refund created for ${order.orderNumber}. Send it on the Returns & Refunds page.`)}>
                                Create refund
                            </Button>
                        </div>
                    )}

                    {data && (
                        <>
                            <div>
                                <p className="font-semibold text-brand-ink">Returns</p>
                                {data.returns.length === 0 ? (
                                    <p className="text-brand-muted">None.</p>
                                ) : (
                                    <ul className="mt-1 space-y-1">
                                        {data.returns.map((r) => (
                                            <li key={r.id}>
                                                <span className="font-mono font-semibold">{r.returnNumber}</span> · {r.resolution === 'REFUND' ? 'refund' : 'replacement'} · {r.reasonLabel} ·{' '}
                                                <Badge variant="neutral">{r.status.replace(/_/g, ' ').toLowerCase()}</Badge>{' '}
                                                {r.items.map((i) => `${i.sku} × ${i.quantity}`).join(', ')}
                                                {r.replacement && ` · replacement parcel ${r.replacement.shipmentNumber}`}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div>
                                <p className="font-semibold text-brand-ink">Refunds</p>
                                {data.refunds.length === 0 ? (
                                    <p className="text-brand-muted">None.</p>
                                ) : (
                                    <ul className="mt-1 space-y-1">
                                        {data.refunds.map((r) => (
                                            <li key={r.id}>
                                                <span className="font-mono font-semibold">{r.refundNumber}</span> · {formatMoney(r.amountCents)} · {r.method.replace('_', ' ').toLowerCase()} ·{' '}
                                                <Badge variant={r.status === 'PROCESSED' ? 'trust' : r.status === 'FAILED' ? 'danger' : 'warning'}>{r.status.replace(/_/g, ' ').toLowerCase()}</Badge>
                                                {r.bankReference && ` · UTR ${r.bankReference}`}
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            {data.notes.length > 0 && (
                                <div>
                                    <p className="font-semibold text-brand-ink">Credit notes</p>
                                    <ul className="mt-1 space-y-1">
                                        {data.notes.map((n) => (
                                            <li key={n.id}>
                                                <button
                                                    type="button"
                                                    className="font-mono font-semibold text-brand-primary hover:underline"
                                                    onClick={() => void openAdminPdf(`/api/v1/admin/credit-notes/${n.id}/pdf`, token).catch((e) => setError(e instanceof Error ? e.message : String(e)))}
                                                >
                                                    {n.creditNoteNumber}
                                                </button>{' '}
                                                against {n.invoiceNumber} · {formatMoney(n.totalCents)}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </>
                    )}

                    {delivered.length > 0 && !form && (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="text-brand-muted">Raise a return for the customer:</span>
                            {delivered.map((s) => (
                                <Button key={s.id} size="sm" variant="outline" onClick={() => startReturn(s.id)}>
                                    {s.shipmentNumber}
                                </Button>
                            ))}
                        </div>
                    )}

                    {form && (
                        <div className="space-y-2 rounded-lg bg-brand-subtle/60 p-3">
                            <p className="font-semibold text-brand-ink">
                                New return on {order.shipments?.find((s) => s.id === form.shipmentId)?.shipmentNumber} (approved at once)
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <select className={input} value={form.resolution} onChange={(e) => setForm({ ...form, resolution: e.target.value as ReturnResolution })}>
                                    <option value="REFUND">Refund</option>
                                    <option value="REPLACE">Replacement</option>
                                </select>
                                <select className={input} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value as ReturnReason })}>
                                    {(Object.keys(RETURN_REASON_LABEL) as ReturnReason[]).map((k) => (
                                        <option key={k} value={k}>
                                            {RETURN_REASON_LABEL[k]}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <ul className="space-y-1">
                                {order.items
                                    .filter((i) => i.shipmentId === form.shipmentId)
                                    .map((i) => (
                                        <li key={i.id} className="flex items-center gap-2">
                                            <input
                                                type="number"
                                                min={0}
                                                max={i.quantity}
                                                className={`${input} w-16`}
                                                value={form.qty[i.id] ?? 0}
                                                onChange={(e) => setForm({ ...form, qty: { ...form.qty, [i.id]: Math.max(0, Math.min(i.quantity, Number(e.target.value) || 0)) } })}
                                                aria-label={`Units of ${i.sku} to return`}
                                            />
                                            <span>
                                                of {i.quantity} · {i.productTitle} ({i.sku}){i.replacementOfItemId ? ' · free replacement' : ''}
                                            </span>
                                        </li>
                                    ))}
                            </ul>
                            <input className={`${input} w-full`} placeholder="Note (optional)" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                            <input
                                className={`${input} w-full`}
                                placeholder="Reason for an exception (needed if outside the product's return policy or window)"
                                value={form.overrideNote}
                                onChange={(e) => setForm({ ...form, overrideNote: e.target.value })}
                            />
                            <div className="flex gap-2">
                                <Button size="sm" disabled={busy || !Object.values(form.qty).some((q) => q > 0)} onClick={() => void submitReturn()}>
                                    Raise return
                                </Button>
                                <Button size="sm" variant="outline" onClick={() => setForm(null)}>
                                    Cancel
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
