'use client';

import { Notice } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchPaymentEvents, fetchPaymentReconciliation, PaymentEventView, ReconciliationReport } from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Info, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

const KIND_LABEL: Record<string, string> = {
    PAID_AFTER_CANCELLATION: 'Refund due',
    AMOUNT_MISMATCH: 'Wrong amount',
    STUCK_PAYMENT_PENDING: 'Not expired',
    FULFILLED_WITHOUT_PAYMENT: 'Moving without payment',
    PAID_BUT_PAYMENT_PENDING: 'Paid, not confirmed',
    UNMATCHED_WEBHOOK: 'Unknown order',
    CAPTURED_NOT_RECORDED: 'Captured, not recorded',
    PAID_NOT_CAPTURED: 'Not captured',
    CAPTURED_AMOUNT_DIFFERS: 'Captured amount differs',
    GATEWAY_LOOKUP_FAILED: 'Razorpay lookup failed',
};

const OUTCOME_VARIANT: Record<string, 'trust' | 'neutral' | 'warning' | 'danger'> = {
    APPLIED: 'trust',
    DUPLICATE: 'neutral',
    IGNORED: 'neutral',
    NO_ORDER: 'warning',
    AMOUNT_MISMATCH: 'danger',
    LATE_PAYMENT: 'danger',
};

const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

/** FR-PAY-007: payment reconciliation. Reports only: every fix is made by a person, in Razorpay or on the order. */
export default function PaymentsPage() {
    const { token } = useAdminAuth();
    const [days, setDays] = useState(7);
    const [report, setReport] = useState<ReconciliationReport | null>(null);
    const [events, setEvents] = useState<PaymentEventView[]>([]);
    const [loading, setLoading] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

    const load = useCallback(async () => {
        setLoading(true);
        setNotice(null);
        try {
            const [r, e] = await Promise.all([fetchPaymentReconciliation(days, token), fetchPaymentEvents(50, token)]);
            setReport(r);
            setEvents(e);
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : String(err) });
        } finally {
            setLoading(false);
        }
    }, [days, token]);

    useEffect(() => {
        void load();
    }, [load]);

    const actions = report?.issues.filter((i) => i.severity === 'action') ?? [];
    const checks = report?.issues.filter((i) => i.severity === 'check') ?? [];

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">Payments &amp; Reconciliation</h1>
                    <p className="mt-1 text-sm text-brand-muted">
                        Compares orders with the payment confirmations received (checkout and Razorpay webhook) and, with live keys, with
                        Razorpay itself. It only reports: nothing here changes an order.
                    </p>
                </div>
                <div className="flex items-center gap-2 text-sm">
                    <label htmlFor="rec-days" className="text-brand-muted">
                        Orders from the last
                    </label>
                    <select id="rec-days" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 rounded-lg border border-brand-border bg-white px-2">
                        {[1, 7, 30, 90].map((d) => (
                            <option key={d} value={d}>
                                {d} day{d > 1 ? 's' : ''}
                            </option>
                        ))}
                    </select>
                    <Button size="sm" variant="outline" onClick={() => void load()} disabled={loading}>
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        {loading ? 'Checking…' : 'Run again'}
                    </Button>
                </div>
            </div>

            <Notice notice={notice} />

            {report && (
                <>
                    <Card className="p-5">
                        <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-brand-muted">Orders checked</p>
                                <p className="text-xl font-bold tabular-nums text-brand-ink">{report.ordersInWindow}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-brand-muted">Paid</p>
                                <p className="text-xl font-bold tabular-nums text-brand-ink">{report.paidOrders}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-brand-muted">Need action</p>
                                <p className={`text-xl font-bold tabular-nums ${actions.length ? 'text-red-700' : 'text-emerald-700'}`}>{actions.length}</p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase text-brand-muted">To check</p>
                                <p className="text-xl font-bold tabular-nums text-brand-ink">{checks.length}</p>
                            </div>
                        </div>
                        <p className="mt-4 flex items-start gap-2 rounded-lg bg-brand-subtle px-3 py-2 text-xs text-brand-muted">
                            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                                Razorpay ({report.gateway.mode}): {report.gateway.checked ? `${report.gateway.ordersLookedUp} order(s) looked up. ` : ''}
                                {report.gateway.note} Checked {when(report.generatedAt)}.
                            </span>
                        </p>
                    </Card>

                    <Card className="p-5">
                        <h2 className="text-base font-bold text-brand-ink">Findings</h2>
                        {report.issues.length === 0 ? (
                            <p className="mt-2 text-sm text-emerald-700">Nothing to reconcile in this period.</p>
                        ) : (
                            <ul className="mt-3 divide-y divide-brand-border text-sm">
                                {[...actions, ...checks].map((i, idx) => (
                                    <li key={`${i.kind}-${i.orderId ?? idx}`} className="flex flex-wrap items-start gap-3 py-2.5">
                                        <Badge variant={i.severity === 'action' ? 'danger' : 'warning'}>{KIND_LABEL[i.kind] ?? i.kind}</Badge>
                                        <span className="font-mono text-xs font-bold text-brand-ink">{i.orderNumber ?? '—'}</span>
                                        <span className="flex-1 text-brand-muted">{i.message}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Card>
                </>
            )}

            <Card className="p-5">
                <h2 className="text-base font-bold text-brand-ink">Latest payment signals</h2>
                <p className="mt-1 text-xs text-brand-muted">
                    Webhooks from Razorpay and confirmations from checkout. A repeated webhook is applied once. Customer contact and card
                    details are not stored.
                </p>
                {events.length === 0 ? (
                    <p className="mt-3 text-sm text-brand-muted">None yet.</p>
                ) : (
                    <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="text-[11px] uppercase text-brand-muted">
                                <tr>
                                    <th className="py-2 pr-3">Received</th>
                                    <th className="py-2 pr-3">From</th>
                                    <th className="py-2 pr-3">Event</th>
                                    <th className="py-2 pr-3">Razorpay order / payment</th>
                                    <th className="py-2 pr-3 text-right">Amount</th>
                                    <th className="py-2 pr-3">Result</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-brand-border">
                                {events.map((e) => (
                                    <tr key={e.id}>
                                        <td className="py-2 pr-3 whitespace-nowrap">{when(e.receivedAt)}</td>
                                        <td className="py-2 pr-3">{e.source === 'WEBHOOK' ? 'Webhook' : 'Checkout'}</td>
                                        <td className="py-2 pr-3 font-mono">{e.eventType}</td>
                                        <td className="py-2 pr-3 font-mono">
                                            {e.gatewayOrderId ?? '—'}
                                            {e.gatewayPaymentId ? ` / ${e.gatewayPaymentId}` : ''}
                                        </td>
                                        <td className="py-2 pr-3 text-right tabular-nums">{e.amountCents != null ? formatMoney(e.amountCents) : '—'}</td>
                                        <td className="py-2 pr-3">
                                            <Badge variant={OUTCOME_VARIANT[e.outcome] ?? 'neutral'}>{e.outcome.replace(/_/g, ' ').toLowerCase()}</Badge>
                                            {e.message && <span className="ml-2 text-brand-muted">{e.message}</span>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </div>
    );
}
