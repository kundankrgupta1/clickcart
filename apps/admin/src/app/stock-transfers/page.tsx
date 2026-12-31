'use client';

import { Notice, STATUS_LABEL, TransferStatusBadge, fmtDateTime } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    createStockTransfer,
    fetchReconciliation,
    fetchStockTransfers,
    fetchWarehouses,
    fetchWarehouseStock,
    newIdempotencyKey,
    ReconciliationReport,
    StockTransferStatus,
    StockTransferSummary,
    WarehouseStockRow,
} from '@/lib/api-client';
import { Warehouse } from '@/lib/types';
import { ArrowLeftRight, ArrowRight, CheckCircle2, Plus, Scale, Search, Trash2, TriangleAlert } from 'lucide-react';
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';

type Line = { row: WarehouseStockRow; quantity: string; unitValue: string };

export default function StockTransfersPage() {
    const { token } = useAdminAuth();
    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
    const [transfers, setTransfers] = useState<StockTransferSummary[]>([]);
    const [status, setStatus] = useState<'' | StockTransferStatus>('');
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [recon, setRecon] = useState<ReconciliationReport | null>(null);
    const [checking, setChecking] = useState(false);

    // new transfer
    const [creating, setCreating] = useState(false);
    const [source, setSource] = useState('');
    const [destination, setDestination] = useState('');
    const [reason, setReason] = useState('');
    const [q, setQ] = useState('');
    const [results, setResults] = useState<WarehouseStockRow[]>([]);
    const [lines, setLines] = useState<Line[]>([]);
    const [saving, setSaving] = useState(false);
    const [createKey, setCreateKey] = useState(newIdempotencyKey());

    const load = async () => {
        setLoading(true);
        try {
            const [t, w] = await Promise.all([fetchStockTransfers({ status: status || undefined, limit: 100 }, token), fetchWarehouses(token)]);
            setTransfers(t.items);
            setWarehouses(w);
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : 'Unable to load transfers' });
        } finally {
            setLoading(false);
        }
    };
    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, status]);

    const active = useMemo(() => warehouses.filter((w) => w.isActive), [warehouses]);

    const search = async (e?: React.FormEvent) => {
        e?.preventDefault();
        if (!source) return setNotice({ type: 'err', msg: 'Choose the source warehouse first' });
        try {
            const r = await fetchWarehouseStock({ warehouseId: source, q: q.trim() || undefined, limit: 25 }, token);
            setResults(r.items.filter((x) => x.availableQty > 0));
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Search failed' });
        }
    };

    const addLine = (row: WarehouseStockRow) => {
        if (lines.some((l) => l.row.variantId === row.variantId)) return;
        setLines([...lines, { row, quantity: '1', unitValue: '' }]);
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setNotice(null);
        if (!source || !destination) return setNotice({ type: 'err', msg: 'Choose both warehouses' });
        if (source === destination) return setNotice({ type: 'err', msg: 'Source and destination must differ' });
        if (!lines.length) return setNotice({ type: 'err', msg: 'Add at least one SKU' });
        setSaving(true);
        try {
            const t = await createStockTransfer(
                {
                    sourceWarehouseId: source,
                    destinationWarehouseId: destination,
                    reason: reason.trim() || undefined,
                    items: lines.map((l) => ({
                        variantId: l.row.variantId,
                        quantity: Number(l.quantity),
                        ...(l.unitValue !== '' ? { unitValueCents: Math.round(Number(l.unitValue) * 100) } : {}),
                    })),
                },
                createKey,
                token,
            );
            setNotice({ type: 'ok', msg: `Transfer ${t.transferNumber} requested. Approve it to hold the stock at the source.` });
            setCreating(false);
            setLines([]);
            setResults([]);
            setReason('');
            setCreateKey(newIdempotencyKey());
            await load();
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Could not create the transfer' });
        } finally {
            setSaving(false);
        }
    };

    const runCheck = async () => {
        setChecking(true);
        try {
            setRecon(await fetchReconciliation(token));
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Check failed' });
        } finally {
            setChecking(false);
        }
    };

    const select = 'mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm';

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-brand-ink">
                        <ArrowLeftRight className="h-6 w-6 text-brand-primary" aria-hidden="true" />
                        Stock transfers
                    </h1>
                    <p className="mt-1 text-sm text-brand-muted">
                        Request → approve (stock held at source) → dispatch with documents → receive at destination → close.
                    </p>
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" onClick={runCheck} disabled={checking}>
                        <Scale className="h-4 w-4" />
                        {checking ? 'Checking...' : 'Check stock ledger'}
                    </Button>
                    <Button onClick={() => setCreating(!creating)}>
                        <Plus className="h-4 w-4" />
                        New transfer
                    </Button>
                </div>
            </div>

            <Notice notice={notice} />

            {recon && (
                <Card className="p-5">
                    <p className={`flex items-center gap-2 text-sm font-bold ${recon.balanced ? 'text-emerald-700' : 'text-red-700'}`}>
                        {recon.balanced ? <CheckCircle2 className="h-4 w-4" /> : <TriangleAlert className="h-4 w-4" />}
                        {recon.balanced
                            ? `All ${recon.rowsChecked} stock rows match their movement history.`
                            : `${recon.mismatchCount} stock rows and ${recon.variantMismatches.length} SKU totals do not match their movement history.`}
                    </p>
                    <p className="mt-1 text-xs text-brand-muted">
                        Checked {fmtDateTime(recon.checkedAt)}. {recon.legacyMovementsWithoutWarehouse} older movements recorded before per-warehouse stock are not part of the check. Nothing is corrected automatically.
                    </p>
                    {!recon.balanced && (
                        <ul className="mt-3 space-y-1 text-xs">
                            {recon.mismatches.slice(0, 20).map((m) => (
                                <li key={`${m.warehouseCode}-${m.sku}`} className="font-mono">
                                    {m.warehouseCode} {m.sku}:{' '}
                                    {Object.entries(m.diffs).map(([b, d]) => `${b} held ${d.held}, ledger ${d.ledger}`).join('; ')}
                                </li>
                            ))}
                            {recon.variantMismatches.slice(0, 20).map((v) => (
                                <li key={v.sku} className="font-mono">
                                    {v.sku}: SKU total {v.variantStock}/{v.variantReserved}, warehouses {v.warehouseStock}/{v.warehouseReserved}
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>
            )}

            {creating && (
                <Card className="p-6">
                    <form onSubmit={submit} className="space-y-4">
                        <h2 className="text-base font-bold text-brand-ink">New transfer</h2>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            <div>
                                <label htmlFor="t-src" className="block text-xs font-semibold text-brand-muted">From *</label>
                                <select id="t-src" value={source} onChange={(e) => { setSource(e.target.value); setLines([]); setResults([]); }} className={select} required>
                                    <option value="">Choose warehouse</option>
                                    {active.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.city}</option>)}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="t-dst" className="block text-xs font-semibold text-brand-muted">To *</label>
                                <select id="t-dst" value={destination} onChange={(e) => setDestination(e.target.value)} className={select} required>
                                    <option value="">Choose warehouse</option>
                                    {active.filter((w) => w.id !== source).map((w) => <option key={w.id} value={w.id}>{w.code} · {w.city}</option>)}
                                </select>
                            </div>
                            <div>
                                <label htmlFor="t-reason" className="block text-xs font-semibold text-brand-muted">Reason</label>
                                <input id="t-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500}
                                    placeholder="e.g. rebalance stock for festive demand" className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm" />
                            </div>
                        </div>

                        <div className="flex gap-2">
                            <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && search(e)}
                                aria-label="Search SKU or product at the source" placeholder="Search SKU or product at the source"
                                className="h-10 flex-1 rounded-lg border border-brand-border px-3 text-sm" />
                            <Button type="button" variant="outline" onClick={() => search()}>
                                <Search className="h-4 w-4" /> Search
                            </Button>
                        </div>
                        {results.length > 0 && (
                            <ul className="max-h-56 divide-y divide-brand-border overflow-auto rounded-lg border border-brand-border text-sm">
                                {results.map((r) => (
                                    <li key={r.variantId} className="flex items-center justify-between gap-2 px-3 py-2">
                                        <span>
                                            <span className="font-mono text-xs">{r.sku}</span> · {r.productTitle}
                                            <span className="ml-2 text-xs text-brand-muted">{r.availableQty} available</span>
                                        </span>
                                        <Button type="button" size="sm" variant="ghost" onClick={() => addLine(r)} disabled={lines.some((l) => l.row.variantId === r.variantId)}>
                                            <Plus className="h-3.5 w-3.5" /> Add
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        )}

                        {lines.length > 0 && (
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="text-left text-xs text-brand-muted">
                                        <th className="py-1">SKU</th>
                                        <th className="py-1">Available</th>
                                        <th className="py-1">Units *</th>
                                        <th className="py-1">Declared value per unit (₹, for documents)</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {lines.map((l, idx) => (
                                        <tr key={l.row.variantId} className="border-t border-brand-border">
                                            <td className="py-2"><span className="font-mono text-xs">{l.row.sku}</span><br /><span className="text-xs text-brand-muted">{l.row.productTitle}</span></td>
                                            <td className="tabular-nums">{l.row.availableQty}</td>
                                            <td>
                                                <input type="number" min={1} max={l.row.availableQty} required value={l.quantity} aria-label={`Units of ${l.row.sku}`}
                                                    onChange={(e) => setLines(lines.map((x, i) => (i === idx ? { ...x, quantity: e.target.value } : x)))}
                                                    className="h-9 w-24 rounded-lg border border-brand-border px-2" />
                                            </td>
                                            <td>
                                                <input type="number" min={0} step="0.01" value={l.unitValue} aria-label={`Declared value of ${l.row.sku}`}
                                                    onChange={(e) => setLines(lines.map((x, i) => (i === idx ? { ...x, unitValue: e.target.value } : x)))}
                                                    className="h-9 w-32 rounded-lg border border-brand-border px-2" />
                                            </td>
                                            <td className="text-right">
                                                <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${l.row.sku}`} onClick={() => setLines(lines.filter((_, i) => i !== idx))}>
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        )}

                        <div className="flex justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
                            <Button type="submit" disabled={saving}>{saving ? 'Requesting...' : 'Request transfer'}</Button>
                        </div>
                    </form>
                </Card>
            )}

            <div className="flex items-center gap-2">
                <label htmlFor="t-filter" className="text-xs font-semibold text-brand-muted">Status</label>
                <select id="t-filter" value={status} onChange={(e) => setStatus(e.target.value as StockTransferStatus | '')} className="h-9 rounded-lg border border-brand-border bg-white px-2 text-sm">
                    <option value="">All</option>
                    {(Object.keys(STATUS_LABEL) as StockTransferStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
            </div>

            {loading ? (
                <p className="text-sm text-brand-muted">Loading transfers...</p>
            ) : transfers.length === 0 ? (
                <Card className="p-10 text-center text-sm text-brand-muted">No transfers yet.</Card>
            ) : (
                <Card className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-brand-subtle text-left text-xs text-brand-muted">
                            <tr>
                                <th className="px-4 py-2">Transfer</th>
                                <th className="px-4 py-2">Route</th>
                                <th className="px-4 py-2">SKUs</th>
                                <th className="px-4 py-2">Status</th>
                                <th className="px-4 py-2">Created</th>
                            </tr>
                        </thead>
                        <tbody>
                            {transfers.map((t) => (
                                <tr key={t.id} className="border-t border-brand-border hover:bg-brand-subtle/50">
                                    <td className="px-4 py-2">
                                        <Link href={`/stock-transfers/${t.id}`} className="font-mono text-xs font-bold text-brand-primary hover:underline">{t.transferNumber}</Link>
                                        {t.hasDiscrepancy && <span className="ml-2 text-xs font-semibold text-amber-700">discrepancy</span>}
                                    </td>
                                    <td className="px-4 py-2">
                                        <span className="inline-flex items-center gap-1 font-mono text-xs">
                                            {t.sourceWarehouse?.code} <ArrowRight className="h-3 w-3" aria-label="to" /> {t.destinationWarehouse?.code}
                                        </span>
                                    </td>
                                    <td className="px-4 py-2 tabular-nums">{t.itemCount ?? '–'}</td>
                                    <td className="px-4 py-2"><TransferStatusBadge status={t.status} /></td>
                                    <td className="px-4 py-2 text-xs text-brand-muted">{fmtDateTime(t.createdAt)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}
        </div>
    );
}
