'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Printer, RefreshCw, Search } from 'lucide-react';
import { fetchShipments } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { ageLabel, fmtDate, fmtDateTime, STATUS_LABEL, STATUS_VARIANT, todayIST } from '@/lib/format';
import type { ShipmentStatus } from '@/lib/types';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, PageHeader, Pager, inputClass } from '@/components/ui/form';

const TABS: Array<{ key: string; label: string; statuses: ShipmentStatus[] }> = [
  { key: 'PENDING', label: 'To pick', statuses: ['PENDING'] },
  { key: 'PICKING', label: 'Picking', statuses: ['PICKING'] },
  { key: 'PICKED', label: 'To pack', statuses: ['PICKED'] },
  { key: 'PACKED', label: 'To dispatch', statuses: ['PACKED'] },
  { key: 'manifest', label: 'Dispatch manifest', statuses: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RTO'] },
  {
    key: 'history',
    label: 'All shipped',
    statuses: ['PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RTO', 'CANCELLED'],
  },
];
const LIMIT = 50;

export default function OrdersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64" />}>
      <OrdersQueue />
    </Suspense>
  );
}

function OrdersQueue() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const tabKey = params.get('view') ?? params.get('status') ?? 'PENDING';
  const tab = TABS.find((t) => t.key === tabKey) ?? TABS[0];
  const isManifest = tab.key === 'manifest';

  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState('');

  useEffect(() => {
    if (!day) setDay(todayIST());
  }, [day]);
  useEffect(() => setOffset(0), [tab.key, query, day]);

  const { data, error, loading, reload } = useLoad(
    (token) =>
      fetchShipments(token, {
        status: tab.statuses.join(','),
        q: query || undefined,
        dispatchedOn: isManifest ? day || todayIST() : undefined,
        limit: LIMIT,
        offset,
      }),
    [tab.key, query, offset, day],
  );

  const selectTab = (key: string) => {
    const next = new URLSearchParams();
    if (key === 'manifest' || key === 'history') next.set('view', key);
    else next.set('status', key);
    router.replace(`${pathname}?${next.toString()}`);
  };

  return (
    <div>
      <PageHeader
        title="Orders & dispatch"
        subtitle=""
        actions={
          <>
            {isManifest && (
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print manifest
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" /> Refresh
            </Button>
          </>
        }
      />

      <div className="no-print mb-4 flex flex-wrap gap-1 rounded-xl border border-brand-border bg-white p-1" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={t.key === tab.key}
            onClick={() => selectTab(t.key)}
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${
              t.key === tab.key ? 'bg-brand-primary text-white' : 'text-brand-muted hover:bg-brand-subtle hover:text-brand-ink'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <form
        className="no-print mb-4 flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q.trim());
        }}
      >
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            aria-label="Search orders"
            placeholder="Order no., shipment no., AWB or customer"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className={`${inputClass} pl-9`}
          />
        </div>
        {isManifest && (
          <input
            type="date"
            aria-label="Dispatch date"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            className={`${inputClass} w-auto`}
          />
        )}
        <Button type="submit" variant="outline" size="md">
          Search
        </Button>
      </form>

      <ErrorNote message={error} />

      {isManifest && (
        <div className="only-print mb-4">
          <h1 className="text-lg font-bold">Courier manifest — {fmtDate(day)}</h1>
          <p className="text-xs">{data?.total ?? 0} parcels handed over</p>
        </div>
      )}

      {!data ? (
        <Skeleton className="h-64" />
      ) : data.items.length === 0 ? (
        <EmptyState
          title={isManifest ? 'Nothing dispatched on this date' : `No parcels in “${tab.label}”`}
          body={tab.key === 'PENDING' ? 'New paid orders for this warehouse will appear here.' : undefined}
        />
      ) : (
        <Card className="print-area overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">Shipment</th>
                <th className="px-4 py-3 font-semibold">Customer</th>
                <th className="px-4 py-3 font-semibold">Items</th>
                {isManifest || tab.key === 'history' ? (
                  <>
                    <th className="px-4 py-3 font-semibold">Courier / AWB</th>
                    <th className="px-4 py-3 font-semibold">Dispatched</th>
                  </>
                ) : (
                  <>
                    <th className="px-4 py-3 font-semibold">Waiting</th>
                    <th className="px-4 py-3 font-semibold">Promise</th>
                  </>
                )}
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {data.items.map((s) => (
                <tr key={s.id} className="hover:bg-brand-subtle">
                  <td className="px-4 py-3">
                    <Link href={`/orders/${s.id}`} className="font-semibold text-brand-primary hover:underline">
                      {s.shipmentNumber}
                    </Link>
                    <span className="block text-[11px] text-brand-muted">{fmtDateTime(s.order.createdAt)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="block font-medium text-brand-ink">{s.order.customerName}</span>
                    <span className="text-[11px] text-brand-muted">
                      {s.order.city} {s.order.postalCode}
                    </span>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {s.units} unit{s.units === 1 ? '' : 's'}
                    <span className="block text-[11px] text-brand-muted">
                      {s.lineCount} SKU{s.lineCount === 1 ? '' : 's'}
                    </span>
                  </td>
                  {isManifest || tab.key === 'history' ? (
                    <>
                      <td className="px-4 py-3">
                        <span className="block font-medium">{s.courierName ?? '—'}</span>
                        <span className="font-mono text-[11px] text-brand-muted">{s.awbNumber ?? ''}</span>
                      </td>
                      <td className="px-4 py-3 text-xs">{fmtDateTime(s.dispatchedAt)}</td>
                    </>
                  ) : (
                    <>
                      <td className="px-4 py-3 text-xs font-semibold tabular-nums">{ageLabel(s.createdAt)}</td>
                      <td className="px-4 py-3 text-xs">{fmtDate(s.estimatedDeliveryDate)}</td>
                    </>
                  )}
                  <td className="px-4 py-3">
                    <Badge variant={STATUS_VARIANT[s.shipmentStatus]}>{STATUS_LABEL[s.shipmentStatus]}</Badge>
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
