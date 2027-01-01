'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, ClipboardCheck, Hand, Package, Printer, Truck } from 'lucide-react';
import { dispatchShipment, fetchShipment, markPicked, openInvoicePdf, packShipment, startPicking } from '@/lib/api';
import { useAction, useLoad } from '@/lib/useLoad';
import { useWmsAuth } from '@/context/AuthContext';
import { attrText, can, fmtDate, fmtDateTime, STATUS_LABEL, STATUS_VARIANT } from '@/lib/format';
import type { ShipmentDetail } from '@/lib/types';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { ErrorNote, Field, Modal, SuccessNote, inputClass } from '@/components/ui/form';

const COURIERS = ['Delhivery', 'Blue Dart', 'DTDC', 'Ekart', 'Xpressbees', 'Ecom Express', 'Shadowfax', 'India Post'];
const BOXES = ['Polybag (S)', 'Polybag (L)', 'BOX-S (20x15x10)', 'BOX-M (30x25x10)', 'BOX-L (40x30x20)', 'BOX-XL (50x40x30)'];

export default function ShipmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, token } = useWmsAuth();
  const [invoiceError, setInvoiceError] = useState<string | null>(null);
  const { data, error, setData } = useLoad((t) => fetchShipment(t, id), [id]);
  const action = useAction();
  const [done, setDone] = useState<string | null>(null);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [modal, setModal] = useState<'pack' | 'dispatch' | null>(null);

  const apply = async (fn: (t: string) => Promise<ShipmentDetail>, message: string) => {
    setDone(null);
    const next = await action.run(fn);
    if (next) {
      setData(next);
      setDone(message);
      setModal(null);
    }
  };

  if (error) return <ErrorNote message={error} />;
  if (!data) return <Skeleton className="h-96" />;

  const s = data;
  const addr = s.order.shippingAddress;
  const allChecked = s.items.every((i) => checked[i.id]);
  const picking = s.shipmentStatus === 'PENDING' || s.shipmentStatus === 'PICKING';
  // The invoice is issued when the parcel leaves (FR-INVC-001); before that there is none to print.
  const dispatched = !['PENDING', 'PICKING', 'PICKED', 'PACKED', 'CANCELLED'].includes(s.shipmentStatus);

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href="/orders" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-muted hover:text-brand-ink">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to queue
        </Link>
        <div className="flex flex-wrap gap-2">
          {dispatched && (can(me?.role, 'DISPATCHER') || can(me?.role, 'PACKER')) && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setInvoiceError(null);
                openInvoicePdf(token, s.id).catch((e) => setInvoiceError(e instanceof Error ? e.message : String(e)));
              }}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print tax invoice
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Print packing slip
          </Button>
        </div>
      </div>

      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold text-brand-ink">{s.shipmentNumber}</h1>
        <Badge variant={STATUS_VARIANT[s.shipmentStatus]}>{STATUS_LABEL[s.shipmentStatus]}</Badge>
        {s.parcelsInOrder > 1 && (
          <Badge variant="neutral">
            1 of {s.parcelsInOrder} parcels in order {s.order.orderNumber}
          </Badge>
        )}
      </div>

      <div className="no-print space-y-3">
        <ErrorNote message={action.error} />
        <ErrorNote message={invoiceError} />
        <SuccessNote message={done} />
      </div>

      {/* --------------------------------------------------------- next step */}
      <Card className="no-print my-4 p-4">
        <NextStep
          s={s}
          role={me?.role}
          busy={action.busy}
          allChecked={allChecked}
          onStart={() => apply((t) => startPicking(t, s.id), 'Picking started. Tick each line as you pick it.')}
          onPicked={() => apply((t) => markPicked(t, s.id), 'Marked as picked. The parcel moved to packing.')}
          onPack={() => setModal('pack')}
          onDispatch={() => setModal('dispatch')}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* --------------------------------------------------------- lines */}
        <Card className="print-area p-4 lg:col-span-2">
          <PrintHeader s={s} warehouse={me ? `${me.warehouseName}, ${me.warehouseCity}` : ''} />
          <h2 className="no-print mb-3 text-sm font-bold text-brand-ink">
            Items ({s.items.reduce((n, i) => n + i.quantity, 0)} units) — walk order by shelf
          </h2>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-brand-border text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                {picking && <th className="no-print w-10 py-2" aria-label="Picked" />}
                <th className="py-2 pr-3 font-semibold">Shelf</th>
                <th className="py-2 pr-3 font-semibold">SKU / item</th>
                <th className="py-2 text-right font-semibold">Qty</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {s.items.map((i) => (
                <tr key={i.id} className={checked[i.id] && picking ? 'bg-emerald-50/60' : ''}>
                  {picking && (
                    <td className="no-print py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`Picked ${i.sku}`}
                        checked={!!checked[i.id]}
                        onChange={(e) => setChecked((c) => ({ ...c, [i.id]: e.target.checked }))}
                        className="h-4 w-4 accent-emerald-600"
                      />
                    </td>
                  )}
                  <td className="py-2.5 pr-3 font-mono text-xs font-bold">{i.shelfLocation ?? '—'}</td>
                  <td className="py-2.5 pr-3">
                    <span className="block font-mono text-xs text-brand-muted">{i.sku}</span>
                    <span className="block font-medium text-brand-ink">{i.productTitle}</span>
                    {attrText(i.variantAttributes) && (
                      <span className="text-[11px] text-brand-muted">{attrText(i.variantAttributes)}</span>
                    )}
                  </td>
                  <td className="py-2.5 text-right text-base font-extrabold tabular-nums">× {i.quantity}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="only-print mt-6 text-[10px]">
            Packed at {me?.warehouseName}. Please check the package seal on delivery.
          </p>
        </Card>

        {/* --------------------------------------------------------- side */}
        <div className="no-print space-y-4">
          <Card className="p-4">
            <h2 className="mb-2 text-sm font-bold text-brand-ink">Ship to</h2>
            <Address addr={addr} />
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <dt className="text-brand-muted">Order</dt>
              <dd className="font-semibold">{s.order.orderNumber}</dd>
              <dt className="text-brand-muted">Placed</dt>
              <dd>{fmtDateTime(s.order.createdAt)}</dd>
              <dt className="text-brand-muted">Delivery promise</dt>
              <dd>{s.estimatedDeliveryLabel ?? fmtDate(s.estimatedDeliveryDate)}</dd>
              <dt className="text-brand-muted">Est. weight</dt>
              <dd>{Number(s.chargeableWeightKg).toFixed(2)} kg</dd>
            </dl>
          </Card>

          <Card className="p-4">
            <h2 className="mb-2 text-sm font-bold text-brand-ink">Work log</h2>
            <ul className="space-y-2 text-xs">
              <LogLine label="Picked" who={s.pickedBy} at={s.pickedAt} />
              <LogLine
                label="Packed"
                who={s.packedBy}
                at={s.packedAt}
                extra={
                  s.packageWeightGrams
                    ? `${(s.packageWeightGrams / 1000).toFixed(2)} kg${s.boxSize ? ` · ${s.boxSize}` : ''}`
                    : undefined
                }
              />
              <LogLine
                label="Dispatched"
                who={s.dispatchedBy}
                at={s.dispatchedAt}
                extra={s.awbNumber ? `${s.courierName} · AWB ${s.awbNumber}` : undefined}
              />
            </ul>
          </Card>

          {s.trackingEvents.length > 0 && (
            <Card className="p-4">
              <h2 className="mb-2 text-sm font-bold text-brand-ink">History</h2>
              <ol className="space-y-2 text-xs">
                {[...s.trackingEvents].reverse().map((e, idx) => (
                  <li key={idx} className="border-l-2 border-brand-border pl-3">
                    <span className="font-semibold">{STATUS_LABEL[e.status] ?? e.status}</span>
                    <span className="text-brand-muted"> · {fmtDateTime(e.at)}</span>
                    {(e.note || e.actorName) && (
                      <span className="block text-brand-muted">
                        {e.note}
                        {e.actorName ? ` — ${e.actorName}` : ''}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      </div>

      {modal === 'pack' && (
        <PackModal
          busy={action.busy}
          error={action.error}
          estimateKg={Number(s.chargeableWeightKg)}
          onClose={() => setModal(null)}
          onSubmit={(body) => apply((t) => packShipment(t, s.id, body), 'Packed. Print the slip and move it to the dispatch area.')}
        />
      )}
      {modal === 'dispatch' && (
        <DispatchModal
          busy={action.busy}
          error={action.error}
          onClose={() => setModal(null)}
          onSubmit={(body) =>
            apply((t) => dispatchShipment(t, s.id, body), `Handed to ${body.courierName}. Stock has been deducted.`)
          }
        />
      )}
    </div>
  );
}

function NextStep({
  s,
  role,
  busy,
  allChecked,
  onStart,
  onPicked,
  onPack,
  onDispatch,
}: {
  s: ShipmentDetail;
  role: Parameters<typeof can>[0];
  busy: boolean;
  allChecked: boolean;
  onStart: () => void;
  onPicked: () => void;
  onPack: () => void;
  onDispatch: () => void;
}) {
  const noRole = (who: string) => (
    <p className="text-sm text-brand-muted">Waiting for a {who}. Your role cannot do this step.</p>
  );
  switch (s.shipmentStatus) {
    case 'PENDING':
      if (!can(role, 'PICKER')) return noRole('picker');
      return (
        <Row icon={Hand} text="Ready to pick. Start picking to claim this parcel.">
          <Button onClick={onStart} disabled={busy}>
            Start picking
          </Button>
        </Row>
      );
    case 'PICKING':
      if (!can(role, 'PICKER')) return noRole('picker');
      return (
        <Row icon={ClipboardCheck} text={allChecked ? 'All lines ticked.' : 'Tick every line as you take it from the shelf.'}>
          <Button onClick={onPicked} disabled={busy || !allChecked}>
            Mark all picked
          </Button>
        </Row>
      );
    case 'PICKED':
      if (!can(role, 'PACKER')) return noRole('packer');
      return (
        <Row icon={Package} text="Picked. Check the items, pack, weigh and print the slip.">
          <Button onClick={onPack} disabled={busy}>
            Pack parcel
          </Button>
        </Row>
      );
    case 'PACKED':
      if (!can(role, 'DISPATCHER')) return noRole('dispatcher');
      return (
        <Row icon={Truck} text="Packed. Hand it to the courier and record the AWB.">
          <Button onClick={onDispatch} disabled={busy}>
            Dispatch to courier
          </Button>
        </Row>
      );
    case 'CANCELLED':
      return <p className="text-sm text-brand-muted">This parcel was cancelled. Put any picked items back on their shelves.</p>;
    default:
      return (
        <Row icon={CheckCircle2} text={`Left the warehouse${s.awbNumber ? ` with ${s.courierName} (AWB ${s.awbNumber})` : ''}.`}>
          {s.trackingUrl && (
            <a href={s.trackingUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold text-brand-primary hover:underline">
              Courier tracking
            </a>
          )}
        </Row>
      );
  }
}

function Row({ icon: Icon, text, children }: { icon: typeof Hand; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-2 text-sm text-brand-ink">
        <Icon className="h-5 w-5 text-brand-primary" aria-hidden="true" />
        {text}
      </p>
      {children}
    </div>
  );
}

function Address({ addr }: { addr: ShipmentDetail['order']['shippingAddress'] }) {
  return (
    <address className="text-sm not-italic leading-relaxed text-brand-ink">
      <strong>{addr.fullName}</strong>
      <br />
      {addr.addressLine1}
      {addr.addressLine2 ? (
        <>
          <br />
          {addr.addressLine2}
        </>
      ) : null}
      <br />
      {addr.city}, {addr.stateProvince} {addr.postalCode}
      <br />
      Phone: {addr.phone}
    </address>
  );
}

function PrintHeader({ s, warehouse }: { s: ShipmentDetail; warehouse: string }) {
  return (
    <div className="only-print mb-4 border-b border-black pb-3">
      <div className="flex justify-between">
        <div>
          <p className="text-lg font-bold">Packing slip — {s.shipmentNumber}</p>
          <p className="text-xs">
            Order {s.order.orderNumber} · {fmtDate(s.order.createdAt)}
            {s.parcelsInOrder > 1 ? ` · parcel of ${s.parcelsInOrder}` : ''}
          </p>
          <p className="text-xs">From: Clickcart, {warehouse}</p>
          {s.awbNumber && (
            <p className="text-xs">
              {s.courierName} · AWB {s.awbNumber}
            </p>
          )}
        </div>
        <div className="text-right text-xs">
          <p className="font-bold">Ship to</p>
          <Address addr={s.order.shippingAddress} />
        </div>
      </div>
    </div>
  );
}

function LogLine({ label, who, at, extra }: { label: string; who: string | null; at: string | null; extra?: string }) {
  return (
    <li className="flex justify-between gap-2">
      <span className="text-brand-muted">{label}</span>
      <span className="text-right">
        {at ? (
          <>
            <span className="font-semibold">{who ?? '—'}</span> · {fmtDateTime(at)}
            {extra && <span className="block text-brand-muted">{extra}</span>}
          </>
        ) : (
          '—'
        )}
      </span>
    </li>
  );
}

function PackModal({
  busy,
  error,
  estimateKg,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string | null;
  estimateKg: number;
  onClose: () => void;
  onSubmit: (body: { packageWeightGrams: number; boxSize?: string }) => void;
}) {
  const [grams, setGrams] = useState(estimateKg > 0 ? String(Math.round(estimateKg * 1000)) : '');
  const [box, setBox] = useState(BOXES[3]);
  return (
    <Modal title="Pack parcel" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ packageWeightGrams: Number(grams), boxSize: box || undefined });
        }}
      >
        <ErrorNote message={error} />
        <Field label="Weighed package (grams)" htmlFor="grams" hint={`System estimate: ${(estimateKg * 1000).toFixed(0)} g`}>
          <input
            id="grams"
            type="number"
            min={1}
            max={200000}
            required
            value={grams}
            onChange={(e) => setGrams(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Box / packaging" htmlFor="box">
          <select id="box" value={box} onChange={(e) => setBox(e.target.value)} className={inputClass}>
            {BOXES.map((b) => (
              <option key={b}>{b}</option>
            ))}
          </select>
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !grams}>
            {busy ? 'Saving...' : 'Mark packed'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DispatchModal({
  busy,
  error,
  onClose,
  onSubmit,
}: {
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (body: { courierName: string; awbNumber: string; trackingUrl?: string }) => void;
}) {
  const [courier, setCourier] = useState(COURIERS[0]);
  const [awb, setAwb] = useState('');
  const [url, setUrl] = useState('');
  return (
    <Modal title="Dispatch to courier" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit({ courierName: courier.trim(), awbNumber: awb.trim(), trackingUrl: url.trim() || undefined });
        }}
      >
        <ErrorNote message={error} />
        <Field label="Courier" htmlFor="courier">
          <input
            id="courier"
            list="couriers"
            required
            value={courier}
            onChange={(e) => setCourier(e.target.value)}
            className={inputClass}
          />
          <datalist id="couriers">
            {COURIERS.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="AWB / tracking number" htmlFor="awb" hint="Scan or type the number on the courier label">
          <input
            id="awb"
            required
            autoFocus
            pattern="[A-Za-z0-9\-]{4,60}"
            value={awb}
            onChange={(e) => setAwb(e.target.value)}
            className={`${inputClass} font-mono`}
          />
        </Field>
        <Field label="Tracking link (optional)" htmlFor="url">
          <input
            id="url"
            type="url"
            placeholder="https://"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            className={inputClass}
          />
        </Field>
        <p className="text-[11px] text-brand-muted">
          Confirming removes these units from on-hand stock and tells the customer the parcel has shipped.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !awb.trim() || !courier.trim()}>
            {busy ? 'Dispatching...' : 'Confirm handover'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
