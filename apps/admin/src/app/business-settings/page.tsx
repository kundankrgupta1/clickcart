'use client';

import React from 'react';
import { Store } from 'lucide-react';
import { Card } from '@/components/ui/primitives';
import { BusinessVerticalsForm } from '@/components/BusinessVerticalsForm';

/** FR-BIZ-001: choose the business verticals the store sells. */
export default function BusinessSettingsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-brand-ink">
          <Store className="h-6 w-6 text-brand-primary" aria-hidden="true" />
          Business Settings
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-brand-muted">
          Business verticals decide what the storefront shows: the menu, homepage, listings, search and product pages.
          New products can be added only to verticals that are switched on. Switching one off hides it and keeps all
          of its products, stock and orders.
        </p>
      </div>
      <Card className="p-6">
        <h2 className="mb-4 text-base font-bold text-brand-ink">Business verticals</h2>
        <BusinessVerticalsForm />
      </Card>
    </div>
  );
}
