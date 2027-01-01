'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  cancelMyReturn,
  CustomerRefund,
  CustomerReturnsView,
  downloadMyCreditNote,
  fetchMyOrderReturns,
  fetchRefundBankAccount,
  RefundBankAccount,
  requestReturn,
  ReturnReasonCode,
  saveRefundBankAccount,
} from '@/lib/api-client';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { formatMoney } from '@/lib/currency';

const IST_DATE = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

const RETURN_STATUS: Record<string, string> = {
  REQUESTED: 'Requested: we will review it shortly',
  APPROVED: 'Approved: a courier pickup is being arranged',
  REJECTED: 'Not accepted',
  PICKUP_SCHEDULED: 'Pickup booked',
  INSPECTED: 'Received and checked: refund on its way',
  REPLACEMENT_UNAVAILABLE: 'Received: the replacement is out of stock, we will contact you',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const REFUND_STATUS: Record<CustomerRefund['status'], string> = {
  AWAITING_BANK_DETAILS: 'Add your bank account to receive it',
  READY: 'Being processed',
  SENDING: 'Being processed',
  PROCESSING: 'Sent to your bank',
  PROCESSED: 'Refunded',
  FAILED: 'Delayed: we are looking into it',
  CANCELLED: 'Withdrawn',
};

const input = 'h-10 w-full rounded-lg border border-brand-border px-3 text-sm';

/** FR-RET-001: returns and replacements, refunds and the COD refund bank account, on the customer's order page. */
export function OrderReturnsSection({ orderNumber, token, accountName }: { orderNumber: string; token: string; accountName: string | null }) {
  const [view, setView] = useState<CustomerReturnsView | null>(null);
  const [bank, setBank] = useState<RefundBankAccount | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState<{ shipmentId: string; resolution: 'REFUND' | 'REPLACE'; reason: ReturnReasonCode; note: string; qty: Record<string, number> } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setView(await fetchMyOrderReturns(orderNumber, token));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [orderNumber, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const needsBank = Boolean(view?.refunds.some((r) => r.method === 'BANK_TRANSFER' && r.status !== 'PROCESSED' && r.status !== 'CANCELLED'));
  useEffect(() => {
    if (view?.paymentProvider === 'COD') fetchRefundBankAccount(token).then(setBank).catch(() => setBank(null));
  }, [view?.paymentProvider, token]);

  if (!view) return error ? <p className="mt-8 text-sm text-red-700">{error}</p> : null;

  const openable = view.parcels.filter((p) => p.items.some((i) => (i.refund || i.replace) && i.maxQuantity > 0));
  const anyDelivered = view.parcels.some((p) => p.status === 'DELIVERED');
  if (!anyDelivered && view.returns.length === 0 && view.refunds.length === 0) return null;

  const parcel = form ? view.parcels.find((p) => p.shipmentId === form.shipmentId) : null;
  const allowed = (resolution: 'REFUND' | 'REPLACE') => parcel?.items.filter((i) => (resolution === 'REFUND' ? i.refund : i.replace) && i.maxQuantity > 0) ?? [];

  const start = (shipmentId: string) => {
    const p = view.parcels.find((x) => x.shipmentId === shipmentId)!;
    const resolution = p.items.some((i) => i.refund && i.maxQuantity > 0) ? 'REFUND' : 'REPLACE';
    setForm({ shipmentId, resolution, reason: 'DAMAGED', note: '', qty: {} });
    setMessage(null);
    setError(null);
  };

  const submit = async () => {
    if (!form) return;
    const lines = allowed(form.resolution);
    const items = lines.map((i) => ({ orderItemId: i.orderItemId, quantity: form.qty[i.orderItemId] ?? 0 })).filter((i) => i.quantity > 0);
    setBusy(true);
    setError(null);
    try {
      const r = await requestReturn(orderNumber, { shipmentId: form.shipmentId, resolution: form.resolution, reason: form.reason, note: form.note.trim() || undefined, items }, token);
      setForm(null);
      setMessage(`Request ${r.returnNumber} sent. We will arrange a free pickup once it is approved. Please keep the item in its original packaging.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mt-8 p-6">
      <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
        <RotateCcw className="h-4 w-4 text-brand-primary" aria-hidden="true" />
        Returns &amp; replacements
      </h2>
      {message && (
        <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {error}
        </p>
      )}

      {!form && (
        <div className="mt-3 space-y-2 text-sm">
          {openable.length === 0 ? (
            <p className="text-brand-muted">
              {anyDelivered ? 'Nothing in this order can be returned or replaced now.' : 'Returns open once your package is delivered.'}{' '}
              {view.parcels
                .flatMap((p) => p.items)
                .filter((i) => i.blocked)
                .slice(0, 1)
                .map((i) => i.blocked)}
            </p>
          ) : (
            openable.map((p) => {
              const ends = p.items.find((i) => i.windowEndsAt)?.windowEndsAt;
              return (
                <div key={p.shipmentId} className="flex flex-wrap items-center gap-3">
                  <Button size="sm" variant="outline" onClick={() => start(p.shipmentId)}>
                    Return or replace items from {p.kind === 'REPLACEMENT' ? 'the replacement' : 'package'} {p.shipmentNumber.split('-').pop()}
                  </Button>
                  {ends && <span className="text-xs text-brand-muted">Open until {IST_DATE.format(new Date(ends))}</span>}
                </div>
              );
            })
          )}
        </div>
      )}

      {form && parcel && (
        <div className="mt-4 space-y-4 rounded-xl border border-brand-border p-4 text-sm">
          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 text-xs font-semibold text-brand-muted">What would you like?</legend>
            {(['REFUND', 'REPLACE'] as const).map((r) => (
              <label key={r} className={`flex items-center gap-2 ${allowed(r).length ? '' : 'opacity-50'}`}>
                <input type="radio" name="resolution" disabled={!allowed(r).length} checked={form.resolution === r} onChange={() => setForm({ ...form, resolution: r, qty: {} })} />
                {r === 'REFUND' ? 'Return for a refund' : 'Replacement (same item)'}
              </label>
            ))}
          </fieldset>
          <ul className="space-y-2">
            {allowed(form.resolution).map((i) => (
              <li key={i.orderItemId} className="flex items-center gap-3">
                <select
                  className="h-10 rounded-lg border border-brand-border px-2"
                  value={form.qty[i.orderItemId] ?? 0}
                  onChange={(e) => setForm({ ...form, qty: { ...form.qty, [i.orderItemId]: Number(e.target.value) } })}
                  aria-label={`How many of ${i.productTitle}`}
                >
                  {Array.from({ length: i.maxQuantity + 1 }, (_, n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span>
                  {i.productTitle} <span className="text-xs text-brand-muted">({i.sku})</span>
                </span>
              </li>
            ))}
          </ul>
          <label className="block">
            <span className="text-xs font-semibold text-brand-muted">Reason</span>
            <select className={input} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value as ReturnReasonCode })}>
              {(Object.keys(view.reasons) as ReturnReasonCode[]).map((k) => (
                <option key={k} value={k}>
                  {view.reasons[k]}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-brand-muted">Tell us more (optional)</span>
            <textarea className="w-full rounded-lg border border-brand-border p-2.5 text-sm" rows={3} maxLength={1000} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <p className="text-xs text-brand-muted">
            Pickup is free. {form.resolution === 'REFUND' ? 'The refund is sent once the item reaches our warehouse and is checked.' : 'The replacement is sent once the item reaches our warehouse and is checked.'}
            {form.resolution === 'REFUND' && view.paymentProvider === 'COD' && ' As you paid cash on delivery, the refund goes to your bank account.'}
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !Object.values(form.qty).some((q) => q > 0)} onClick={() => void submit()}>
              {busy ? 'Sending…' : 'Send request'}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setForm(null)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {view.returns.length > 0 && (
        <ul className="mt-5 divide-y divide-brand-border border-t border-brand-border text-sm">
          {view.returns.map((r) => (
            <li key={r.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-brand-ink">
                  {r.returnNumber} · {r.resolution === 'REFUND' ? 'Return for refund' : 'Replacement'}
                </p>
                <Badge variant={r.status === 'COMPLETED' ? 'trust' : r.status === 'REJECTED' || r.status === 'CANCELLED' ? 'neutral' : 'accent'}>{RETURN_STATUS[r.status] ?? r.status}</Badge>
              </div>
              <p className="text-xs text-brand-muted">
                {r.items.map((i) => `${i.productTitle} × ${i.quantity}`).join(', ')} · {r.reasonLabel} · asked on {IST_DATE.format(new Date(r.createdAt))}
              </p>
              {r.rejectionReason && <p className="mt-1 text-xs text-brand-ink">Reason: {r.rejectionReason}</p>}
              {r.pickupAwbNumber && (
                <p className="mt-1 text-xs text-brand-muted">
                  Pickup by {r.pickupCourierName}, AWB <span className="font-mono">{r.pickupAwbNumber}</span>
                  {r.pickupTrackingUrl && (
                    <>
                      {' · '}
                      <a className="underline" href={r.pickupTrackingUrl} target="_blank" rel="noreferrer">
                        Track
                      </a>
                    </>
                  )}
                </p>
              )}
              {r.items.some((i) => i.rejectedQty > 0) && (
                <p className="mt-1 text-xs text-amber-800">
                  {r.items.reduce((a, i) => a + i.rejectedQty, 0)} item(s) could not be accepted at inspection{r.inspectionNote ? `: ${r.inspectionNote}` : '.'}
                </p>
              )}
              {r.replacement && <p className="mt-1 text-xs text-brand-muted">Your free replacement ships as package {r.replacement.shipmentNumber.split('-').pop()} (shown above).</p>}
              {r.status === 'REQUESTED' || r.status === 'APPROVED' ? (
                <button
                  type="button"
                  className="mt-1 text-xs font-semibold text-brand-primary underline"
                  onClick={() =>
                    void cancelMyReturn(orderNumber, r.id, token)
                      .then(load)
                      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
                  }
                >
                  Cancel this request
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {view.refunds.length > 0 && (
        <div className="mt-5 border-t border-brand-border pt-4">
          <h3 className="text-sm font-bold text-brand-ink">Refunds</h3>
          <ul className="mt-2 space-y-2 text-sm">
            {view.refunds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong className="tabular-nums">{formatMoney(r.amountCents)}</strong>{' '}
                  <span className="text-xs text-brand-muted">
                    {r.method === 'BANK_TRANSFER' ? 'to your bank account' : 'to your original payment method'}
                    {r.processedAt ? ` · ${IST_DATE.format(new Date(r.processedAt))}` : ''}
                    {r.bankReference ? ` · bank reference ${r.bankReference}` : ''}
                  </span>
                  {r.creditNoteId && (
                    <button
                      type="button"
                      className="ml-2 text-xs font-semibold text-brand-primary underline"
                      onClick={() => void downloadMyCreditNote(orderNumber, r.creditNoteId!, token).catch((e) => setError(e instanceof Error ? e.message : String(e)))}
                    >
                      Credit note
                    </button>
                  )}
                </span>
                <Badge variant={r.status === 'PROCESSED' ? 'trust' : r.status === 'AWAITING_BANK_DETAILS' ? 'warning' : 'accent'}>{REFUND_STATUS[r.status]}</Badge>
              </li>
            ))}
          </ul>
          {view.refunds.some((r) => r.method !== 'BANK_TRANSFER' && r.status === 'PROCESSING') && (
            <p className="mt-2 text-xs text-brand-muted">Banks usually take 5 to 7 working days to show a refund.</p>
          )}
        </div>
      )}

      {view.paymentProvider === 'COD' && (needsBank || bank) && <BankAccountForm token={token} bank={bank} accountName={accountName} onSaved={(b) => { setBank(b); void load(); }} />}
    </Card>
  );
}

function BankAccountForm({
  token,
  bank,
  accountName,
  onSaved,
}: {
  token: string;
  bank: RefundBankAccount | null;
  accountName: string | null;
  onSaved: (b: RefundBankAccount) => void;
}) {
  const [editing, setEditing] = useState(!bank);
  const [f, setF] = useState({ holderName: accountName ?? '', accountNumber: '', confirmAccountNumber: '', ifsc: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const b = await saveRefundBankAccount({ ...f, accountNumber: f.accountNumber.replace(/\s/g, ''), confirmAccountNumber: f.confirmAccountNumber.replace(/\s/g, ''), ifsc: f.ifsc.trim().toUpperCase() }, token);
      setEditing(false);
      onSaved(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 border-t border-brand-border pt-4 text-sm">
      <h3 className="text-sm font-bold text-brand-ink">Bank account for refunds</h3>
      {!editing && bank ? (
        <p className="mt-1 text-brand-muted">
          {bank.holderName} · A/c {bank.accountMasked} · IFSC {bank.ifsc}{' '}
          <button type="button" className="ml-2 text-xs font-semibold text-brand-primary underline" onClick={() => setEditing(true)}>
            Change
          </button>
        </p>
      ) : (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <p className="text-xs text-brand-muted sm:col-span-2">
            Cash on Delivery refunds are paid by bank transfer. The account holder&apos;s name must match the name on your ClickCart account
            {accountName ? ` (${accountName})` : ''}.
          </p>
          <label className="block sm:col-span-2">
            <span className="text-xs font-semibold text-brand-muted">Account holder name</span>
            <input className={input} autoComplete="name" value={f.holderName} onChange={(e) => setF({ ...f, holderName: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-brand-muted">Account number</span>
            <input className={`${input} font-mono`} inputMode="numeric" autoComplete="off" value={f.accountNumber} onChange={(e) => setF({ ...f, accountNumber: e.target.value })} />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-brand-muted">Re-enter account number</span>
            <input
              className={`${input} font-mono`}
              inputMode="numeric"
              autoComplete="off"
              onPaste={(e) => e.preventDefault()}
              value={f.confirmAccountNumber}
              onChange={(e) => setF({ ...f, confirmAccountNumber: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold text-brand-muted">IFSC</span>
            <input className={`${input} font-mono uppercase`} maxLength={11} value={f.ifsc} onChange={(e) => setF({ ...f, ifsc: e.target.value })} />
          </label>
          <div className="flex items-end gap-2">
            <Button size="sm" disabled={busy || !f.holderName.trim() || !f.accountNumber || !f.confirmAccountNumber || f.ifsc.trim().length !== 11} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save bank account'}
            </Button>
            {bank && (
              <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </div>
          {error && <p className="text-sm text-red-700 sm:col-span-2">{error}</p>}
        </div>
      )}
    </div>
  );
}
