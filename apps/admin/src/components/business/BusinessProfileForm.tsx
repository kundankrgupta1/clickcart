'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { errorText, Notice } from '@/components/auth/AuthUi';
import { BusinessDetailsInput, BusinessProfileView, fetchBusinessProfile, updateBusinessProfile } from '@/lib/api-client';
import { BusinessDetailsFields, businessProblems, cleanBusiness, emptyBusiness, useGstStates } from './BusinessDetailsFields';

const fromView = (v: BusinessProfileView): BusinessDetailsInput => ({
    ...emptyBusiness(),
    businessName: v.businessName ?? '',
    legalName: v.legalName ?? '',
    username: v.username ?? '',
    constitution: v.constitution ?? '',
    contactEmail: v.contactEmail ?? '',
    contactPhone: v.contactPhone ?? '',
    gstin: v.gstin ?? '',
    website: v.website ?? '',
    address: {
        line1: v.address?.line1 ?? '',
        line2: v.address?.line2 ?? '',
        city: v.address?.city ?? '',
        state: v.address?.state ?? '',
        pincode: v.address?.pincode ?? '',
    },
});

/** FR-BIZ-002: the business's own details, as entered at registration. */
export function BusinessProfileForm() {
    const { token, user } = useAdminAuth();
    const states = useGstStates();
    const [view, setView] = useState<BusinessProfileView | null>(null);
    const [value, setValue] = useState<BusinessDetailsInput>(emptyBusiness);
    const [tried, setTried] = useState(false);
    const [saving, setSaving] = useState(false);
    const [msg, setMsg] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
    const canEdit = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

    useEffect(() => {
        if (!token) return;
        fetchBusinessProfile(token)
            .then((v) => {
                setView(v);
                setValue(fromView(v));
            })
            .catch((e) => setMsg({ tone: 'error', text: errorText(e, 'Could not load business details') }));
    }, [token]);

    const problems = useMemo(() => businessProblems(value, states), [value, states]);
    const dirty = useMemo(() => !!view && JSON.stringify(cleanBusiness(value)) !== JSON.stringify(cleanBusiness(fromView(view))), [value, view]);

    if (!view) {
        return msg ? <Notice tone="error">{msg.text}</Notice> : <p className="text-sm text-brand-muted">Loading…</p>;
    }

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        setTried(true);
        if (Object.keys(problems).length) {
            setMsg({ tone: 'error', text: 'Fix the highlighted fields.' });
            return;
        }
        setSaving(true);
        setMsg(null);
        try {
            const next = await updateBusinessProfile(cleanBusiness(value), token);
            setView(next);
            setValue(fromView(next));
            setTried(false);
            setMsg({ tone: 'success', text: 'Business details saved.' });
        } catch (err) {
            setMsg({ tone: 'error', text: errorText(err, 'Could not save') });
        } finally {
            setSaving(false);
        }
    };

    return (
        <form onSubmit={save}>
            <fieldset disabled={!canEdit || saving} className="contents">
                <BusinessDetailsFields
                    idPrefix="bs"
                    value={value}
                    onChange={(v) => {
                        setMsg(null);
                        setValue(v);
                    }}
                    constitutions={view.constitutions}
                    states={states}
                    problems={problems}
                    showProblems={tried}
                />
            </fieldset>

            {msg && <div className="mt-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
            <div className="mt-4">
                <Button type="submit" size="sm" disabled={!canEdit || saving || !dirty}>
                    <Save className="h-3.5 w-3.5" aria-hidden="true" /> {saving ? 'Saving…' : 'Save business details'}
                </Button>
            </div>
        </form>
    );
}
