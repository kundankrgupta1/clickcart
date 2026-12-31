'use client';

import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { fetchStockLogs } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { fmtDateTime } from '@/lib/format';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, PageHeader, Pager } from '@/components/ui/form';

const LIMIT = 50;
const TYPE_LABEL: Record<string, string> = {
  INITIAL_STOCK: 'Opening stock',
  RESTOCK: 'Received',
  ORDER_RESERVED: 'Reserved',
  ORDER_FULFILLED: 'Dispatched',
  ORDER_CANCELLED: 'Released',
  MANUAL_ADJUSTMENT: 'Adjustment',
};

/** Audit trail of every stock movement in this warehouse, with who did it. */
export default function StockLogsPage() {
  const [offset, setOffset] = useState(0);
  const { data, error, loading, reload } = useLoad((t) => fetchStockLogs(t, { limit: LIMIT, offset }), [offset]);

  return (
    <div>
      <PageHeader
        title="Stock movements"
        subtitle=""
        actions={
          <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
          </Button>
        }
      />
      <ErrorNote message={error} />
      {!data ? (
        <Skeleton className="h-64" />
      ) : data.items.length === 0 ? (
        <EmptyState title="No stock movements yet" />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">When</th>
                <th className="px-4 py-3 font-semibold">SKU</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 text-right font-semibold">Change</th>
                <th className="px-4 py-3 text-right font-semibold">On hand</th>
                <th className="px-4 py-3 font-semibold">Reason / by</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {data.items.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-xs">{fmtDateTime(l.createdAt)}</td>
                  <td className="px-4 py-3">
                    <span className="block font-mono text-xs text-brand-muted">{l.sku}</span>
                    <span className="block max-w-[240px] truncate text-xs">{l.productTitle}</span>
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="neutral">{TYPE_LABEL[l.changeType] ?? l.changeType}</Badge>
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-semibold tabular-nums ${
                      l.delta > 0 ? 'text-emerald-700' : l.delta < 0 ? 'text-red-700' : 'text-brand-muted'
                    }`}
                  >
                    {l.delta > 0 ? '+' : ''}
                    {l.delta}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-brand-muted">
                    {l.previousStock} → {l.newStock}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {l.reason}
                    {l.actorName && <span className="block text-brand-muted">{l.actorName}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {data && <Pager total={data.total} limit={LIMIT} offset={offset} onChange={setOffset} />}
    </div>
  );
}
