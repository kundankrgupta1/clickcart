'use client';

import { Button } from '@/components/ui/button';
import { setShipmentCourier, setShipmentStatus } from '@/lib/api-client';
import { OrderShipment } from '@/lib/types';
import React, { useState } from 'react';

const NEXT: Array<{ value: 'PICKED_UP' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'RTO'; label: string }> = [
    { value: 'PICKED_UP', label: 'Picked up by courier' },
    { value: 'IN_TRANSIT', label: 'In transit' },
    { value: 'OUT_FOR_DELIVERY', label: 'Out for delivery' },
    { value: 'DELIVERED', label: 'Delivered' },
    { value: 'RTO', label: 'Returned to origin (RTO)' },
];
const STAGE = ['PENDING', 'PICKING', 'PICKED', 'PACKED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED'];

/**
 * FR-LOG-001 manual mode for one parcel: enter the courier and AWB from the courier's receipt,
 * then record status updates read from the courier's tracking. Nothing is booked or generated.
 */
export function ShipmentLogisticsPanel({
    shipment,
    couriers,
    token,
    onChanged,
}: {
    shipment: OrderShipment;
    couriers: string[];
    token: string | null;
    onChanged: (msg: { type: 'ok' | 'err'; msg: string }) => void;
}) {
    const [courierName, setCourierName] = useState(shipment.courierName && couriers.includes(shipment.courierName) ? shipment.courierName : '');
    const [otherCourier, setOtherCourier] = useState(shipment.courierName && !couriers.includes(shipment.courierName) && !/^Standard delivery/.test(shipment.courierName) ? shipment.courierName : '');
    const [awb, setAwb] = useState(shipment.awbNumber ?? '');
    const [trackingUrl, setTrackingUrl] = useState(shipment.trackingUrl ?? '');
    const [status, setStatus] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const done = ['DELIVERED', 'RTO', 'CANCELLED'].includes(shipment.shipmentStatus);
    const stage = STAGE.indexOf(shipment.shipmentStatus);
    const options = NEXT.filter((o) => o.value === 'RTO' || STAGE.indexOf(o.value) > stage);
    const courier = courierName === '__other' ? otherCourier.trim() : courierName;

    const run = async (fn: () => Promise<unknown>, ok: string) => {
        setBusy(true);
        try {
            await fn();
            onChanged({ type: 'ok', msg: ok });
        } catch (e) {
            onChanged({ type: 'err', msg: e instanceof Error ? e.message : String(e) });
        } finally {
            setBusy(false);
        }
    };

    if (shipment.shipmentStatus === 'CANCELLED') return null;
    return (
        <div className="mt-3 space-y-2 border-t border-brand-border pt-3">
            <p className="text-[11px] font-semibold uppercase text-brand-muted">
                Courier (manual){shipment.awbSource === 'MANUAL_ENTRY' ? ' · AWB typed in from the courier receipt' : ''}
            </p>
            <div className="grid grid-cols-2 gap-2">
                <select aria-label={`Courier for ${shipment.shipmentNumber}`} value={courierName} onChange={(e) => setCourierName(e.target.value)} className="h-8 rounded border border-brand-border bg-white px-2">
                    <option value="">Courier…</option>
                    {couriers.map((c) => (
                        <option key={c}>{c}</option>
                    ))}
                    <option value="__other">Other…</option>
                </select>
                {courierName === '__other' ? (
                    <input aria-label="Courier name" placeholder="Courier name" value={otherCourier} onChange={(e) => setOtherCourier(e.target.value)} className="h-8 rounded border border-brand-border px-2" />
                ) : (
                    <span />
                )}
                <input aria-label={`AWB for ${shipment.shipmentNumber}`} placeholder="AWB from the courier receipt" value={awb} onChange={(e) => setAwb(e.target.value.trim())} className="h-8 rounded border border-brand-border px-2 font-mono" />
                <input aria-label="Courier tracking link" placeholder="Tracking link (https://…, optional)" value={trackingUrl} onChange={(e) => setTrackingUrl(e.target.value.trim())} className="h-8 rounded border border-brand-border px-2" />
            </div>
            <Button
                size="sm"
                variant="outline"
                disabled={busy || done || !courier || awb.length < 4}
                onClick={() =>
                    run(
                        () => setShipmentCourier(shipment.id, { courierName: courier, awbNumber: awb, ...(trackingUrl ? { trackingUrl } : {}) }, token),
                        `${shipment.shipmentNumber}: courier ${courier}, AWB ${awb} saved.`,
                    )
                }
            >
                {shipment.awbNumber ? 'Correct courier / AWB' : 'Save courier and AWB'}
            </Button>
            {!done && (
                <div className="flex flex-wrap items-center gap-2">
                    <select aria-label={`Status for ${shipment.shipmentNumber}`} value={status} onChange={(e) => setStatus(e.target.value)} className="h-8 rounded border border-brand-border bg-white px-2">
                        <option value="">Update status from the courier tracking…</option>
                        {options.map((o) => (
                            <option key={o.value} value={o.value} disabled={!shipment.awbNumber}>
                                {o.label}
                            </option>
                        ))}
                    </select>
                    <input aria-label="Status note" placeholder="Note or location (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="h-8 flex-1 rounded border border-brand-border px-2" />
                    <Button
                        size="sm"
                        disabled={busy || !status || !shipment.awbNumber}
                        onClick={() =>
                            run(
                                () => setShipmentStatus(shipment.id, { status: status as (typeof NEXT)[number]['value'], ...(note ? { note } : {}) }, token),
                                `${shipment.shipmentNumber}: ${status.replace(/_/g, ' ').toLowerCase()}.`,
                            )
                        }
                    >
                        Update
                    </Button>
                    {!shipment.awbNumber && <span className="text-brand-muted">Save the courier and AWB first.</span>}
                </div>
            )}
        </div>
    );
}
