'use client';

import React, { useState } from 'react';
import { HsnPanel, ReadinessPanel, RegistrationsPanel, RulesPanel } from '@/components/tax/TaxPanels';

type Tab = 'readiness' | 'registrations' | 'hsn' | 'rules';
const TABS: Array<{ id: Tab; name: string }> = [
  { id: 'readiness', name: 'Readiness' },
  { id: 'registrations', name: 'GST registrations' },
  { id: 'hsn', name: 'HSN codes' },
  { id: 'rules', name: 'Tax rules' },
];

/** FR-TAX-001: GST registrations, HSN master and verified tax rules. */
export default function TaxPage() {
  const [tab, setTab] = useState<Tab>('readiness');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-brand-ink">GST &amp; Tax</h1>
        <p className="text-sm text-brand-muted">
          Prices include GST. Each order line works its GST out from a verified rule for the product&apos;s HSN code, the warehouse&apos;s GST registration and the delivery state.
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
      {tab === 'hsn' && <HsnPanel />}
      {tab === 'rules' && <RulesPanel />}
    </div>
  );
}
