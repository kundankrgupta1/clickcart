'use client';

import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { dispatchTransfer, fetchTransfer, fetchTransfers, newKey, receiveTransfer } from '@/lib/api';
import { useAction, useLoad } from '@/lib/useLoad';
import { useWmsAuth } from '@/context/AuthContext';
import { can } from '@/lib/format';
import type { TransferDetail, TransferStatus, TransferSummary } from '@/lib/types';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, Field, Modal, PageHeader, SuccessNote, inputClass } from '@/components/ui/form';

const LABEL: Record<TransferStatus, string> = {
  REQUESTED: 'Awaiting approval',
  APPROVED: 'Approved: ready to dispatch',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  IN_TRANSIT: 'In transit',
  PARTIALLY_RECEIVED: 'Partly received',
  RECEIVED: 'Received',
  CLOSED: 'Closed',
};
const VARIANT: Record<TransferStatus, 'neutral' | 'trust' | 'warning' | 'danger' | 'accent'> = {
  REQUESTED: 'neutral',
  APPROVED: 'warning',
  REJECTED: 'neutral',
  CANCELLED: 'neutral',
  IN_TRANSIT: 'accent',
  PARTIALLY_RECEIVED: 'warning',
  RECEIVED: 'trust',
  CLOSED: 'neutral',
};
const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');

/** Transfers from or to this warehouse: dispatch at the source, receive at the destination. */
export default function TransfersPage() {
  const { me } = useWmsAuth();
  const list = useLoad((t) => fetchTransfers(t, { limit: 100 }), []);
  const [open, setOpen] = useState<{ kind: 'dispatch' | 'receive'; id: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const here = me?.warehouseId;

  return (
    <div>
      <PageHeader
        title="Stock transfers"
        subtitle="Transfers are requested and approved by head office. Dispatch the approved ones from here, and record what arrives."
      />
      <SuccessNote message={notice} />
      <ErrorNote message={list.error} />
      {list.loading && !list.data ? (
        <Skeleton className="h-48" />
      ) : !list.data?.items.length ? (
        <EmptyState title="No transfers for this warehouse" />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-brand-border bg-brand-subtle text-left text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="px-4 py-3">Transfer</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Dispatched</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {list.data.items.map((t: TransferSummary) => {
                const outbound = t.sourceWarehouse?.id === here;
                const canDispatch = outbound && t.status === 'APPROVED' && can(me?.role, 'DISPATCHER');
                const canReceive = !outbound && (t.status === 'IN_TRANSIT' || t.status === 'PARTIALLY_RECEIVED') && can(me?.role, 'INVENTORY');
                return (
                  <tr key={t.id}>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs font-bold">{t.transferNumber}</span>
                      <span className="block text-[11px] text-brand-muted">{outbound ? 'Outbound' : 'Inbound'} · {t.itemCount ?? 0} SKUs</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 font-mono text-xs">
                        {t.sourceWarehouse?.code} <ArrowRight className="h-3 w-3" aria-label="to" /> {t.destinationWarehouse?.code}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={VARIANT[t.status]}>{LABEL[t.status]}</Badge>
                      {t.hasDiscrepancy && <span className="ml-1 text-[11px] text-amber-700">discrepancy</span>}
                    </td>
                    <td className="px-4 py-3 text-xs text-brand-muted">
                      {when(t.dispatchedAt)}
                      {t.documentNumber && <span className="block">{t.documentType === 'TAX_INVOICE' ? 'Invoice' : 'Challan'} {t.documentNumber}</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canDispatch && <Button size="sm" onClick={() => setOpen({ kind: 'dispatch', id: t.id })}>Dispatch</Button>}
                      {canReceive && <Button size="sm" onClick={() => setOpen({ kind: 'receive', id: t.id })}>Receive</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {open && (
        <TransferDialog
          kind={open.kind}
          id={open.id}
          onClose={() => setOpen(null)}
          onDone={(msg) => {
            setOpen(null);
            setNotice(msg);
            void list.reload();
          }}
        />
      )}
    </div>
  );
}

function TransferDialog({ kind, id, onClose, onDone }: { kind: 'dispatch' | 'receive'; id: string; onClose: () => void; onDone: (m: string) => void }) {
  const detail = useLoad((t) => fetchTransfer(t, id), [id]);
  const t = detail.data;
  return (
    <Modal title={kind === 'dispatch' ? 'Dispatch transfer' : 'Receive transfer'} onClose={onClose}>
      <ErrorNote message={detail.error} />
      {!t ? <Skeleton className="h-32" /> : kind === 'dispatch' ? <DispatchForm t={t} onClose={onClose} onDone={onDone} /> : <ReceiveForm t={t} onClose={onClose} onDone={onDone} />}
    </Modal>
  );
}

function DispatchForm({ t, onClose, onDone }: { t: TransferDetail; onClose: () => void; onDone: (m: string) => void }) {
  const action = useAction();
  const [key] = useState(newKey);
  const [qty, setQty] = useState<Record<string, string>>(Object.fromEntries(t.items.map((i) => [i.variantId, String(i.requestedQty)])));
  const [docType, setDocType] = useState<'DELIVERY_CHALLAN' | 'TAX_INVOICE'>(t.currentTaxTreatment === 'DISTINCT_REGISTRATIONS' ? 'TAX_INVOICE' : 'DELIVERY_CHALLAN');
  const [docNo, setDocNo] = useState('');
  const [eway, setEway] = useState('');
  const [carrier, setCarrier] = useState('');
  const [ref, setRef] = useState('');
  const [ack, setAck] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const res = await action.run((tok) =>
          dispatchTransfer(
            tok,
            t.id,
            {
              items: t.items.map((i) => ({ variantId: i.variantId, quantity: Number(qty[i.variantId] || 0) })),
              documentType: docType,
              documentNumber: docNo.trim(),
              ewayBillNumber: eway.trim() || undefined,
              carrierName: carrier.trim() || undefined,
              carrierReference: ref.trim() || undefined,
              acknowledgeTaxNotDetermined: ack || undefined,
            },
            key,
          ),
        );
        if (res) onDone(`${t.transferNumber} dispatched to ${t.destinationWarehouse?.code}.`);
      }}
    >
      <ErrorNote message={action.error} />
      <p className="rounded-lg bg-amber-50 p-3 text-[11px] text-amber-900">
        Enter the number of the challan or invoice issued for this movement. This system does not create those documents or e-way bills.
        {t.currentTaxTreatment === 'DISTINCT_REGISTRATIONS' && ' The two warehouses are under different GST registrations: a tax invoice is required.'}
        {t.currentTaxTreatment === 'NOT_DETERMINED' && ' A warehouse has no GST registration linked, so the tax treatment is not determined.'}
      </p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-brand-muted">
            <th>SKU</th>
            <th>Approved</th>
            <th>Sending</th>
          </tr>
        </thead>
        <tbody>
          {t.items.map((i) => (
            <tr key={i.variantId} className="border-t border-brand-border">
              <td className="py-1.5"><span className="font-mono">{i.sku}</span> <span className="text-brand-muted">{i.title}</span></td>
              <td className="tabular-nums">{i.requestedQty}</td>
              <td>
                <input type="number" min={0} max={i.requestedQty} value={qty[i.variantId]} aria-label={`Sending ${i.sku}`}
                  onChange={(e) => setQty({ ...qty, [i.variantId]: e.target.value })} className="h-8 w-20 rounded border border-brand-border px-2" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Document" htmlFor="tr-doc">
          <select id="tr-doc" value={docType} onChange={(e) => setDocType(e.target.value as 'DELIVERY_CHALLAN' | 'TAX_INVOICE')} className={inputClass}>
            <option value="DELIVERY_CHALLAN">Delivery challan</option>
            <option value="TAX_INVOICE">Tax invoice</option>
          </select>
        </Field>
        <Field label="Document number" htmlFor="tr-docno">
          <input id="tr-docno" required maxLength={40} value={docNo} onChange={(e) => setDocNo(e.target.value)} className={inputClass} />
        </Field>
        <Field label="E-way bill no. (if generated)" htmlFor="tr-eway">
          <input id="tr-eway" inputMode="numeric" maxLength={14} value={eway} onChange={(e) => setEway(e.target.value)} className={inputClass} />
        </Field>
        <Field label="Carrier" htmlFor="tr-carrier">
          <input id="tr-carrier" maxLength={120} value={carrier} onChange={(e) => setCarrier(e.target.value)} className={inputClass} />
        </Field>
        <Field label="LR / vehicle no." htmlFor="tr-ref" className="col-span-2">
          <input id="tr-ref" maxLength={60} value={ref} onChange={(e) => setRef(e.target.value)} className={inputClass} />
        </Field>
      </div>
      {t.currentTaxTreatment === 'NOT_DETERMINED' && (
        <label className="flex items-start gap-2 text-xs">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5" />
          I confirm the documents for this movement were checked. My name is recorded on the transfer.
        </label>
      )}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={action.busy || !docNo.trim()}>{action.busy ? 'Saving...' : 'Confirm dispatch'}</Button>
      </div>
    </form>
  );
}

function ReceiveForm({ t, onClose, onDone }: { t: TransferDetail; onClose: () => void; onDone: (m: string) => void }) {
  const action = useAction();
  const [key] = useState(newKey);
  const open = t.items.filter((i) => i.outstandingQty > 0);
  const [vals, setVals] = useState<Record<string, { good: string; damaged: string }>>(
    Object.fromEntries(open.map((i) => [i.variantId, { good: String(i.outstandingQty), damaged: '0' }])),
  );
  const [note, setNote] = useState('');
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const res = await action.run((tok) =>
          receiveTransfer(
            tok,
            t.id,
            {
              items: open.map((i) => ({ variantId: i.variantId, receivedQty: Number(vals[i.variantId]?.good || 0), damagedQty: Number(vals[i.variantId]?.damaged || 0) })),
              note: note.trim() || undefined,
            },
            key,
          ),
        );
        if (res) onDone(`${t.transferNumber}: receipt recorded (${res.status === 'RECEIVED' ? 'complete' : 'more to come'}).`);
      }}
    >
      <ErrorNote message={action.error} />
      <p className="text-[11px] text-brand-muted">
        Count what arrived. Good units go on sale here; damaged units are kept as damaged stock. If some are missing, record what arrived;
        head office closes the transfer with the shortage.
      </p>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-brand-muted">
            <th>SKU</th>
            <th>Expected</th>
            <th>Good</th>
            <th>Damaged</th>
          </tr>
        </thead>
        <tbody>
          {open.map((i) => (
            <tr key={i.variantId} className="border-t border-brand-border">
              <td className="py-1.5"><span className="font-mono">{i.sku}</span> <span className="text-brand-muted">{i.title}</span></td>
              <td className="tabular-nums">{i.outstandingQty}</td>
              {(['good', 'damaged'] as const).map((k) => (
                <td key={k}>
                  <input type="number" min={0} max={i.outstandingQty} value={vals[i.variantId]?.[k]} aria-label={`${k} ${i.sku}`}
                    onChange={(e) => setVals({ ...vals, [i.variantId]: { ...vals[i.variantId], [k]: e.target.value } })}
                    className="h-8 w-20 rounded border border-brand-border px-2" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Field label="Note" htmlFor="tr-note">
        <input id="tr-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
      </Field>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={action.busy}>{action.busy ? 'Saving...' : 'Confirm receipt'}</Button>
      </div>
    </form>
  );
}
