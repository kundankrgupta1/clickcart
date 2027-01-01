'use client';

import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { WarehouseCalendarPanel } from '@/components/WarehouseCalendarPanel';
import { WarehouseTeamPanel } from '@/components/WarehouseTeamPanel';
import { useAdminAuth } from '@/context/AuthContext';
import {
    createWarehouse,
    deleteWarehouse,
    fetchCategories,
    fetchWarehouses,
    updateWarehouse,
    WarehouseInput,
} from '@/lib/api-client';
import { Category, Warehouse } from '@/lib/types';
import { ArrowLeftRight, Boxes, CalendarDays, MapPin, Pencil, Plus, Power, Trash2, Users, Warehouse as WarehouseIcon } from 'lucide-react';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';

const EMPTY_FORM = {
    name: '',
    code: '',
    addressLine: '',
    city: '',
    state: '',
    pincode: '',
    latitude: '',
    longitude: '',
    priority: '100',
    isActive: true,
    supportedCategories: [] as string[],
    opensAt: '09:00',
    closesAt: '19:00',
    orderCutoff: '14:00',
    workingDays: [1, 2, 3, 4, 5, 6] as number[],
    prepDays: '1',
    dailyCapacity: '',
    logisticsProviders: '',
};
const DAYS: Array<[number, string]> = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [7, 'Sun']];
const hm = (t?: string) => (t ? t.slice(0, 5) : '');
type FormState = typeof EMPTY_FORM;

const toForm = (w: Warehouse): FormState => ({
    name: w.name,
    code: w.code,
    addressLine: w.addressLine ?? '',
    city: w.city,
    state: w.state,
    pincode: w.pincode,
    latitude: w.latitude ?? '',
    longitude: w.longitude ?? '',
    priority: String(w.priority),
    isActive: w.isActive,
    supportedCategories: w.supportedCategories ?? [],
    opensAt: hm(w.opensAt) || '09:00',
    closesAt: hm(w.closesAt) || '19:00',
    orderCutoff: hm(w.orderCutoff) || '14:00',
    workingDays: w.workingDays ?? [1, 2, 3, 4, 5, 6],
    prepDays: String(w.prepDays ?? 1),
    dailyCapacity: w.dailyCapacity == null ? '' : String(w.dailyCapacity),
    logisticsProviders: (w.logisticsProviders ?? []).join(', '),
});

const toPayload = (f: FormState): WarehouseInput => ({
    name: f.name.trim(),
    code: f.code.trim().toUpperCase(),
    addressLine: f.addressLine.trim() || undefined,
    city: f.city.trim(),
    state: f.state.trim(),
    pincode: f.pincode.trim(),
    latitude: f.latitude === '' ? null : Number(f.latitude),
    longitude: f.longitude === '' ? null : Number(f.longitude),
    priority: Number(f.priority || 100),
    isActive: f.isActive,
    supportedCategories: f.supportedCategories,
    opensAt: f.opensAt,
    closesAt: f.closesAt,
    orderCutoff: f.orderCutoff,
    workingDays: f.workingDays,
    prepDays: Number(f.prepDays || 0),
    dailyCapacity: f.dailyCapacity === '' ? null : Number(f.dailyCapacity),
    logisticsProviders: f.logisticsProviders.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean),
});

export default function WarehousesPage() {
    const { token } = useAdminAuth();
    const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [loading, setLoading] = useState(true);
    const [editingId, setEditingId] = useState<string | 'new' | null>(null);
    const [form, setForm] = useState<FormState>(EMPTY_FORM);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
    const [teamFor, setTeamFor] = useState<string | null>(null);
    const [calendarFor, setCalendarFor] = useState<string | null>(null);

    const load = async () => {
        try {
            setWarehouses(await fetchWarehouses(token));
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Unable to load warehouses' });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        load();
        fetchCategories().then(setCategories).catch(() => setCategories([]));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Unknown';

    const startEdit = (w?: Warehouse) => {
        setNotice(null);
        setEditingId(w ? w.id : 'new');
        setForm(w ? toForm(w) : EMPTY_FORM);
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setNotice(null);
        try {
            const payload = toPayload(form);
            if (editingId === 'new') {
                await createWarehouse(payload, token);
                setNotice({ type: 'ok', msg: `Created warehouse ${payload.code}.` });
            } else if (editingId) {
                await updateWarehouse(editingId, payload, token);
                setNotice({ type: 'ok', msg: `Saved ${payload.code}.` });
            }
            setEditingId(null);
            await load();
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Save failed' });
        } finally {
            setSaving(false);
        }
    };

    const toggleActive = async (w: Warehouse) => {
        try {
            await updateWarehouse(w.id, { isActive: !w.isActive }, token);
            setNotice({
                type: 'ok',
                msg: `${w.code} ${w.isActive ? 'deactivated: orders will no longer route to it' : 'activated'}.`,
            });
            await load();
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Update failed' });
        }
    };

    const remove = async (w: Warehouse) => {
        if (!window.confirm(`Delete warehouse ${w.code}? This only works when it holds no stock and has no shipments.`)) {
            return;
        }
        try {
            await deleteWarehouse(w.id, token);
            setNotice({ type: 'ok', msg: `Deleted ${w.code}.` });
            await load();
        } catch (err) {
            setNotice({ type: 'err', msg: err instanceof Error ? err.message : 'Delete failed' });
        }
    };

    const field = (key: keyof FormState, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
        <div>
            <label htmlFor={`wh-${key}`} className="block text-xs font-semibold text-brand-muted">
                {label}
            </label>
            <input
                id={`wh-${key}`}
                value={form[key] as string}
                onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                {...props}
            />
        </div>
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">Warehouses</h1>
                </div>
                <div className="flex gap-2">
                    <Link
                        href="/stock-transfers"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-white p-3 text-sm font-semibold text-brand-ink hover:bg-brand-subtle"
                    >
                        <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                        Transfers
                    </Link>
                    <Link
                        href="/warehouse-stock"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-brand-border bg-white p-3 text-sm font-semibold text-brand-ink hover:bg-brand-subtle"
                    >
                        <Boxes className="h-4 w-4" aria-hidden="true" />
                        View stock
                    </Link>
                    <Button onClick={() => startEdit()}>
                        <Plus className="h-4 w-4" />
                        Add warehouse
                    </Button>
                </div>
            </div>

            {notice && (
                <div
                    role={notice.type === 'err' ? 'alert' : 'status'}
                    className={`rounded-xl border px-4 py-3 text-sm font-medium ${notice.type === 'ok'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-800'
                        }`}
                >
                    {notice.msg}
                </div>
            )}

            {editingId && (
                <Card className="p-6">
                    <form onSubmit={submit} className="space-y-4">
                        <h2 className="text-base font-bold text-brand-ink">
                            {editingId === 'new' ? 'New warehouse' : `Edit ${form.code}`}
                        </h2>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                            {field('name', 'Name *', { required: true, maxLength: 120 })}
                            {field('code', 'Code * (e.g. HYD-01)', { required: true, pattern: '[A-Za-z0-9-]{2,24}', maxLength: 24 })}
                            {field('pincode', 'PIN code *', { required: true, inputMode: 'numeric', pattern: '[1-9][0-9]{5}', maxLength: 6 })}
                            {field('city', 'City *', { required: true, maxLength: 100 })}
                            {field('state', 'State *', { required: true, maxLength: 100 })}
                            {field('priority', 'Priority (lower = preferred)', { type: 'number', min: 0, max: 10000 })}
                            <div className="sm:col-span-3">{field('addressLine', 'Address', { maxLength: 255 })}</div>
                            {field('latitude', 'Latitude (optional)', { type: 'number', step: 'any', min: -90, max: 90 })}
                            {field('longitude', 'Longitude (optional)', { type: 'number', step: 'any', min: -180, max: 180 })}
                            <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-brand-ink">
                                <input
                                    type="checkbox"
                                    checked={form.isActive}
                                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                                    className="h-4 w-4 accent-brand-primary"
                                />
                                Active (receives orders)
                            </label>
                        </div>

                        <fieldset className="rounded-xl border border-brand-border p-4">
                            <legend className="px-1 text-xs font-semibold text-brand-muted">Hours and order cut-off (Indian time)</legend>
                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                                {field('opensAt', 'Opens', { type: 'time', required: true })}
                                {field('closesAt', 'Closes', { type: 'time', required: true })}
                                {field('orderCutoff', 'Order cut-off', { type: 'time', required: true })}
                                {field('prepDays', 'Preparation (working days)', { type: 'number', min: 0, max: 30, required: true })}
                                {field('dailyCapacity', 'Shipments per day (optional)', { type: 'number', min: 1 })}
                            </div>
                            <div className="mt-3 flex flex-wrap items-center gap-2" role="group" aria-label="Working days">
                                <span className="text-xs font-semibold text-brand-muted">Working days</span>
                                {DAYS.map(([d, label]) => {
                                    const on = form.workingDays.includes(d);
                                    return (
                                        <label key={d} className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium ${on ? 'border-brand-primary bg-blue-50 text-brand-ink' : 'border-brand-border text-brand-muted'}`}>
                                            <input
                                                type="checkbox"
                                                checked={on}
                                                onChange={() => setForm({ ...form, workingDays: on ? form.workingDays.filter((x) => x !== d) : [...form.workingDays, d].sort() })}
                                                className="h-3.5 w-3.5 accent-brand-primary"
                                            />
                                            {label}
                                        </label>
                                    );
                                })}
                            </div>
                            <p className="mt-2 text-xs text-brand-muted">
                                Orders placed before the cut-off on a working day start processing that day; later orders start on the next working day.
                                Holidays are set from the warehouse card.
                            </p>
                            <div className="mt-3">{field('logisticsProviders', 'Logistics providers (codes, comma-separated; empty = any)', { maxLength: 400 })}</div>
                        </fieldset>

                        <fieldset>
                            <legend className="text-xs font-semibold text-brand-muted">
                                Categories this warehouse fulfils (none selected = all categories)
                            </legend>
                            <div className="mt-2 flex flex-wrap gap-2">
                                {categories.map((c) => {
                                    const on = form.supportedCategories.includes(c.id);
                                    return (
                                        <label
                                            key={c.id}
                                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${on ? 'border-brand-primary bg-blue-50 text-brand-ink' : 'border-brand-border text-brand-muted'
                                                }`}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={on}
                                                onChange={() =>
                                                    setForm({
                                                        ...form,
                                                        supportedCategories: on
                                                            ? form.supportedCategories.filter((id) => id !== c.id)
                                                            : [...form.supportedCategories, c.id],
                                                    })
                                                }
                                                className="h-3.5 w-3.5 accent-brand-primary"
                                            />
                                            {c.name}
                                        </label>
                                    );
                                })}
                            </div>
                        </fieldset>

                        <div className="flex justify-end gap-2">
                            <Button type="button" variant="outline" onClick={() => setEditingId(null)}>
                                Cancel
                            </Button>
                            <Button type="submit" disabled={saving}>
                                {saving ? 'Saving...' : 'Save warehouse'}
                            </Button>
                        </div>
                    </form>
                </Card>
            )}

            {calendarFor && warehouses.some((w) => w.id === calendarFor) && (
                <WarehouseCalendarPanel warehouse={warehouses.find((w) => w.id === calendarFor)!} onClose={() => setCalendarFor(null)} />
            )}

            {teamFor && warehouses.some((w) => w.id === teamFor) && (
                <WarehouseTeamPanel
                    warehouse={warehouses.find((w) => w.id === teamFor)!}
                    onClose={() => setTeamFor(null)}
                />
            )}

            {loading ? (
                <p className="text-sm text-brand-muted">Loading warehouses...</p>
            ) : warehouses.length === 0 ? (
                <Card className="p-10 text-center text-sm text-brand-muted">
                    No warehouses yet. Add one to start routing orders by PIN code.
                </Card>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {warehouses.map((w) => (
                        <Card key={w.id} className={`p-5 ${w.isActive ? '' : 'opacity-70'}`}>
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <p className="flex items-center gap-2 text-base font-bold text-brand-ink">
                                        <WarehouseIcon className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                                        {w.name}
                                    </p>
                                    <p className="mt-0.5 flex items-center gap-1 text-xs text-brand-muted">
                                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                                        {w.city}, {w.state} · <span className="tabular-nums">{w.pincode}</span>
                                    </p>
                                </div>
                                <div className="flex flex-col items-end gap-1">
                                    <span className="font-mono text-xs font-bold text-brand-ink">{w.code}</span>
                                    <Badge variant={w.isActive ? 'trust' : 'neutral'}>{w.isActive ? 'Active' : 'Inactive'}</Badge>
                                    {w.canDispatch === false && <Badge variant="danger">Cannot dispatch</Badge>}
                                </div>
                            </div>

                            <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
                                {[
                                    ['Priority', w.priority],
                                    ['SKUs', w.stats?.skuCount ?? 0],
                                    ['On hand', w.stats?.stockQty ?? 0],
                                    ['Reserved', w.stats?.reservedQty ?? 0],
                                    ['Damaged', w.stats?.damagedQty ?? 0],
                                    ['Quarantine', w.stats?.quarantinedQty ?? 0],
                                    ['Inbound', w.stats?.inTransitQty ?? 0],
                                    ['GST', w.gstRegistrationId ? 'Linked' : 'None'],
                                ].map(([label, value]) => (
                                    <div key={label as string} className="rounded-lg bg-brand-subtle px-2 py-2">
                                        <dt className="text-[10px] font-semibold uppercase text-brand-muted">{label}</dt>
                                        <dd className="tabular-nums text-sm font-bold text-brand-ink">{value}</dd>
                                    </div>
                                ))}
                            </dl>

                            {w.canDispatch === false && w.dispatchBlockReason && (
                                <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
                                    {w.dispatchBlockReason} Its stock is not offered on the storefront until then.
                                </p>
                            )}

                            <p className="mt-3 text-xs text-brand-muted">
                                {(w.workingDays ?? []).map((d) => DAYS[d - 1]?.[1]).join(' ')} · {hm(w.opensAt)}–{hm(w.closesAt)} · cut-off {hm(w.orderCutoff)} · prep {w.prepDays ?? 0}d
                                {w.stateCode ? '' : ' · state not recognised for GST'}
                            </p>
                            <p className="mt-1 text-xs text-brand-muted">
                                Fulfils:{' '}
                                {w.supportedCategories?.length
                                    ? w.supportedCategories.map(categoryName).join(', ')
                                    : 'all categories'}
                            </p>

                            <div className="mt-4 flex flex-wrap gap-2">
                                <Button size="sm" variant="outline" onClick={() => startEdit(w)}>
                                    <Pencil className="h-3.5 w-3.5" />
                                    Edit
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setTeamFor(w.id);
                                        window.scrollTo({ top: 0, behavior: "smooth" });
                                    }}
                                >
                                    <Users className="h-3.5 w-3.5" />
                                    Team
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                        setCalendarFor(w.id);
                                        window.scrollTo({ top: 0, behavior: 'smooth' });
                                    }}
                                >
                                    <CalendarDays className="h-3.5 w-3.5" />
                                    Calendar
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => toggleActive(w)}>
                                    <Power className="h-3.5 w-3.5" />
                                    {w.isActive ? 'Deactivate' : 'Activate'}
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => remove(w)} aria-label={`Delete ${w.code}`}>
                                    <Trash2 className="h-3.5 w-3.5" />
                                    Delete
                                </Button>
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
