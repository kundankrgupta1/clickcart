'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PackageSearch } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';

export default function OrderLookupPage() {
  const router = useRouter();
  const [orderNumber, setOrderNumber] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = orderNumber.trim().toUpperCase();
    if (cleaned) {
      router.push(`/orders/${encodeURIComponent(cleaned)}`);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-16 sm:px-6">
      <Card className="p-6 sm:p-8">
        <div className="flex items-center gap-2 text-brand-primary">
          <PackageSearch className="h-5 w-5" aria-hidden="true" />
          <span className="text-xs font-bold uppercase tracking-wider">Live Order Tracker</span>
        </div>
        <h1 className="mt-2 text-2xl font-extrabold text-brand-ink">Track Your Shipment</h1>
        <p className="mt-1 text-sm text-brand-muted">
          Enter your order number from your confirmation email to view real-time fulfillment milestones.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="order-num" className="block text-xs font-semibold text-brand-muted">
              Order Number *
            </label>
            <input
              id="order-num"
              type="text"
              required
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="e.g., ORD-20261211-AB12C"
              className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 font-mono text-sm uppercase"
            />
          </div>
          <Button type="submit" className="w-full">
            Track Order
          </Button>
        </form>
      </Card>
    </div>
  );
}
