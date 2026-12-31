'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { createPromotion, deletePromotion, fetchPromotion, PromotionInput, PromotionView, updatePromotion } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Feedback, useMerchData } from '@/components/merch/shared';
import { describeBenefit, emptyPromotion, PromotionForm } from '@/components/promotions/PromotionForm';

export default function PromotionEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const isNew = id === 'new';
  const router = useRouter();
  const { token } = useAdminAuth();
  const { data, error } = useMerchData();
  const [promo, setPromo] = useState<PromotionView | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!isNew && token) fetchPromotion(id, token).then(setPromo).catch((e) => setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not load' }));
  }, [id, isNew, token]);

  const save = async (body: PromotionInput) => {
    setFeedback(null);
    try {
      if (isNew) {
        const created = await createPromotion(body, token);
        router.replace(`/promotions/${created.id}`);
        return;
      }
      await updatePromotion(id, body, token);
      const fresh = await fetchPromotion(id, token);
      setPromo(fresh);
      setVersion((v) => v + 1);
      setFeedback({ type: 'ok', msg: fresh.state === 'LIVE' ? 'Saved. It is live now.' : `Saved. State: ${fresh.state.toLowerCase()}.` });
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not save' });
    }
  };

  if (error) return <p className="text-sm text-red-700" role="alert">{error}</p>;
  if (!data || (!isNew && !promo)) return feedback ? <Feedback value={feedback} /> : <p className="text-sm text-brand-muted">Loading…</p>;

  const used = (promo?.uses ?? 0) > 0;
  return (
    <div className="space-y-6">
      <Link href="/promotions" className="inline-flex items-center gap-1 text-sm text-brand-muted hover:text-brand-ink">
        <ArrowLeft className="h-4 w-4" /> All promotions
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-ink">{isNew ? 'New promotion' : promo!.name}</h1>
          {promo && <p className="text-sm text-brand-muted">{describeBenefit(promo)} · used {promo.uses ?? 0} times</p>}
        </div>
        {promo && !used && (
          <Button
            size="sm"
            variant="danger"
            onClick={async () => {
              if (!window.confirm(`Delete "${promo.name}"?`)) return;
              try {
                await deletePromotion(promo.id, token);
                router.push('/promotions');
              } catch (e) {
                setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not delete' });
              }
            }}
          >
            Delete
          </Button>
        )}
      </div>
      <Feedback value={feedback} />
      <PromotionForm key={version} data={data} initial={promo ? { ...emptyPromotion, ...promo } : emptyPromotion} used={used} onSave={save} />
    </div>
  );
}
