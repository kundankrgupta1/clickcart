'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutGrid, Plus } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { AdminCollection, fetchAdminCollections } from '@/lib/api-client';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

const SORT_LABEL: Record<string, string> = {
  FEATURED: 'featured first',
  NEWEST: 'newest first',
  BEST_SELLING: 'best selling (real sales)',
  PRICE_ASC: 'lowest price first',
  PRICE_DESC: 'highest price first',
  RATING: 'top rated',
};

/** FR-MER-001: all collections, with their state. */
export default function CollectionsPage() {
  const { token } = useAdminAuth();
  const [rows, setRows] = useState<AdminCollection[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (token) fetchAdminCollections(token).then(setRows).catch((e) => setError(e instanceof Error ? e.message : 'Could not load collections'));
  }, [token]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-brand-ink">
            <LayoutGrid className="h-6 w-6 text-brand-primary" aria-hidden="true" />
            Collections
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-brand-muted">
            Groups of products for shoppers to discover, such as New Arrivals, Under ₹999 or a Wedding Edit. A product can
            be in many collections. Pick products by hand, or let a rule choose them.
          </p>
        </div>
        <Link href="/collections/new">
          <Button size="sm">
            <Plus className="h-4 w-4" /> New collection
          </Button>
        </Link>
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase text-brand-muted">
            <tr>
              <th className="px-4 py-3">Collection</th>
              <th className="px-4 py-3">Products</th>
              <th className="px-4 py-3">State</th>
              <th className="px-4 py-3">Dates</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(rows ?? []).map((c) => (
              <tr key={c.id} className="hover:bg-brand-subtle/50">
                <td className="px-4 py-3">
                  <Link href={`/collections/${c.id}`} className="font-semibold text-brand-ink hover:text-brand-primary">{c.name}</Link>
                  <p className="text-xs text-brand-muted">/collections/{c.slug}</p>
                </td>
                <td className="px-4 py-3 text-xs text-brand-muted">
                  {c.mode === 'MANUAL' ? `${c.pickedCount ?? 0} picked by hand` : `Automatic, ${SORT_LABEL[c.rule?.sort ?? 'FEATURED']}`}
                </td>
                <td className="px-4 py-3">
                  {c.live ? <Badge variant="trust">Live</Badge> : c.status === 'PUBLISHED' ? <Badge variant="warning">Scheduled or ended</Badge> : <Badge>Draft</Badge>}
                </td>
                <td className="px-4 py-3 text-xs text-brand-muted">
                  {c.startsAt || c.endsAt
                    ? `${c.startsAt ? new Date(c.startsAt).toLocaleString() : 'now'} → ${c.endsAt ? new Date(c.endsAt).toLocaleString() : 'no end'}`
                    : 'Always'}
                </td>
              </tr>
            ))}
            {rows && !rows.length && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-sm text-brand-muted">No collections yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
