'use client';

import React, { useState } from 'react';
import { ReadinessPanel, RegistrationsPanel } from '@/components/tax/TaxPanels';

// The HSN master and tax-rule tabs are hidden since 2026-12-31: GST now comes from each product's
// own slab. Their tables and data are kept; HsnPanel and RulesPanel remain in TaxPanels.tsx.
type Tab = 'readiness' | 'registrations';
const TABS: Array<{ id: Tab; name: string }> = [
  { id: 'readiness', name: 'Readiness' },
  { id: 'registrations', name: 'GST registrations' },
];

/** FR-TAX-001: GST registrations and readiness; rates are set per product (GST slab). */
export default function TaxPage() {
  const [tab, setTab] = useState<Tab>('readiness');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-ink">GST &amp; Tax</h1>
        <p className="text-sm text-brand-muted">
          Prices include GST. Each order line works its GST backwards from the product&apos;s GST slab (set in the product editor), after discounts. The supplying warehouse&apos;s GST registration and the delivery state decide CGST + SGST or IGST.
        </p>
      </div>
      <div role="tablist" className="flex flex-wrap gap-1 border-b border-brand-border">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold ${tab === t.id ? 'border-brand-primary text-brand-primary' : 'border-transparent text-brand-muted hover:text-brand-ink'}`}
          >
            {t.name}
          </button>
        ))}
      </div>
      {tab === 'readiness' && <ReadinessPanel onGo={setTab} />}
      {tab === 'registrations' && <RegistrationsPanel />}
    </div>
  );
}
