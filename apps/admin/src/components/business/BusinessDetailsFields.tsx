'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { Field, inputClass } from '@/components/auth/AuthUi';
import { BusinessDetailsInput, fetchGstStates, GstState } from '@/lib/api-client';

export const GSTIN_FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const emptyBusiness = (): BusinessDetailsInput => ({
    businessName: '',
    legalName: '',
    username: '',
    constitution: '',
    contactEmail: '',
    contactPhone: '',
    address: { line1: '', line2: '', city: '', state: '', pincode: '' },
    gstin: '',
    website: '',
});

/** Drops empty optional fields so the API applies its defaults. */
export function cleanBusiness(b: BusinessDetailsInput): BusinessDetailsInput {
    const opt = (v?: string) => (v && v.trim() ? v.trim() : undefined);
    return {
        businessName: b.businessName.trim(),
        legalName: opt(b.legalName),
        username: b.username.trim().toLowerCase(),
        constitution: opt(b.constitution),
        contactEmail: opt(b.contactEmail),
        contactPhone: opt(b.contactPhone),
        address: {
            line1: b.address.line1.trim(),
            line2: opt(b.address.line2),
            city: b.address.city.trim(),
            state: b.address.state,
            pincode: b.address.pincode.trim(),
        },
        gstin: opt(b.gstin)?.toUpperCase(),
        website: opt(b.website),
    };
}

export type UsernameState = { checking: boolean; available: boolean | null; problem: string | null };

/**
 * Client-side checks matching the API (business-profile.rules.ts), keyed by field, so the form
 * can point at each problem. The API checks everything again.
 */
export function businessProblems(b: BusinessDetailsInput, states: GstState[]): Record<string, string> {
    const p: Record<string, string> = {};
    if (b.businessName.trim().length < 2) p.businessName = 'Enter the business name';
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(b.username.trim())) {
        p.username = '3-40 lower-case letters, digits or hyphens, starting and ending with a letter or digit';
    }
    if (b.contactEmail?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(b.contactEmail.trim())) p.contactEmail = 'Enter a valid email';
    if (b.contactPhone?.trim() && !/^(?:\+?91|0)?[6-9]\d{9}$/.test(b.contactPhone.replace(/[\s-]/g, ''))) {
        p.contactPhone = 'Enter a 10-digit Indian mobile number';
    }
    if (b.address.line1.trim().length < 3) p.line1 = 'Enter the registered address';
    if (b.address.city.trim().length < 2) p.city = 'Enter the city';
    if (!b.address.state) p.state = 'Choose the state';
    if (!/^[1-9]\d{5}$/.test(b.address.pincode.trim())) p.pincode = 'PIN code has 6 digits';
    const g = b.gstin?.trim().toUpperCase();
    if (g) {
        if (!GSTIN_FORMAT.test(g)) p.gstin = 'A GSTIN has 15 characters, like 10ABCDE1234F1Z5';
        else {
            const st = states.find((s) => s.name === b.address.state);
            if (st && st.code !== g.slice(0, 2)) p.gstin = `This GSTIN is registered in state ${g.slice(0, 2)}, not ${st.name} (${st.code})`;
        }
    }
    return p;
}

export function useGstStates() {
    const [states, setStates] = useState<GstState[]>([]);
    useEffect(() => {
        fetchGstStates()
            .then((s) => setStates([...s].sort((a, b) => a.name.localeCompare(b.name))))
            .catch(() => setStates([]));
    }, []);
    return states;
}

export function BusinessDetailsFields({
    value,
    onChange,
    constitutions,
    states,
    problems = {},
    showProblems = false,
    username,
    onUsernameEdited,
    idPrefix = 'biz',
}: {
    value: BusinessDetailsInput;
    onChange: (next: BusinessDetailsInput) => void;
    constitutions: string[];
    states: GstState[];
    problems?: Record<string, string>;
    /** Show field problems (after the first try to continue or save). */
    showProblems?: boolean;
    /** Availability of the username, when the form checks it (onboarding). */
    username?: UsernameState;
    onUsernameEdited?: () => void;
    idPrefix?: string;
}) {
    const set = (patch: Partial<BusinessDetailsInput>) => onChange({ ...value, ...patch });
    const setAddr = (patch: Partial<BusinessDetailsInput['address']>) => onChange({ ...value, address: { ...value.address, ...patch } });
    const err = (k: string) => (showProblems ? problems[k] ?? null : null);
    const id = (k: string) => `${idPrefix}-${k}`;

    let usernameHint: React.ReactNode = '';
    if (username?.checking) {
        usernameHint = (
            <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> Checking…
            </span>
        );
    } else if (username?.available === true) {
        usernameHint = (
            <span className="inline-flex items-center gap-1 text-emerald-700">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Available
            </span>
        );
    } else if (username?.available === false) {
        usernameHint = (
            <span className="inline-flex items-center gap-1 text-red-600">
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> {username.problem ?? 'Not available'}
            </span>
        );
    }

    return (
        <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
                <Field id={id('name')} label="Business name" error={err('businessName')} hint="">
                    <input id={id('name')} className={inputClass} value={value.businessName} onChange={(e) => set({ businessName: e.target.value })} aria-invalid={!!err('businessName') || undefined} autoComplete="organization" />
                </Field>
                <Field id={id('legal')} label="Legal name" optional hint="">
                    <input id={id('legal')} className={inputClass} value={value.legalName ?? ''} onChange={(e) => set({ legalName: e.target.value })} />
                </Field>
                <Field id={id('username')} label="Business username" error={err('username')} hint={usernameHint}>
                    <input
                        id={id('username')}
                        className={`${inputClass} font-mono`}
                        value={value.username}
                        spellCheck={false}
                        autoCapitalize="none"
                        aria-invalid={!!err('username') || username?.available === false || undefined}
                        onChange={(e) => {
                            onUsernameEdited?.();
                            set({ username: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40) });
                        }}
                    />
                </Field>
                <Field id={id('constitution')} label="Type of business" optional>
                    <select id={id('constitution')} className={inputClass} value={value.constitution ?? ''} onChange={(e) => set({ constitution: e.target.value })}>
                        <option value="">Choose…</option>
                        {constitutions.map((c) => (
                            <option key={c} value={c}>{c}</option>
                        ))}
                    </select>
                </Field>
            </div>

            <fieldset className="space-y-4">
                <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted">Registered address</legend>
                <Field id={id('line1')} label="Address line 1" error={err('line1')}>
                    <input id={id('line1')} className={inputClass} value={value.address.line1} onChange={(e) => setAddr({ line1: e.target.value })} aria-invalid={!!err('line1') || undefined} autoComplete="address-line1" />
                </Field>
                <Field id={id('line2')} label="Address line 2" optional>
                    <input id={id('line2')} className={inputClass} value={value.address.line2 ?? ''} onChange={(e) => setAddr({ line2: e.target.value })} autoComplete="address-line2" />
                </Field>
                <div className="grid gap-4 sm:grid-cols-3">
                    <Field id={id('city')} label="City / district" error={err('city')}>
                        <input id={id('city')} className={inputClass} value={value.address.city} onChange={(e) => setAddr({ city: e.target.value })} aria-invalid={!!err('city') || undefined} autoComplete="address-level2" />
                    </Field>
                    <Field id={id('state')} label="State / UT" error={err('state')}>
                        <select id={id('state')} className={inputClass} value={value.address.state} onChange={(e) => setAddr({ state: e.target.value })} aria-invalid={!!err('state') || undefined}>
                            <option value="">{states.length ? 'Choose…' : 'Loading…'}</option>
                            {states.map((s) => (
                                <option key={s.code} value={s.name}>{s.name}</option>
                            ))}
                        </select>
                    </Field>
                    <Field id={id('pin')} label="PIN code" error={err('pincode')}>
                        <input id={id('pin')} className={inputClass} inputMode="numeric" maxLength={6} value={value.address.pincode} onChange={(e) => setAddr({ pincode: e.target.value.replace(/\D/g, '') })} aria-invalid={!!err('pincode') || undefined} autoComplete="postal-code" />
                    </Field>
                </div>
            </fieldset>

            <fieldset className="space-y-4">
                <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted">Tax and contact</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                    <Field id={id('gstin')} label="GSTIN" optional error={err('gstin')} hint="">
                        <input id={id('gstin')} className={`${inputClass} font-mono uppercase`} maxLength={15} value={value.gstin ?? ''} spellCheck={false} onChange={(e) => set({ gstin: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '') })} aria-invalid={!!err('gstin') || undefined} />
                    </Field>
                    <Field id={id('web')} label="Website" optional>
                        <input id={id('web')} className={inputClass} value={value.website ?? ''} placeholder="www.example.in" onChange={(e) => set({ website: e.target.value })} autoComplete="url" />
                    </Field>
                    <Field id={id('cemail')} label="Business email" optional error={err('contactEmail')} hint="">
                        <input id={id('cemail')} type="email" className={inputClass} value={value.contactEmail ?? ''} onChange={(e) => set({ contactEmail: e.target.value })} aria-invalid={!!err('contactEmail') || undefined} />
                    </Field>
                    <Field id={id('cphone')} label="Business phone" optional error={err('contactPhone')} hint="">
                        <input id={id('cphone')} type="tel" className={inputClass} value={value.contactPhone ?? ''} placeholder="98765 43210" onChange={(e) => set({ contactPhone: e.target.value })} aria-invalid={!!err('contactPhone') || undefined} />
                    </Field>
                </div>
            </fieldset>
        </div>
    );
}
