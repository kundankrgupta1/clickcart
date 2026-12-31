'use client';

import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchWarehouses, fetchWarehouseStock, WarehouseStockRow } from '@/lib/api-client';
import { Warehouse } from '@/lib/types';
import { Search } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

const PAGE_SIZE = 50;

/**
 * Read-only view of stock across all warehouses. Stock is received, adjusted and counted
 * by each warehouse's own team in the WMS, so every movement has an accountable person.
 */
function WarehouseStockContent() {
    const { token } = useAdminAuth();
    const params = useSearchParams();

    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
    const [warehouseId, setWarehouseId] = useState(params.get('warehouseId') ?? '');
    const [q, setQ] = useState(params.get('q') ?? '');
    const [query, setQuery] = useState(params.get('q') ?? '');
    const [offset, setOffset] = useState(0);
    const [rows, setRows] = useState<WarehouseStockRow[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetchWarehouses(token).then(setWarehouses).catch(() => setWarehouses([]));
    }, [token]);

    // Debounce the search box.
    useEffect(() => {
        const t = setTimeout(() => {
            setQuery(q.trim());
            setOffset(0);
        }, 300);
        return () => clearTimeout(t);
    }, [q]);

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        fetchWarehouseStock({ warehouseId: warehouseId || undefined, q: query || undefined, limit: PAGE_SIZE, offset }, token)
            .then((res) => {
                if (cancelled) return;
                setRows(res.items);
                setTotal(res.total);
                setError(null);
            })
            .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unable to load stock'))
            .finally(() => !cancelled && setLoading(false));
        return () => {
            cancelled = true;
        };
    }, [token, warehouseId, query, offset]);

    return (
        <div className="space-y-6">

            <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">Warehouse Stock</h1>


            {error && (
                <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
                    {error}
                </div>
            )}

            <div className="flex flex-wrap items-end gap-3">
                <div>
                    <label htmlFor="flt-wh" className="block text-xs font-semibold text-brand-muted">Warehouse</label>
                    <select
                        id="flt-wh"
                        value={warehouseId}
                        onChange={(e) => {
                            setWarehouseId(e.target.value);
                            setOffset(0);
                        }}
                        className="mt-1 h-10 rounded-lg border border-brand-border bg-white px-2 text-sm"
                    >
                        <option value="">All warehouses</option>
                        {warehouses.map((w) => (
                            <option key={w.id} value={w.id}>
                                {w.code} · {w.city}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="relative min-w-64 flex-1">
                    <label htmlFor="flt-q" className="block text-xs font-semibold text-brand-muted">Search SKU or product</label>
                    <Search className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-brand-muted" aria-hidden="true" />
                    <input
                        id="flt-q"
                        type="search"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        className="mt-1 h-10 w-full rounded-lg border border-brand-border pl-9 pr-3 text-sm"
                    />
                </div>
                <p className="tabular-nums pb-2 text-xs text-brand-muted">{total} row(s)</p>
            </div>

            <Card className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead className="border-b border-brand-border bg-brand-subtle text-[11px] uppercase text-brand-muted">
                        <tr>
                            <th scope="col" className="px-4 py-3">Product / SKU</th>
                            <th scope="col" className="px-3 py-3">Warehouse</th>
                            <th scope="col" className="px-3 py-3 text-right">On hand</th>
                            <th scope="col" className="px-3 py-3 text-right">Reserved</th>
                            <th scope="col" className="px-3 py-3 text-right">Available</th>
                            <th scope="col" className="px-4 py-3">Shelf</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-border">
                        {loading && rows.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="px-4 py-8 text-center text-brand-muted">Loading stock...</td>
                            </tr>
                        ) : rows.length === 0 ? (
                            <tr>
                                <td colSpan={6} className="px-4 py-8 text-center text-brand-muted">No stock rows match.</td>
                            </tr>
                        ) : (
                            rows.map((r) => (
                                <tr key={r.id} className={loading ? 'opacity-60' : ''}>
                                    <td className="px-4 py-3">
                                        <p className="font-semibold text-brand-ink">{r.productTitle}</p>
                                        <p className="font-mono text-xs text-brand-muted">{r.sku}</p>
                                    </td>
                                    <td className="px-3 py-3 font-mono text-xs font-bold">{r.warehouseCode}</td>
                                    <td className="tabular-nums px-3 py-3 text-right">{r.stockQty}</td>
                                    <td className="tabular-nums px-3 py-3 text-right text-brand-muted">{r.reservedQty}</td>
                                    <td className="tabular-nums px-3 py-3 text-right">
                                        <Badge variant={r.availableQty <= 0 ? 'danger' : r.availableQty <= 5 ? 'warning' : 'trust'}>
                                            {r.availableQty}
                                        </Badge>
                                    </td>
                                    <td className="px-4 py-3 font-mono text-xs text-brand-muted">{r.shelfLocation ?? '—'}</td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </Card>

            {total > PAGE_SIZE && (
                <div className="flex items-center justify-end gap-2 text-xs">
                    <Button size="sm" variant="outline" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
                        Previous
                    </Button>
                    <span className="tabular-nums text-brand-muted">
                        {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}
                    </span>
                    <Button
                        size="sm"
                        variant="outline"
                        disabled={offset + PAGE_SIZE >= total}
                        onClick={() => setOffset(offset + PAGE_SIZE)}
                    >
                        Next
                    </Button>
                </div>
            )}
        </div>
    );
}

export default function WarehouseStockPage() {
    return (
        <Suspense fallback={<p className="text-sm text-brand-muted">Loading...</p>}>
            <WarehouseStockContent />
        </Suspense>
    );
}
