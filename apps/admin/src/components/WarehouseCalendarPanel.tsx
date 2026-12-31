'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    addWarehouseHoliday,
    fetchWarehouseCalendar,
    fetchWarehouseHolidays,
    removeWarehouseHoliday,
    WarehouseHoliday,
} from '@/lib/api-client';
import { Warehouse } from '@/lib/types';
import { CalendarDays, Trash2, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';

const DAY = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hm = (t?: string) => (t ? t.slice(0, 5) : '');
const nice = (d: string | null) =>
    d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'No working day in the next 60 days';

/** Holidays and the "order placed now" preview for one warehouse (FR-WHS-001). */
export function WarehouseCalendarPanel({ warehouse, onClose }: { warehouse: Warehouse; onClose: () => void }) {
    const { token } = useAdminAuth();
    const [holidays, setHolidays] = useState<WarehouseHoliday[]>([]);
    const [preview, setPreview] = useState<{ processingStartDate: string | null; dispatchReadyDate: string | null } | null>(null);
    const [date, setDate] = useState('');
    const [reason, setReason] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const load = async () => {
        try {
            const [h, p] = await Promise.all([
                fetchWarehouseHolidays(warehouse.id, token),
                fetchWarehouseCalendar(warehouse.id, token),
            ]);
            setHolidays(h);
            setPreview(p);
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Unable to load the calendar');
        }
    };
    useEffect(() => {
        load();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [warehouse.id, token]);

    const add = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await addWarehouseHoliday(warehouse.id, { date, reason: reason.trim() }, token);
            setDate('');
            setReason('');
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not add the holiday');
        } finally {
            setBusy(false);
        }
    };

    const remove = async (h: WarehouseHoliday) => {
        setError(null);
        try {
            await removeWarehouseHoliday(warehouse.id, h.id, token);
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not remove the holiday');
        }
    };

    return (
        <Card className="p-6">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
                        <CalendarDays className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                        Calendar: {warehouse.code}
                    </h2>
                    <p className="mt-1 text-xs text-brand-muted">
                        {(warehouse.workingDays ?? []).map((d) => DAY[d]).join(', ') || 'No working days'} · {hm(warehouse.opensAt)}–{hm(warehouse.closesAt)} ·
                        cut-off {hm(warehouse.orderCutoff)} · preparation {warehouse.prepDays ?? 0} working day(s). Indian time.
                    </p>
                </div>
                <Button size="sm" variant="ghost" onClick={onClose} aria-label="Close calendar">
                    <X className="h-4 w-4" />
                </Button>
            </div>

            {preview && (
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="rounded-lg bg-brand-subtle px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase text-brand-muted">Order placed now starts processing</p>
                        <p className="text-sm font-bold text-brand-ink">{nice(preview.processingStartDate)}</p>
                    </div>
                    <div className="rounded-lg bg-brand-subtle px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase text-brand-muted">Ready for the courier</p>
                        <p className="text-sm font-bold text-brand-ink">{nice(preview.dispatchReadyDate)}</p>
                    </div>
                </div>
            )}

            {error && (
                <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                    {error}
                </p>
            )}

            <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
                <div>
                    <label htmlFor="hol-date" className="block text-xs font-semibold text-brand-muted">Closed on</label>
                    <input id="hol-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)}
                        className="mt-1 h-10 rounded-lg border border-brand-border px-3 text-sm" />
                </div>
                <div className="min-w-[200px] flex-1">
                    <label htmlFor="hol-reason" className="block text-xs font-semibold text-brand-muted">Reason</label>
                    <input id="hol-reason" required maxLength={120} value={reason} onChange={(e) => setReason(e.target.value)}
                        placeholder="e.g. Republic Day, stock-take" className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm" />
                </div>
                <Button type="submit" disabled={busy}>{busy ? 'Adding...' : 'Add holiday'}</Button>
            </form>

            <ul className="mt-4 divide-y divide-brand-border text-sm">
                {holidays.length === 0 && <li className="py-2 text-brand-muted">No holidays entered.</li>}
                {holidays.map((h) => (
                    <li key={h.id} className="flex items-center justify-between py-2">
                        <span>
                            <span className="font-semibold tabular-nums text-brand-ink">{nice(h.date)} {h.date.slice(0, 4)}</span>
                            <span className="ml-2 text-brand-muted">{h.reason}</span>
                        </span>
                        <Button size="sm" variant="ghost" onClick={() => remove(h)} aria-label={`Remove holiday ${h.date}`}>
                            <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                    </li>
                ))}
            </ul>
        </Card>
    );
}
