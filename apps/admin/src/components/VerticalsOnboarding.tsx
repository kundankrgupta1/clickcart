'use client';

import React, { useEffect, useState } from 'react';
import { Store } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchBusinessSettings } from '@/lib/api-client';
import { Card } from '@/components/ui/primitives';
import { BusinessVerticalsForm } from '@/components/BusinessVerticalsForm';

/** FR-BIZ-001 onboarding: shown until an admin has confirmed which business verticals to sell. */
export function VerticalsOnboarding() {
  const { token } = useAdminAuth();
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!token) return;
    fetchBusinessSettings(token)
      .then((v) => setShow(!v.onboardingCompletedAt))
      .catch(() => setShow(false));
  }, [token]);

  if (!show) return null;
  return (
    <Card className="border-brand-primary/40 p-6">
      <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
        <Store className="h-5 w-5 text-brand-primary" aria-hidden="true" />
        Which businesses do you sell in?
      </h2>
      <p className="mb-4 mt-1 text-sm text-brand-muted">
        Tick the verticals your store sells. Only these appear in the storefront menu, homepage, listings and search,
        and only these accept new products. You can change this any time in Business Settings; nothing is ever deleted.
      </p>
      <BusinessVerticalsForm onboarding onSaved={() => setShow(false)} />
    </Card>
  );
}
