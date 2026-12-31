'use client';

import { Printer, RefreshCw } from 'lucide-react';
import { fetchPicklist } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { attrText, fmtDateTime, fmtNum } from '@/lib/format';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, PageHeader } from '@/components/ui/form';

/** Wave pick list: one walk through the shelves for every parcel still waiting to be picked. */
export default function PicklistPage() {
  const { data, error, loading, reload } = useLoad(fetchPicklist, []);
  const units = data?.reduce((n, l) => n + l.quantity, 0) ?? 0;
  const parcels = new Set(data?.flatMap((l) => l.shipments)).size;

  return (
    <div>
      <PageHeader
        title="Pick list"
        subtitle=""
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => window.print()} disabled={!data?.length}>
              <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print
            </Button>
            <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
            </Button>
          </>
        }
      />
      <ErrorNote message={error} />
      {!data ? (
        <Skeleton className="h-64" />
      ) : data.length === 0 ? (
        <EmptyState title="Nothing to pick" body="New paid orders will appear here." />
      ) : (
        <Card className="print-area overflow-x-auto p-4">
          <div className="only-print mb-3">
            <p className="text-lg font-bold">Pick list — {fmtDateTime(new Date().toISOString())}</p>
          </div>
          <p className="mb-3 text-xs text-brand-muted">
            {fmtNum(units)} units · {data.length} SKUs · {parcels} parcels
          </p>
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-brand-border text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="py-2 pr-3 font-semibold">Shelf</th>
                <th className="py-2 pr-3 font-semibold">SKU / item</th>
                <th className="py-2 pr-3 text-right font-semibold">Qty</th>
                <th className="py-2 font-semibold">For parcels</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {data.map((l) => (
                <tr key={`${l.variantId}-${l.sku}`}>
                  <td className="py-2.5 pr-3 font-mono text-xs font-bold">{l.shelfLocation ?? '—'}</td>
                  <td className="py-2.5 pr-3">
                    <span className="block font-mono text-xs text-brand-muted">{l.sku}</span>
                    <span className="block font-medium">{l.productTitle}</span>
                    {attrText(l.variantAttributes) && (
                      <span className="text-[11px] text-brand-muted">{attrText(l.variantAttributes)}</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-3 text-right text-base font-extrabold tabular-nums">× {l.quantity}</td>
                  <td className="py-2.5 text-xs">
                    {l.shipments.join(', ')}
                    {l.inProgress && (
                      <Badge variant="accent" className="ml-2 no-print">
                        picking
                      </Badge>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
