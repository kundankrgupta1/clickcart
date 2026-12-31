'use client';

import Link from 'next/link';
import { AlertTriangle, ArrowRight, Boxes, PackageCheck, RefreshCw, Truck, Users } from 'lucide-react';
import { fetchDashboard } from '@/lib/api';
import { useLoad } from '@/lib/useLoad';
import { useWmsAuth } from '@/context/AuthContext';
import { ageLabel, can, fmtNum } from '@/lib/format';
import { Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { ErrorNote, PageHeader } from '@/components/ui/form';

const STAGES = [
  { key: 'PENDING', label: 'To pick', hint: 'Paid, waiting for a picker' },
  { key: 'PICKING', label: 'Picking', hint: 'Picker is collecting items' },
  { key: 'PICKED', label: 'To pack', hint: 'Picked, waiting at packing' },
  { key: 'PACKED', label: 'To dispatch', hint: 'Packed, awaiting courier' },
] as const;

export default function DashboardPage() {
  const { me } = useWmsAuth();
  const { data, error, loading, reload } = useLoad(fetchDashboard, []);

  return (
    <div>
      <PageHeader
        title={`Good to see you, ${me?.name.split(' ')[0] ?? ''}`}
        subtitle=''
        actions={
          <Button variant="outline" size="sm" onClick={() => void reload()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </Button>
        }
      />
      <ErrorNote message={error} />

      {!data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="queue-h">
            <div className="mb-2 flex items-center justify-between">
              {data.oldestPendingAt && (
                <span className="text-xs text-brand-muted">
                  Oldest unpicked parcel waiting <strong className="text-brand-ink">{ageLabel(data.oldestPendingAt)}</strong>
                </span>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {STAGES.map((s) => (
                <Link key={s.key} href={`/orders?status=${s.key}`} className="group">
                  <Card className="h-full p-4 transition-colors group-hover:border-brand-primary">
                    <p className="text-xs font-semibold text-brand-muted">{s.label}</p>
                    <p className="mt-1 text-3xl font-extrabold tabular-nums text-brand-ink">{fmtNum(data.queue[s.key])}</p>
                    <p className="mt-1 text-[11px] text-brand-muted">{s.hint}</p>
                  </Card>
                </Link>
              ))}
            </div>
          </section>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={PackageCheck} label="Packed today" value={data.packedToday} />
            <Stat icon={Truck} label="Dispatched today" value={data.dispatchedToday} href="/orders?view=manifest" />
            <Stat
              icon={Boxes}
              label="Units available"
              value={data.stock.available}
              sub={`${fmtNum(data.stock.onHand)} on hand · ${fmtNum(data.stock.reserved)} reserved · ${fmtNum(data.stock.skus)} SKUs`}
              href="/inventory"
            />
            <Stat
              icon={Users}
              label="Active staff"
              value={data.staff.active}
              sub={`${data.staff.total} accounts`}
              href={can(me?.role, 'MANAGER') ? '/staff' : undefined}
            />
          </div>

          {(data.stock.lowStock > 0 || data.stock.outOfStock > 0) && (
            <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4">
              <div className="flex items-center gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-700" aria-hidden="true" />
                <p className="text-sm text-amber-900">
                  <strong>{data.stock.outOfStock}</strong> SKUs are out of stock and{' '}
                  <strong>{data.stock.lowStock}</strong> are at or below their reorder level.
                </p>
              </div>
              <Link
                href="/inventory?filter=low"
                className="inline-flex items-center gap-1 text-sm font-semibold text-amber-900 hover:underline"
              >
                Review stock <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
  href,
}: {
  icon: typeof Boxes;
  label: string;
  value: number;
  sub?: string;
  href?: string;
}) {
  const body = (
    <Card className={`h-full p-4 ${href ? 'transition-colors hover:border-brand-primary' : ''}`}>
      <div className="flex items-center gap-2 text-xs font-semibold text-brand-muted">
        <Icon className="h-4 w-4" aria-hidden="true" />
        {label}
      </div>
      <p className="mt-1 text-2xl font-extrabold tabular-nums text-brand-ink">{fmtNum(value)}</p>
      {sub && <p className="mt-1 text-[11px] text-brand-muted">{sub}</p>}
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}
