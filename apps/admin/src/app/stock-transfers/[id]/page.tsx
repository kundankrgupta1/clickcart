'use client';

import { Notice, TAX_LABEL, TransferStatusBadge, fmtDateTime } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { formatMoney } from '@/lib/currency';
import {
    dispatchStockTransfer,
    fetchStockTransfer,
    newIdempotencyKey,
    receiveStockTransfer,
    StockTransferDetail,
    stockTransferAction,
    TransferDocumentType,
} from '@/lib/api-client';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { use, useEffect, useState } from 'react';

type Panel = null | 'dispatch' | 'receive' | 'close';

export default function StockTransferDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const { token } = useAdminAuth();
    const [t, setT] = useState<StockTransferDetail | null>(null);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [panel, setPanel] = useState<Panel>(null);
    // One key per opened action, so a retried click is applied once.
    const [key, setKey] = useState(newIdempotencyKey());
    const [note, setNote] = useState('');

    // dispatch form
    const [docType, setDocType] = useState<TransferDocumentType>('DELIVERY_CHALLAN');
    const [docNumber, setDocNumber] = useState('');
    const [eway, setEway] = useState('');
    const [carrier, setCarrier] = useState('');
    const [carrierRef, setCarrierRef] = useState('');
    const [ack, setAck] = useState(false);
    const [sendQty, setSendQty] = useState<Record<string, string>>({});
    // receive form
    const [recv, setRecv] = useState<Record<string, { good: string; damaged: string }>>({});

    const load = async () => {
        try {
            const d = await fetchStockTransfer(id, token);
            setT(d);
            setSendQty(Object.fromEntries(d.items.map((i) => [i.variantId, String(i.requestedQty)])));
            setRecv(Object.fromEntries(d.items.map((i) => [i.variantId, { good: String(i.outstandingQty), damaged: '0' }])));
            if (d.currentTaxTreatment === 'DISTINCT_REGISTRATIONS') setDocType('TAX_INVOICE');
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : 'Unable to load the transfer' });
        }
    };
    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, token]);

    const open = (p: Panel) => {
        setPanel(p);
        setKey(newIdempotencyKey());
        setNote('');
        setNotice(null);
    };

    const run = async (fn: () => Promise<StockTransferDetail>, ok: string) => {
        setBusy(true);
        setNotice(null);
        try {
            const d = await fn();
            setT(d);
            setPanel(null);
            setNotice({ type: 'ok', msg: ok });
            await load();
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : 'Action failed' });
        } finally {
            setBusy(false);
        }
    };

    const simple = (action: 'approve' | 'reject' | 'cancel', ok: string) => {
        if (action !== 'approve' && !window.confirm(`${action === 'reject' ? 'Reject' : 'Cancel'} this transfer?`)) return;
        run(() => stockTransferAction(id, action, {}, newIdempotencyKey(), token), ok);
    };

    if (!t) {
        return (
            <div className="space-y-4">
                <Notice notice={notice} />
                <p className="text-sm text-brand-muted">Loading transfer...</p>
            </div>
        );
    }

    const declared = t.items.every((i) => i.unitValueCents != null)
        ? t.items.reduce((s, i) => s + (i.unitValueCents ?? 0) * Number(sendQty[i.variantId] || 0), 0)
        : null;
    const input = 'mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm';

    return (
        <div className="space-y-6">
            <Link href="/stock-transfers" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-primary hover:underline">
                <ArrowLeft className="h-4 w-4" /> All transfers
            </Link>

            <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                    <h1 className="font-mono text-2xl font-extrabold text-brand-ink">{t.transferNumber}</h1>
                    <p className="mt-1 inline-flex items-center gap-1 text-sm text-brand-muted">
                        {t.sourceWarehouse?.code} {t.sourceWarehouse?.name} <ArrowRight className="h-3.5 w-3.5" aria-label="to" />
                        {t.destinationWarehouse?.code} {t.destinationWarehouse?.name}
                    </p>
                    {t.reason && <p className="mt-1 text-sm text-brand-ink">{t.reason}</p>}
                </div>
                <div className="flex flex-col items-end gap-2">
                    <TransferStatusBadge status={t.status} />
                    {t.hasDiscrepancy && <span className="text-xs font-semibold text-amber-700">Has a discrepancy (damaged or short units)</span>}
                </div>
            </div>

            <Notice notice={notice} />

            <div className="flex flex-wrap gap-2">
                {t.status === 'REQUESTED' && (
                    <>
                        <Button onClick={() => simple('approve', 'Approved: the units are held at the source.')} disabled={busy}>Approve and hold stock</Button>
                        <Button variant="outline" onClick={() => simple('reject', 'Transfer rejected.')} disabled={busy}>Reject</Button>
                    </>
                )}
                {t.status === 'APPROVED' && <Button onClick={() => open('dispatch')} disabled={busy}>Record dispatch</Button>}
                {(t.status === 'REQUESTED' || t.status === 'APPROVED') && (
                    <Button variant="ghost" onClick={() => simple('cancel', 'Transfer cancelled; any held stock was released.')} disabled={busy}>Cancel transfer</Button>
                )}
                {(t.status === 'IN_TRANSIT' || t.status === 'PARTIALLY_RECEIVED') && (
                    <>
                        <Button onClick={() => open('receive')} disabled={busy}>Record receipt</Button>
                        <Button variant="outline" onClick={() => open('close')} disabled={busy}>Close with shortage</Button>
                    </>
                )}
            </div>

            {panel === 'dispatch' && (
                <Card className="space-y-4 p-6">
                    <h2 className="text-base font-bold text-brand-ink">Record dispatch</h2>
                    <div className={`rounded-lg border px-3 py-2 text-sm ${t.currentTaxTreatment === 'SAME_REGISTRATION' ? 'border-brand-border bg-brand-subtle' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
                        <p className="font-semibold">GST: {TAX_LABEL[t.currentTaxTreatment]}</p>
                        <p className="mt-1 text-xs">
                            Issue the document outside this system and enter its number here. This system does not create invoices, challans or e-way bills,
                            and does not decide whether tax is due. Check the treatment, valuation and e-way bill need with your tax professional.
                        </p>
                    </div>
                    <table className="w-full text-sm">
                        <thead><tr className="text-left text-xs text-brand-muted"><th>SKU</th><th>Approved</th><th>Units sent</th></tr></thead>
                        <tbody>
                            {t.items.map((i) => (
                                <tr key={i.variantId} className="border-t border-brand-border">
                                    <td className="py-2"><span className="font-mono text-xs">{i.sku}</span> · {i.title}</td>
                                    <td className="tabular-nums">{i.requestedQty}</td>
                                    <td>
                                        <input type="number" min={0} max={i.requestedQty} value={sendQty[i.variantId] ?? ''} aria-label={`Units sent of ${i.sku}`}
                                            onChange={(e) => setSendQty({ ...sendQty, [i.variantId]: e.target.value })} className="h-9 w-24 rounded-lg border border-brand-border px-2" />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="text-xs text-brand-muted">Units approved but not sent are released back to sale at the source.</p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div>
                            <label htmlFor="d-type" className="block text-xs font-semibold text-brand-muted">Document issued *</label>
                            <select id="d-type" value={docType} onChange={(e) => setDocType(e.target.value as TransferDocumentType)} className={`${input} bg-white`}>
                                <option value="DELIVERY_CHALLAN">Delivery challan</option>
                                <option value="TAX_INVOICE">Tax invoice</option>
                            </select>
                        </div>
                        <div>
                            <label htmlFor="d-num" className="block text-xs font-semibold text-brand-muted">Document number *</label>
                            <input id="d-num" value={docNumber} onChange={(e) => setDocNumber(e.target.value)} maxLength={40} className={input} />
                        </div>
                        <div>
                            <label htmlFor="d-eway" className="block text-xs font-semibold text-brand-muted">E-way bill number (if generated)</label>
                            <input id="d-eway" value={eway} onChange={(e) => setEway(e.target.value)} inputMode="numeric" maxLength={14} placeholder="12 digits" className={input} />
                        </div>
                        <div>
                            <label htmlFor="d-carrier" className="block text-xs font-semibold text-brand-muted">Carrier</label>
                            <input id="d-carrier" value={carrier} onChange={(e) => setCarrier(e.target.value)} maxLength={120} className={input} />
                        </div>
                        <div>
                            <label htmlFor="d-ref" className="block text-xs font-semibold text-brand-muted">LR / docket / vehicle no.</label>
                            <input id="d-ref" value={carrierRef} onChange={(e) => setCarrierRef(e.target.value)} maxLength={60} className={input} />
                        </div>
                        <div className="self-end rounded-lg bg-brand-subtle px-3 py-2 text-sm">
                            Declared value: <span className="font-bold">{declared == null ? 'not entered for every SKU' : formatMoney(declared)}</span>
                        </div>
                    </div>
                    {t.currentTaxTreatment === 'NOT_DETERMINED' && (
                        <label className="flex items-start gap-2 text-sm">
                            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 h-4 w-4 accent-brand-primary" />
                            I confirm that the documents needed for this movement have been checked. My name is recorded on the transfer.
                        </label>
                    )}
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setPanel(null)}>Cancel</Button>
                        <Button
                            disabled={busy}
                            onClick={() =>
                                run(
                                    () =>
                                        dispatchStockTransfer(
                                            id,
                                            {
                                                items: t.items.map((i) => ({ variantId: i.variantId, quantity: Number(sendQty[i.variantId] || 0) })),
                                                documentType: docType,
                                                documentNumber: docNumber.trim(),
                                                ewayBillNumber: eway.trim() || undefined,
                                                carrierName: carrier.trim() || undefined,
                                                carrierReference: carrierRef.trim() || undefined,
                                                acknowledgeTaxNotDetermined: ack || undefined,
                                            },
                                            key,
                                            token,
                                        ),
                                    'Dispatched: the units are in transit to the destination.',
                                )
                            }
                        >
                            {busy ? 'Saving...' : 'Confirm dispatch'}
                        </Button>
                    </div>
                </Card>
            )}

            {panel === 'receive' && (
                <Card className="space-y-4 p-6">
                    <h2 className="text-base font-bold text-brand-ink">Record receipt at {t.destinationWarehouse?.code}</h2>
                    <table className="w-full text-sm">
                        <thead><tr className="text-left text-xs text-brand-muted"><th>SKU</th><th>Still in transit</th><th>Received in good condition</th><th>Received damaged</th></tr></thead>
                        <tbody>
                            {t.items.filter((i) => i.outstandingQty > 0).map((i) => (
                                <tr key={i.variantId} className="border-t border-brand-border">
                                    <td className="py-2"><span className="font-mono text-xs">{i.sku}</span> · {i.title}</td>
                                    <td className="tabular-nums">{i.outstandingQty}</td>
                                    {(['good', 'damaged'] as const).map((k) => (
                                        <td key={k}>
                                            <input type="number" min={0} max={i.outstandingQty} value={recv[i.variantId]?.[k] ?? '0'} aria-label={`${k === 'good' ? 'Good' : 'Damaged'} units of ${i.sku}`}
                                                onChange={(e) => setRecv({ ...recv, [i.variantId]: { ...recv[i.variantId], [k]: e.target.value } })}
                                                className="h-9 w-24 rounded-lg border border-brand-border px-2" />
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                    <p className="text-xs text-brand-muted">Good units go on sale at the destination; damaged units are kept as damaged stock. You can record more later if the rest arrives separately.</p>
                    <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Note" placeholder="Note (optional)" className={input} />
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setPanel(null)}>Cancel</Button>
                        <Button
                            disabled={busy}
                            onClick={() =>
                                run(
                                    () =>
                                        receiveStockTransfer(
                                            id,
                                            {
                                                items: t.items
                                                    .filter((i) => i.outstandingQty > 0)
                                                    .map((i) => ({ variantId: i.variantId, receivedQty: Number(recv[i.variantId]?.good || 0), damagedQty: Number(recv[i.variantId]?.damaged || 0) })),
                                                note: note.trim() || undefined,
                                            },
                                            key,
                                            token,
                                        ),
                                    'Receipt recorded.',
                                )
                            }
                        >
                            {busy ? 'Saving...' : 'Confirm receipt'}
                        </Button>
                    </div>
                </Card>
            )}

            {panel === 'close' && (
                <Card className="space-y-3 p-6">
                    <h2 className="text-base font-bold text-brand-ink">Close with shortage</h2>
                    <p className="text-sm text-brand-muted">
                        {t.items.reduce((s, i) => s + i.outstandingQty, 0)} units still in transit will be recorded as short (never arrived) and removed from
                        the destination&apos;s inbound stock. This cannot be undone.
                    </p>
                    <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} aria-label="Reason for the shortage" placeholder="Reason (required), e.g. lost in transit, claim raised with carrier" className={input} />
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setPanel(null)}>Cancel</Button>
                        <Button variant="danger" disabled={busy || !note.trim()} onClick={() => run(() => stockTransferAction(id, 'close', { note: note.trim() }, key, token), 'Transfer closed.')}>
                            {busy ? 'Saving...' : 'Close transfer'}
                        </Button>
                    </div>
                </Card>
            )}

            <Card className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead className="bg-brand-subtle text-left text-xs text-brand-muted">
                        <tr>
                            <th className="px-4 py-2">SKU</th>
                            <th className="px-4 py-2">Requested</th>
                            <th className="px-4 py-2">Sent</th>
                            <th className="px-4 py-2">Received</th>
                            <th className="px-4 py-2">Damaged</th>
                            <th className="px-4 py-2">Short</th>
                            <th className="px-4 py-2">In transit</th>
                            <th className="px-4 py-2">Value / unit</th>
                        </tr>
                    </thead>
                    <tbody>
                        {t.items.map((i) => (
                            <tr key={i.id} className="border-t border-brand-border tabular-nums">
                                <td className="px-4 py-2"><span className="font-mono text-xs">{i.sku}</span><br /><span className="text-xs text-brand-muted">{i.title}</span></td>
                                <td className="px-4 py-2">{i.requestedQty}</td>
                                <td className="px-4 py-2">{i.dispatchedQty}</td>
                                <td className="px-4 py-2">{i.receivedQty}</td>
                                <td className="px-4 py-2">{i.damagedQty}</td>
                                <td className="px-4 py-2">{i.shortQty}</td>
                                <td className="px-4 py-2">{i.outstandingQty}</td>
                                <td className="px-4 py-2">{i.unitValueCents == null ? '–' : formatMoney(i.unitValueCents)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </Card>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Card className="p-5 text-sm">
                    <h2 className="mb-2 font-bold text-brand-ink">Documents</h2>
                    <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1">
                        <dt className="text-brand-muted">GST treatment</dt><dd>{t.taxTreatment ? TAX_LABEL[t.taxTreatment] : `Not dispatched yet (now: ${TAX_LABEL[t.currentTaxTreatment]})`}</dd>
                        <dt className="text-brand-muted">Source GSTIN</dt><dd className="font-mono">{t.sourceGstin ?? '–'}</dd>
                        <dt className="text-brand-muted">Destination GSTIN</dt><dd className="font-mono">{t.destinationGstin ?? '–'}</dd>
                        <dt className="text-brand-muted">Document</dt><dd>{t.documentType ? `${t.documentType === 'TAX_INVOICE' ? 'Tax invoice' : 'Delivery challan'} ${t.documentNumber}` : '–'}</dd>
                        <dt className="text-brand-muted">E-way bill</dt><dd className="font-mono">{t.ewayBillNumber ?? '–'}</dd>
                        <dt className="text-brand-muted">Carrier</dt><dd>{[t.carrierName, t.carrierReference].filter(Boolean).join(' · ') || '–'}</dd>
                        <dt className="text-brand-muted">Declared value</dt><dd>{t.declaredValueCents == null ? '–' : formatMoney(t.declaredValueCents)}</dd>
                        {t.taxAcknowledgedBy && (<><dt className="text-brand-muted">Tax not determined, accepted by</dt><dd>{t.taxAcknowledgedBy}</dd></>)}
                    </dl>
                </Card>
                <Card className="p-5 text-sm">
                    <h2 className="mb-2 font-bold text-brand-ink">History</h2>
                    <ol className="space-y-2">
                        {t.events.map((e) => (
                            <li key={e.id}>
                                <span className="font-semibold">{e.event.replace(/_/g, ' ').toLowerCase()}</span>
                                <span className="text-brand-muted"> · {e.actorName ?? 'system'} · {fmtDateTime(e.createdAt)}</span>
                                {e.note && <p className="text-xs text-brand-ink">{e.note}</p>}
                            </li>
                        ))}
                    </ol>
                </Card>
            </div>
        </div>
    );
}
