'use client';

import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Gift,
  Landmark,
  Plus,
  Smartphone,
  Trash2,
} from 'lucide-react';
import {
  addCustomerPaymentMethod,
  deleteCustomerPaymentMethod,
  fetchCustomerPaymentMethods,
  issueCustomerGiftCard,
  redeemCustomerGiftCard,
  setDefaultCustomerPaymentMethod,
} from '@/lib/api-client';
import { useCurrency } from '@/context/CurrencyContext';
import {
  GiftCardWallet,
  PaymentMethodType,
  UserPaymentMethod,
} from '@/lib/types';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

export function ProfilePaymentsTab({
  token,
  methods,
  onChange,
}: {
  token: string;
  methods: UserPaymentMethod[];
  onChange: (next: UserPaymentMethod[]) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [type, setType] = useState<PaymentMethodType>('UPI');
  const [label, setLabel] = useState('');
  const [upiId, setUpiId] = useState('');
  const [cardBrand, setCardBrand] = useState('Visa');
  const [last4Input, setLast4Input] = useState('');
  const [expiryMonth, setExpiryMonth] = useState('08');
  const [expiryYear, setExpiryYear] = useState('2028');
  const [cardholderName, setCardholderName] = useState('');
  const [bankName, setBankName] = useState('HDFC Bank');
  const [isDefault, setIsDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const cleanLast4 = last4Input.replace(/\D/g, '').slice(-4);
      await addCustomerPaymentMethod(
        {
          type,
          label:
            label.trim() ||
            (type === 'UPI' ? `UPI (${upiId})` : type === 'CARD' ? `${cardBrand} ••${cleanLast4}` : bankName),
          cardBrand: type === 'CARD' ? cardBrand : undefined,
          last4: type === 'CARD' ? cleanLast4 : undefined,
          expiryMonth: type === 'CARD' ? Number(expiryMonth) : undefined,
          expiryYear: type === 'CARD' ? Number(expiryYear) : undefined,
          cardholderName: type === 'CARD' ? cardholderName : undefined,
          upiId: type === 'UPI' ? upiId : undefined,
          bankName: type === 'NETBANKING' ? bankName : undefined,
          isDefault,
        },
        token,
      );
      onChange(await fetchCustomerPaymentMethods(token));
      setShowForm(false);
      setLabel('');
      setUpiId('');
      setLast4Input('');
      setCardholderName('');
      setMsg('Payment option saved.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to save payment option');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-brand-ink">Saved Payment Options</h2>
          <p className="text-sm text-brand-muted">
            Store UPI handles, tokenized card last-4 digits, and preferred banks for Razorpay INR checkout.
          </p>
        </div>
        <Button size="sm" onClick={() => setShowForm(!showForm)}>
          <Plus className="h-4 w-4" />
          Add Payment Option
        </Button>
      </div>

      {msg && (
        <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-900">
          {msg}
        </p>
      )}

      {showForm && (
        <Card className="bg-brand-subtle p-5">
          <div className="flex flex-wrap gap-2">
            {(['UPI', 'CARD', 'NETBANKING'] as PaymentMethodType[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setType(t)}
                className={`rounded-lg border px-3.5 py-2 text-xs font-semibold ${
                  type === t
                    ? 'border-brand-primary bg-blue-50 text-brand-primary'
                    : 'border-brand-border bg-white text-brand-muted'
                }`}
              >
                {t === 'UPI' ? 'UPI ID' : t === 'CARD' ? 'Credit / Debit Card' : 'NetBanking'}
              </button>
            ))}
          </div>

          <form onSubmit={handleAdd} className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-brand-muted">Nickname / Label *</label>
              <input
                type="text"
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={
                  type === 'UPI'
                    ? 'e.g., Personal GPay UPI'
                    : type === 'CARD'
                      ? 'e.g., HDFC Millennia Credit Card'
                      : 'e.g., SBI Salary Account'
                }
                className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
              />
            </div>

            {type === 'UPI' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-brand-muted">UPI ID *</label>
                <input
                  type="text"
                  required
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  placeholder="yourname@okicici"
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                />
              </div>
            )}

            {type === 'CARD' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-brand-muted">Card Network *</label>
                  <select
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                  >
                    <option value="Visa">Visa</option>
                    <option value="Mastercard">Mastercard</option>
                    <option value="RuPay">RuPay</option>
                    <option value="American Express">American Express</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-muted">Last 4 Digits *</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    minLength={4}
                    pattern="\d{4}"
                    value={last4Input}
                    onChange={(e) => setLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="4242"
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-muted">Expiry (MM / YYYY) *</label>
                  <div className="mt-1 grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min={1}
                      max={12}
                      required
                      value={expiryMonth}
                      onChange={(e) => setExpiryMonth(e.target.value)}
                      className="h-10 rounded-lg border border-brand-border bg-white px-3 text-sm"
                    />
                    <input
                      type="number"
                      min={2025}
                      max={2045}
                      required
                      value={expiryYear}
                      onChange={(e) => setExpiryYear(e.target.value)}
                      className="h-10 rounded-lg border border-brand-border bg-white px-3 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-brand-muted">Name on Card</label>
                  <input
                    type="text"
                    value={cardholderName}
                    onChange={(e) => setCardholderName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                  />
                </div>
              </>
            )}

            {type === 'NETBANKING' && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-brand-muted">Preferred Bank *</label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                >
                  <option value="HDFC Bank">HDFC Bank</option>
                  <option value="ICICI Bank">ICICI Bank</option>
                  <option value="State Bank of India">State Bank of India</option>
                  <option value="Axis Bank">Axis Bank</option>
                  <option value="Kotak Mahindra Bank">Kotak Mahindra Bank</option>
                </select>
              </div>
            )}

            <label className="flex items-center gap-2 text-xs font-semibold text-brand-ink sm:col-span-2">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="h-4 w-4 accent-brand-primary"
              />
              Set as default payment method
            </label>

            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" disabled={busy}>
                Save Payment Option
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {methods.length === 0 && !showForm ? (
        <Card className="p-10 text-center">
          <CreditCard className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-brand-ink">No saved payment methods</p>
          <p className="mt-1 text-xs text-brand-muted">
            Save a UPI ID, tokenized card ending, or bank preference for quicker checkout.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {methods.map((m) => (
            <Card key={m.id} className="flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-brand-primary">
                    {m.type === 'UPI' ? (
                      <Smartphone className="h-5 w-5" />
                    ) : m.type === 'NETBANKING' ? (
                      <Landmark className="h-5 w-5" />
                    ) : (
                      <CreditCard className="h-5 w-5" />
                    )}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-brand-ink">{m.label}</p>
                    <p className="text-xs text-brand-muted">
                      {m.type === 'CARD'
                        ? `${m.cardBrand} ending in •••• ${m.last4} · Exp ${String(m.expiryMonth).padStart(2, '0')}/${m.expiryYear}`
                        : m.type === 'UPI'
                          ? `UPI: ${m.upiId}`
                          : `NetBanking: ${m.bankName}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteCustomerPaymentMethod(m.id, token);
                    onChange(await fetchCustomerPaymentMethods(token));
                  }}
                  aria-label={`Remove ${m.label}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 flex items-center justify-between">
                {m.isDefault ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Default Payment
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={async () => onChange(await setDefaultCustomerPaymentMethod(m.id, token))}
                    className="text-xs font-semibold text-brand-primary hover:underline"
                  >
                    Set as Default
                  </button>
                )}
                <Badge variant="neutral">{m.type}</Badge>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProfileGiftCardsTab({
  token,
  wallet,
  onChange,
}: {
  token: string;
  wallet: GiftCardWallet;
  onChange: (next: GiftCardWallet) => void;
}) {
  const { format } = useCurrency();
  const [redeemCode, setRedeemCode] = useState('');
  const [issueAmount, setIssueAmount] = useState(1000);
  const [issueNote, setIssueNote] = useState('');
  const [autoRedeem, setAutoRedeem] = useState(true);
  const [generatedGiftCode, setGeneratedGiftCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const next = await redeemCustomerGiftCard(redeemCode, token);
      onChange(next);
      setRedeemCode('');
      setMsg({ type: 'ok', text: 'Gift card redeemed to your Clickcart wallet!' });
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to redeem code' });
    } finally {
      setBusy(false);
    }
  };

  const handleIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setGeneratedGiftCode(null);
    try {
      const res = await issueCustomerGiftCard(
        { amountInr: issueAmount, note: issueNote || undefined, autoRedeem },
        token,
      );
      onChange({ totalBalanceCents: res.totalBalanceCents, cards: res.cards });
      setIssueNote('');
      if (!autoRedeem) {
        setGeneratedGiftCode(res.issuedCard.code);
        setMsg({
          type: 'ok',
          text: `Issued gift card ${res.issuedCard.code} (${format(res.issuedCard.balanceCents)}) ready to share or redeem.`,
        });
      } else {
        setMsg({
          type: 'ok',
          text: `Added ${format(res.issuedCard.balanceCents)} gift card (${res.issuedCard.code}) directly to your balance.`,
        });
      }
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'Unable to issue gift card' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-border bg-brand-subtle p-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-muted">
            Clickcart Gift Card Balance
          </p>
          <p className="tabular-nums mt-1 text-3xl font-extrabold text-brand-ink">
            {format(wallet.totalBalanceCents)}
          </p>
        </div>
        <Gift className="h-10 w-10 text-brand-primary" aria-hidden="true" />
      </div>

      {msg && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            msg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {msg.text}
        </div>
      )}

      {generatedGiftCode && (
        <Card className="flex items-center justify-between gap-3 border-blue-200 bg-blue-50 p-4">
          <div>
            <p className="text-xs font-bold text-blue-900">Shareable Gift Card Code</p>
            <p className="font-mono text-base font-extrabold text-brand-primary">{generatedGiftCode}</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigator.clipboard?.writeText(generatedGiftCode)}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Code
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-base font-bold text-brand-ink">Redeem a Gift Card</h3>
          <p className="mt-1 text-xs text-brand-muted">
            Enter a Clickcart e-gift card code to credit your wallet immediately.
          </p>
          <form onSubmit={handleRedeem} className="mt-4 space-y-3">
            <input
              type="text"
              required
              value={redeemCode}
              onChange={(e) => setRedeemCode(e.target.value.toUpperCase())}
              placeholder="e.g., CC-GIFT-AB12-XY34"
              className="h-11 w-full rounded-lg border border-brand-border px-3 font-mono text-sm uppercase"
            />
            <Button type="submit" disabled={busy} className="w-full">
              Redeem to Balance
            </Button>
          </form>
        </Card>

        <Card className="p-5">
          <h3 className="text-base font-bold text-brand-ink">Add or Send a Gift Card</h3>
          <p className="mt-1 text-xs text-brand-muted">
            Top up your wallet or generate a gift code for friends &amp; family.
          </p>
          <form onSubmit={handleIssue} className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {[500, 1000, 2500, 5000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setIssueAmount(amt)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    issueAmount === amt
                      ? 'border-brand-primary bg-blue-50 text-brand-primary'
                      : 'border-brand-border bg-white text-brand-ink'
                  }`}
                >
                  ₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
            <input
              type="number"
              min={100}
              max={50000}
              value={issueAmount}
              onChange={(e) => setIssueAmount(Number(e.target.value))}
              className="h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
            />
            <input
              type="text"
              value={issueNote}
              onChange={(e) => setIssueNote(e.target.value)}
              placeholder="Optional gift note (e.g., Festive Gift)"
              className="h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
            />
            <label className="flex items-center gap-2 text-xs font-medium text-brand-ink">
              <input
                type="checkbox"
                checked={autoRedeem}
                onChange={(e) => setAutoRedeem(e.target.checked)}
                className="h-4 w-4 accent-brand-primary"
              />
              Add directly to my wallet
            </label>
            <Button type="submit" variant="secondary" disabled={busy} className="w-full">
              {autoRedeem ? 'Add to My Gift Balance' : 'Generate Shareable Gift Card'}
            </Button>
          </form>
        </Card>
      </div>

      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider text-brand-muted">
          Your Redeemed Gift Cards ({wallet.cards.length})
        </h3>
        {wallet.cards.length === 0 ? (
          <Card className="mt-3 p-8 text-center text-sm text-brand-muted">
            No gift cards redeemed yet.
          </Card>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {wallet.cards.map((c) => (
              <Card key={c.id} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-brand-primary">{c.code}</span>
                  <Badge variant={c.isActive ? 'trust' : 'neutral'}>
                    {c.isActive ? 'Active' : 'Used'}
                  </Badge>
                </div>
                <p className="tabular-nums mt-2 text-lg font-extrabold text-brand-ink">
                  {format(c.balanceCents)}
                </p>
                <p className="mt-1 text-xs text-brand-muted">
                  {c.note || 'Clickcart Gift Card'} · Expires {new Date(c.expiresAt).toLocaleDateString('en-IN')}
                </p>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
