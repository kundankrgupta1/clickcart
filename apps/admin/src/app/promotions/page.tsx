'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchPromotions, PromotionView } from '@/lib/api-client';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { describeBenefit } from '@/components/promotions/PromotionForm';

const STATE: Record<PromotionView['state'], { label: string; variant: 'trust' | 'neutral' | 'warning' | 'accent' }> = {
  LIVE: { label: 'Live', variant: 'trust' },
  SCHEDULED: { label: 'Scheduled', variant: 'accent' },
  ENDED: { label: 'Ended', variant: 'neutral' },
  PAUSED: { label: 'Paused', variant: 'warning' },
  DRAFT: { label: 'Draft', variant: 'neutral' },
};

/** Master §11: automatic offers and coupon codes. */
export default function PromotionsPage() {
  const { token } = useAdminAuth();
  const [rows, setRows] = useState<PromotionView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (token) fetchPromotions(token).then(setRows).catch((e) => setError(e instanceof Error ? e.message : 'Could not load promotions'));
  }, [token]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-ink">Promotions</h1>
          <p className="text-sm text-brand-muted">
            Automatic offers apply by themselves; coupons apply when a customer enters the code. Each item gets at most one automatic offer, and an order at most one coupon.
          </p>
        </div>
        <Link href="/promotions/new">
          <Button size="sm">
            <Plus className="h-4 w-4" /> New promotion
          </Button>
        </Link>
      </div>
      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <Card className="p-5">
        {!rows ? (
          <p className="text-sm text-brand-muted">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-brand-muted">No promotions yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-brand-muted">
              <tr>
                <th className="py-1">Name</th>
                <th>Type</th>
                <th>Benefit</th>
                <th>Uses</th>
                <th>Discount given</th>
                <th>State</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id} className="border-t border-brand-border">
                  <td className="py-2">
                    <Link href={`/promotions/${p.id}`} className="font-semibold text-brand-primary hover:underline">
                      {p.name}
                    </Link>
                    <span className="block text-xs text-brand-muted">{p.label}</span>
                  </td>
                  <td>{p.kind === 'COUPON' ? <span className="font-mono">{p.code}</span> : 'Automatic'}</td>
                  <td>{describeBenefit(p)}</td>
                  <td>
                    {p.uses ?? 0}
                    {p.usageLimit ? ` / ${p.usageLimit}` : ''}
                  </td>
                  <td>₹{((p.discountGivenCents ?? 0) / 100).toLocaleString('en-IN')}</td>
                  <td>
                    <Badge variant={STATE[p.state].variant}>{STATE[p.state].label}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
