'use client';

import { BusinessVerticalsForm } from '@/components/BusinessVerticalsForm';
import { BusinessProfileForm } from '@/components/business/BusinessProfileForm';
import { InvoiceSettingsCard } from '@/components/business/InvoiceSettingsCard';
import { Card } from '@/components/ui/primitives';
import { Store } from 'lucide-react';

/** FR-BIZ-001/002: the business's own details and the verticals the store sells. */
export default function BusinessSettingsPage() {
    return (
        <div className="space-y-6">
            <div>
                <h1 className="flex items-center gap-2 text-2xl font-bold text-brand-ink">
                    <Store className="h-6 w-6 text-brand-primary" aria-hidden="true" />
                    Business Settings
                </h1>
            </div>
            <Card className="p-6">
                <BusinessProfileForm />
            </Card>
            <Card className="p-6">
                <InvoiceSettingsCard />
            </Card>
            <Card className="p-6">
                <h2 className="mb-4 text-base font-bold text-brand-ink">Business verticals</h2>
                <BusinessVerticalsForm />
            </Card>
        </div>
    );
}
