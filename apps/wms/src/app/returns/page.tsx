'use client';

import { useState } from 'react';
import { fetchReturns, inspectReturn, WmsReturn } from '@/lib/api';
import { useAction, useLoad } from '@/lib/useLoad';
import { useWmsAuth } from '@/context/AuthContext';
import { attrText, can } from '@/lib/format';
import { Badge, Card, Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorNote, Field, Modal, PageHeader, SuccessNote, inputClass } from '@/components/ui/form';

const when = (s: string | null) => (s ? new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' }) : '—');

/** FR-RET-001: customer returns on their way back to this warehouse. Receive and check them here. */
export default function ReturnsPage() {
  const { me } = useWmsAuth();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const list = useLoad((t) => fetchReturns(t, search || undefined), [search]);
  const [open, setOpen] = useState<WmsReturn | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const allowed = can(me?.role, 'INVENTORY');

  return (
    <div>
      <PageHeader
        title="Returns"
        subtitle="Customer returns approved by head office and coming back here. When a parcel arrives, open it and count every unit: sellable, damaged or rejected."
      />
      <SuccessNote message={notice} />
      <ErrorNote message={list.error} />
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <input className={`${inputClass} max-w-sm`} placeholder="Return, order, customer or pickup AWB" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search returns" />
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {list.loading && !list.data ? (
        <Skeleton className="h-48" />
      ) : !list.data?.items.length ? (
        <EmptyState title="No returns expected" body="Approved returns for this warehouse appear here." />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-brand-border bg-brand-subtle text-left text-xs uppercase tracking-wide text-brand-muted">
              <tr>
                <th className="px-4 py-3">Return</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Pickup</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border">
              {list.data.items.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3">
                    <span className="font-mono text-xs font-bold">{r.returnNumber}</span>
                    <span className="block text-[11px] text-brand-muted">
                      {r.orderNumber} · {r.customerName}
                    </span>
                    <span className="mt-1 flex gap-1">
                      <Badge variant={r.resolution === 'REFUND' ? 'neutral' : 'accent'}>{r.resolution === 'REFUND' ? 'Refund' : 'Replacement'}</Badge>
                      <Badge variant="neutral">{r.reasonLabel}</Badge>
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {r.items.map((i) => (
                      <div key={i.id}>
                        {i.quantity} × {i.productTitle} <span className="font-mono text-brand-muted">{i.sku}</span>
                      </div>
                    ))}
                    {r.customerNote && <div className="mt-1 text-brand-muted">“{r.customerNote}”</div>}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {r.pickupAwbNumber ? (
                      <>
                        {r.pickupCourierName}
                        <span className="block font-mono">{r.pickupAwbNumber}</span>
                      </>
                    ) : (
                      <span className="text-brand-muted">Not booked yet</span>
                    )}
                    <span className="block text-[11px] text-brand-muted">asked {when(r.createdAt)}</span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    {allowed && (
                      <Button size="sm" onClick={() => setOpen(r)}>
                        Receive &amp; check
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {open && (
        <InspectModal
          r={open}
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

function InspectModal({ r, onClose, onDone }: { r: WmsReturn; onClose: () => void; onDone: (msg: string) => void }) {
  const action = useAction();
  const [counts, setCounts] = useState<Record<string, { restocked: number; damaged: number; rejected: number }>>(
    Object.fromEntries(r.items.map((i) => [i.id, { restocked: i.quantity, damaged: 0, rejected: 0 }])),
  );
  const [note, setNote] = useState('');
  const balanced = r.items.every((i) => counts[i.id].restocked + counts[i.id].damaged + counts[i.id].rejected === i.quantity);
  const anyRejected = r.items.some((i) => counts[i.id].rejected > 0);

  const save = async () => {
    const res = await action.run((t) => inspectReturn(t, r.id, { items: r.items.map((i) => ({ returnItemId: i.id, ...counts[i.id] })), note: note.trim() || undefined }));
    if (res) onDone(`${r.returnNumber} checked. Sellable units are back in stock; damaged units are in the damaged bucket.`);
  };

  return (
    <Modal title={`Receive ${r.returnNumber}`} onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-brand-muted">
          Count every unit. <strong>Sellable</strong>: goes back on the shelf. <strong>Damaged</strong>: accepted from the customer but not sellable.{' '}
          <strong>Rejected</strong>: not accepted (wrong item, used, missing parts). Rejected units do not enter stock.
        </p>
        {r.items.map((i) => {
          const c = counts[i.id];
          const sum = c.restocked + c.damaged + c.rejected;
          return (
            <div key={i.id} className="rounded-lg border border-brand-border p-3">
              <p className="text-sm font-semibold text-brand-ink">
                {i.productTitle} <span className="font-mono text-xs text-brand-muted">{i.sku}</span> · {i.quantity} unit(s)
              </p>
              {attrText(i.variantAttributes) && <p className="text-xs text-brand-muted">{attrText(i.variantAttributes)}</p>}
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['restocked', 'damaged', 'rejected'] as const).map((k) => (
                  <Field key={k} label={k === 'restocked' ? 'Sellable' : k === 'damaged' ? 'Damaged' : 'Rejected'} htmlFor={`${i.id}-${k}`}>
                    <input
                      id={`${i.id}-${k}`}
                      type="number"
                      min={0}
                      max={i.quantity}
                      className={inputClass}
                      value={c[k]}
                      onChange={(e) => setCounts({ ...counts, [i.id]: { ...c, [k]: Math.max(0, Number(e.target.value) || 0) } })}
                    />
                  </Field>
                ))}
              </div>
              {sum !== i.quantity && <p className="mt-1 text-xs text-red-700">These add up to {sum}; the return has {i.quantity}.</p>}
            </div>
          );
        })}
        <Field label={anyRejected ? 'Note (say why units were rejected; the customer sees it)' : 'Note (optional)'} htmlFor="insp-note">
          <input id="insp-note" className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
        </Field>
        <ErrorNote message={action.error} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={action.busy || !balanced || (anyRejected && note.trim().length < 3)} onClick={() => void save()}>
            {action.busy ? 'Saving…' : 'Save check'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
