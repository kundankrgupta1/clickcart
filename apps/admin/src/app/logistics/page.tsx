'use client';

import { Notice } from '@/components/transfers/shared';
import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    fetchLogistics,
    LogisticsSettingsView,
    LogisticsView,
    ShippingZoneKey,
    testLogisticsProvider,
    updateLogisticsSettings,
    ZoneRateRule,
} from '@/lib/api-client';
import { Info, Truck } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';

const ZONES: Array<{ key: ShippingZoneKey; label: string; hint: string }> = [
    { key: 'LOCAL', label: 'Local', hint: 'Same first 3 digits of the PIN code' },
    { key: 'REGIONAL', label: 'Regional', hint: 'Same postal circle or within about 400 km' },
    { key: 'ZONAL', label: 'Zonal', hint: 'Same postal region or within about 1,200 km' },
    { key: 'NATIONAL', label: 'National', hint: 'Anywhere else' },
    { key: 'SPECIAL', label: 'Special', hint: 'North-East, J&K, islands and similar' },
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const rupees = (cents: number) => String(cents / 100);
const toCents = (v: string) => Math.round(Number(v || 0) * 100);

type Draft = Omit<LogisticsSettingsView, 'version' | 'updatedAt' | 'unserviceablePincodes' | 'manualCouriers'> & {
    unserviceable: string;
    couriers: string;
};
const toDraft = (s: LogisticsSettingsView): Draft => ({
    defaultProvider: s.defaultProvider,
    fallbackProvider: s.fallbackProvider,
    allowFallback: s.allowFallback,
    deliveryBufferDays: s.deliveryBufferDays,
    pickupDays: s.pickupDays,
    courierDeliveryDays: s.courierDeliveryDays,
    rateCard: s.rateCard,
    unserviceable: s.unserviceablePincodes.join(', '),
    couriers: s.manualCouriers.join('\n'),
});

/** FR-LOG-001 / FR-DEL-001: logistics provider, manual-mode rules and delivery estimate settings. */
export default function LogisticsPage() {
    const { token } = useAdminAuth();
    const [view, setView] = useState<LogisticsView | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(() => {
        if (!token) return;
        fetchLogistics(token)
            .then((v) => {
                setView(v);
                setDraft(toDraft(v.settings));
            })
            .catch((e) => setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) }));
    }, [token]);
    useEffect(load, [load]);

    if (!view || !draft) return notice ? <Notice notice={notice} /> : <p className="text-sm text-brand-muted">Loading…</p>;

    const setRule = (zone: ShippingZoneKey, patch: Partial<ZoneRateRule>) =>
        setDraft({ ...draft, rateCard: { ...draft.rateCard, [zone]: { ...draft.rateCard[zone], ...patch } } });
    const toggleDay = (field: 'pickupDays' | 'courierDeliveryDays', d: number) =>
        setDraft({ ...draft, [field]: draft[field].includes(d) ? draft[field].filter((x) => x !== d) : [...draft[field], d].sort() });

    const save = async () => {
        setBusy(true);
        setNotice(null);
        try {
            const { unserviceable, couriers, ...rest } = draft;
            const v = await updateLogisticsSettings(
                {
                    ...rest,
                    unserviceablePincodes: unserviceable.split(/[\s,]+/).map((p) => p.trim()).filter(Boolean),
                    manualCouriers: couriers.split('\n').map((c) => c.trim()).filter(Boolean),
                },
                token,
            );
            setView(v);
            setDraft(toDraft(v.settings));
            setNotice({ type: 'ok', msg: `Saved (rules version ${v.settings.version}). New delivery estimates use them at once; orders already placed keep their estimate.` });
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        } finally {
            setBusy(false);
        }
    };

    const test = async (code: string) => {
        try {
            const r = await testLogisticsProvider(code, token);
            setNotice({ type: r.ok ? 'ok' : 'err', msg: r.message });
        } catch (e) {
            setNotice({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        }
    };

    const manualOnly = view.providers.every((p) => p.mode === 'MANUAL');

    return (
        <div className="space-y-6">
            <div>
                <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-brand-ink">
                    <Truck className="h-6 w-6" /> Logistics
                </h1>
                <p className="mt-1 text-sm text-brand-muted">Courier connection, the internal shipping rules used in manual mode, and how delivery dates are estimated.</p>
            </div>

            <Notice notice={notice} />

            <Card className="space-y-3 p-5">
                <h2 className="text-sm font-bold text-brand-ink">Logistics provider</h2>
                {manualOnly && (
                    <div className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                        <Info className="mt-0.5 h-4 w-4 shrink-0" />
                        <p>
                            <strong>Manual mode: no courier is connected.</strong> Staff book each parcel with the courier, then enter the courier and the AWB from its receipt (WMS Dispatch, or the order&apos;s shipment in Orders &amp; Delivery). Nothing is booked automatically and no AWB is ever generated. Tracking is the status updates staff enter. A courier integration (Shiprocket, Delhivery, Blue Dart, DTDC, …) can be added once one is chosen; it will appear here with its credentials and a connection test.
                        </p>
                    </div>
                )}
                <ul className="divide-y divide-brand-border">
                    {view.providers.map((p) => (
                        <li key={p.code} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                            <span className="font-semibold text-brand-ink">{p.displayName}</span>
                            <Badge variant={p.isEnabled ? 'trust' : 'neutral'}>{p.isEnabled ? 'Enabled' : 'Disabled'}</Badge>
                            {draft.defaultProvider === p.code && <Badge variant="accent">Default</Badge>}
                            <span className="text-xs text-brand-muted">Can: {p.capabilities.map((c) => c.toLowerCase().replace(/_/g, ' ')).join(', ')}</span>
                            <Button size="sm" variant="outline" className="ml-auto" onClick={() => test(p.code)}>
                                Test connection
                            </Button>
                        </li>
                    ))}
                </ul>
                <label className="flex items-center gap-2 text-xs text-brand-ink">
                    <input type="checkbox" checked={draft.allowFallback} onChange={(e) => setDraft({ ...draft, allowFallback: e.target.checked })} />
                    If a connected courier does not answer, use the internal rules below (estimates are then marked as a fallback)
                </label>
                <p className="text-xs text-brand-muted">
                    Courier credentials are stored encrypted and never sent to the storefront or WMS.{' '}
                    {view.credentialsKeyConfigured ? 'The encryption key is set on the server.' : 'The server has no encryption key yet (LOGISTICS_CREDENTIALS_KEY), so no credentials can be saved; manual mode does not need any.'}
                </p>
            </Card>

            <Card className="space-y-4 p-5">
                <div>
                    <h2 className="text-sm font-bold text-brand-ink">Delivery estimates</h2>
                    <p className="text-xs text-brand-muted">
                        Dispatch day = the warehouse&apos;s next processing day (its working days, holidays and order cut-off, set under Warehouses) plus the longer of the warehouse&apos;s and the product&apos;s preparation time. Then the first pickup day, then transit counted in courier delivery days, then the buffer. Customers always see these as estimates.
                    </p>
                </div>
                <DayPicker label="Courier pickup days" days={draft.pickupDays} onToggle={(d) => toggleDay('pickupDays', d)} />
                <DayPicker label="Courier delivery days" days={draft.courierDeliveryDays} onToggle={(d) => toggleDay('courierDeliveryDays', d)} />
                <label className="block text-xs font-semibold text-brand-muted">
                    Buffer added to the end of the window (days)
                    <input
                        type="number"
                        min={0}
                        max={30}
                        value={draft.deliveryBufferDays}
                        onChange={(e) => setDraft({ ...draft, deliveryBufferDays: Math.trunc(Number(e.target.value)) })}
                        className="mt-1 block h-9 w-24 rounded-lg border border-brand-border px-2 text-sm text-brand-ink"
                    />
                </label>
            </Card>

            <Card className="space-y-3 p-5">
                <div>
                    <h2 className="text-sm font-bold text-brand-ink">Internal shipping rules (manual mode)</h2>
                    <p className="text-xs text-brand-muted">Zone is worked out from the warehouse and delivery PIN codes. Prices are per parcel, by 0.5 kg of chargeable weight. These are your own rules, not a courier&apos;s tariff.</p>
                </div>
                <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs">
                        <thead className="text-brand-muted">
                            <tr>
                                <th className="py-1">Zone</th>
                                <th>Served</th>
                                <th>Transit (days)</th>
                                <th>First 0.5 kg ₹</th>
                                <th>Each extra 0.5 kg ₹</th>
                                <th>COD</th>
                            </tr>
                        </thead>
                        <tbody>
                            {ZONES.map((z) => {
                                const r = draft.rateCard[z.key];
                                const num = 'h-8 w-20 rounded border border-brand-border px-2';
                                return (
                                    <tr key={z.key} className="border-t border-brand-border">
                                        <td className="py-2">
                                            <span className="font-semibold text-brand-ink">{z.label}</span>
                                            <span className="block text-brand-muted">{z.hint}</span>
                                        </td>
                                        <td><input type="checkbox" aria-label={`${z.label} served`} checked={r.serviceable} onChange={(e) => setRule(z.key, { serviceable: e.target.checked })} /></td>
                                        <td className="whitespace-nowrap">
                                            <input type="number" min={1} max={30} aria-label={`${z.label} minimum transit`} className={`${num} w-14`} value={r.transitDaysMin} onChange={(e) => setRule(z.key, { transitDaysMin: Math.trunc(Number(e.target.value)) })} /> to{' '}
                                            <input type="number" min={1} max={30} aria-label={`${z.label} maximum transit`} className={`${num} w-14`} value={r.transitDaysMax} onChange={(e) => setRule(z.key, { transitDaysMax: Math.trunc(Number(e.target.value)) })} />
                                        </td>
                                        <td><input type="number" min={0} step="0.01" aria-label={`${z.label} first slab price`} className={num} value={rupees(r.firstSlabCents)} onChange={(e) => setRule(z.key, { firstSlabCents: toCents(e.target.value) })} /></td>
                                        <td><input type="number" min={0} step="0.01" aria-label={`${z.label} extra slab price`} className={num} value={rupees(r.additionalSlabCents)} onChange={(e) => setRule(z.key, { additionalSlabCents: toCents(e.target.value) })} /></td>
                                        <td><input type="checkbox" aria-label={`${z.label} COD`} checked={r.codAvailable} onChange={(e) => setRule(z.key, { codAvailable: e.target.checked })} /></td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
                <div className="grid gap-4 md:grid-cols-2">
                    <label className="block text-xs font-semibold text-brand-muted">
                        PIN codes not served (full codes or prefixes, comma separated)
                        <textarea rows={3} value={draft.unserviceable} onChange={(e) => setDraft({ ...draft, unserviceable: e.target.value })} placeholder="e.g. 194101, 7441" className="mt-1 block w-full rounded-lg border border-brand-border p-2 font-mono text-sm text-brand-ink" />
                        <span className="font-normal">Army Postal Service PIN codes are never served.</span>
                    </label>
                    <label className="block text-xs font-semibold text-brand-muted">
                        Couriers staff can choose when entering an AWB (one per line)
                        <textarea rows={5} value={draft.couriers} onChange={(e) => setDraft({ ...draft, couriers: e.target.value })} className="mt-1 block w-full rounded-lg border border-brand-border p-2 text-sm text-brand-ink" />
                    </label>
                </div>
            </Card>

            <div className="flex items-center gap-3">
                <Button onClick={save} disabled={busy}>
                    Save logistics settings
                </Button>
                <span className="text-xs text-brand-muted">Rules version {view.settings.version}. Saving creates a new version; cached quotes from older rules are not used again.</span>
            </div>
        </div>
    );
}

function DayPicker({ label, days, onToggle }: { label: string; days: number[]; onToggle: (d: number) => void }) {
    return (
        <fieldset>
            <legend className="text-xs font-semibold text-brand-muted">{label}</legend>
            <div className="mt-1 flex flex-wrap gap-1">
                {DAYS.map((name, i) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={days.includes(i + 1)}
                        onClick={() => onToggle(i + 1)}
                        className={`h-8 w-12 rounded-lg border text-xs font-semibold ${days.includes(i + 1) ? 'border-brand-primary bg-brand-primary text-white' : 'border-brand-border bg-white text-brand-ink'}`}
                    >
                        {name}
                    </button>
                ))}
            </div>
        </fieldset>
    );
}
