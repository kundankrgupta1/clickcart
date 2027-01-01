'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Lock, ShieldCheck } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import { useAuth } from '@/context/AuthContext';
import {
  createCheckoutOrder,
  fetchCustomerAddresses,
  fetchGstStates,
  verifyOrderPayment,
} from '@/lib/api-client';
import { CouponField, QuoteSummary, useCartQuote, useCouponCode } from '@/components/checkout/CartQuote';
import { UserAddress } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { PINCODE_REGEX, usePincode } from '@/context/PincodeContext';
import { ShipmentPreview } from '@/components/delivery/ShipmentPreview';
import { useCartDeliveryEstimate } from '@/components/delivery/useCartDeliveryEstimate';
import { openRazorpayCheckout, PaymentDismissedError } from '@/lib/razorpay';

type PendingPayment = Awaited<ReturnType<typeof createCheckoutOrder>>;

function CheckoutContent() {
  const router = useRouter();
  const { items, subtotalCents, clearCart } = useCart();
  const { format } = useCurrency();
  const { user, token } = useAuth();
  const { pincode: savedPincode, setPincode: saveGlobalPincode } = usePincode();

  const [savedAddresses, setSavedAddresses] = useState<UserAddress[]>([]);
  const [email, setEmail] = useState(user?.email || '');
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateProvince, setStateProvince] = useState('');
  const [postalCode, setPostalCode] = useState(savedPincode ?? '');
  const [countryCode, setCountryCode] = useState('IN');
  // FR-INVC-001: optional GSTIN for a business (B2B) tax invoice.
  const [b2b, setB2b] = useState(false);
  const [buyerGstin, setBuyerGstin] = useState('');
  const [buyerBusinessName, setBuyerBusinessName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Order already placed (stock reserved) but not yet paid: "Pay" reopens payment for it.
  const [pending, setPending] = useState<PendingPayment | null>(null);
  /** One key per checkout attempt: a retry after a network error returns the same order. */
  const checkoutKey = useRef<string | null>(null);

  const applySavedAddress = (addr: UserAddress) => {
    setFullName(addr.fullName);
    setPhone(addr.phone);
    setAddressLine1(addr.addressLine2 ? `${addr.addressLine1}, ${addr.addressLine2}` : addr.addressLine1);
    setCity(addr.city);
    setStateProvince(addr.stateProvince);
    setPostalCode(addr.postalCode || savedPincode || '');
    setCountryCode(addr.countryCode || 'IN');
  };

  useEffect(() => {
    if (!token) return;
    fetchCustomerAddresses(token)
      .then((list) => {
        setSavedAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) {
          applySavedAddress(def);
        }
      })
      .catch(() => {});
  }, [token]);

  // Prefill from the global PIN once it loads from storage.
  useEffect(() => {
    if (savedPincode && !postalCode) setPostalCode(savedPincode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedPincode]);

  const pinValid = PINCODE_REGEX.test(postalCode.trim());
  const delivery = useCartDeliveryEstimate(items, pinValid ? postalCode.trim() : null);
  const deliverable = Boolean(delivery.estimate?.deliverable);

  // Keep the header badge / product pages in step with the address being shipped to.
  useEffect(() => {
    if (pinValid && postalCode.trim() !== savedPincode) saveGlobalPincode(postalCode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinValid, postalCode]);

  const shippingCents = deliverable ? delivery.estimate!.shippingChargeCents : null;

  // FR-PAY-008: Cash on Delivery only when every product allows it and the courier collects cash at this PIN.
  const codAvailable = deliverable && Boolean(delivery.estimate?.codAvailable);
  const [payMethod, setPayMethod] = useState<'ONLINE' | 'COD'>('ONLINE');
  useEffect(() => {
    if (!codAvailable && payMethod === 'COD') setPayMethod('ONLINE');
  }, [codAvailable, payMethod]);
  const isCod = payMethod === 'COD' && !pending;

  // States with their GST codes: the delivery state decides CGST and SGST or IGST.
  const [states, setStates] = useState<Array<{ code: string; name: string }>>([]);
  useEffect(() => {
    fetchGstStates().then(setStates).catch(() => setStates([]));
  }, []);
  const stateKnown = !states.length || states.some((s) => s.name === stateProvince);

  // Priced by the server (master §10): offers, coupon and shipping. Listed prices include GST.
  const [couponCode, setCouponCode] = useCouponCode();
  const priced = useCartQuote(items, { couponCode, postalCode: pinValid ? postalCode.trim() : null, stateProvince, token });
  const quote = priced.quote;
  const couponBlocked = quote?.coupon.status === 'REJECTED';
  const totalCents = quote ? quote.totals.totalCents : subtotalCents + (shippingCents ?? 0);

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    if (!pinValid) {
      setError('Enter a valid 6-digit PIN code for delivery.');
      return;
    }
    if (!deliverable) {
      setError(delivery.estimate?.message || 'Some items cannot be delivered to this PIN code.');
      return;
    }
    if (!pending && couponBlocked) {
      setError('Remove the coupon that cannot be used, or enter another one.');
      return;
    }
    if (!pending && b2b) {
      const g = gstinProblem(buyerGstin);
      if (g) {
        setError(g);
        return;
      }
      if (buyerBusinessName.trim().length < 2) {
        setError('Enter the business name registered with this GSTIN.');
        return;
      }
    }
    if (!pending && !stateKnown) {
      setError('Choose your state from the list.');
      return;
    }

    setSubmitting(true);
    setError(null);

    if (!pending && !checkoutKey.current) {
      checkoutKey.current =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    }

    try {
      const placed =
        pending ??
        (await createCheckoutOrder(
          {
            customerEmail: email,
            customerName: fullName,
            shippingAddress: {
              fullName,
              phone,
              addressLine1,
              city,
              stateProvince,
              postalCode: postalCode.trim(),
              countryCode,
            },
            paymentProvider: isCod ? 'COD' : 'RAZORPAY',
            currency: 'INR',
            items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
            couponCode: quote?.coupon.status === 'APPLIED' ? quote.coupon.code : undefined,
            ...(b2b ? { buyerGstin: buyerGstin.trim().toUpperCase(), buyerBusinessName: buyerBusinessName.trim() } : {}),
            // The server refuses the order if its total differs from what the customer reviewed.
            expectedTotalCents: quote?.totals.totalCents,
          },
          token,
          checkoutKey.current ?? undefined,
        ).catch((err) => {
          // A network failure may have reached the server: keep the key so a retry replays it.
          // Any answer from the server (a refusal) means a new attempt gets a new key.
          if (!(err instanceof TypeError)) checkoutKey.current = null;
          throw err;
        }));
      const { order, paymentIntent } = placed;
      if (!paymentIntent) {
        // Cash on Delivery (nothing to pay now), or a retried checkout whose order is already paid or closed: show it.
        clearCart();
        router.push(`/orders/${order.orderNumber}`);
        return;
      }
      setPending(placed);
      const p = paymentIntent.clientPayload;

      const proof =
        paymentIntent.mode === 'live'
          ? await openRazorpayCheckout({
              keyId: String(p.keyId),
              razorpayOrderId: String(p.razorpayOrderId),
              amount: Number(p.amount),
              currency: String(p.currency),
              orderNumber: order.orderNumber,
              customer: { name: fullName, email, phone },
            })
          : // Sandbox (test environments only; the API refuses this in production).
            { sandboxVerified: 'true', razorpayOrderId: String(p.razorpayOrderId) };

      await verifyOrderPayment(order.orderNumber, { ...proof }, token);

      clearCart();
      router.push(`/orders/${order.orderNumber}`);
    } catch (err) {
      if (err instanceof PaymentDismissedError) {
        setError('Payment was not completed. Your items are held for 30 minutes: press Pay to try again.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to complete checkout.');
        // Prices or offers may have changed: show the current total.
        if (!pending) priced.refresh();
      }
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-border pb-5">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-brand-ink">
            Express Checkout
          </h1>
          <p className="mt-1 text-sm text-brand-muted">
            Frictionless INR checkout with Razorpay (UPI, Cards, NetBanking &amp; Wallets) and live courier tracking.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <Lock className="h-4 w-4" aria-hidden="true" />
          TLS 1.3 Encrypted Razorpay Checkout
        </span>
      </div>

      {error && (
        <div role="alert" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </div>
      )}

      <form onSubmit={handleCheckout} className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Card className="p-6">
            <h2 className="text-base font-bold text-brand-ink">1. Contact &amp; Delivery Address</h2>
            {savedAddresses.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {savedAddresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => applySavedAddress(addr)}
                    className="rounded-lg border border-brand-border bg-brand-subtle px-3 py-1.5 text-left text-xs font-medium text-brand-ink hover:border-brand-primary hover:bg-blue-50"
                  >
                    <span className="font-bold">{addr.label}</span>
                    {addr.isDefault ? ' (Default)' : ''} · {addr.city}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="chk-email" className="block text-xs font-semibold text-brand-muted">
                  Email for order tracking updates *
                </label>
                <input
                  id="chk-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-name" className="block text-xs font-semibold text-brand-muted">
                  Full name *
                </label>
                <input
                  id="chk-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-phone" className="block text-xs font-semibold text-brand-muted">
                  Mobile Number *
                </label>
                <input
                  id="chk-phone"
                  type="tel"
                  required
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="chk-addr" className="block text-xs font-semibold text-brand-muted">
                  Street address / House No. *
                </label>
                <input
                  id="chk-addr"
                  type="text"
                  required
                  autoComplete="street-address"
                  value={addressLine1}
                  onChange={(e) => setAddressLine1(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-city" className="block text-xs font-semibold text-brand-muted">
                  City *
                </label>
                <input
                  id="chk-city"
                  type="text"
                  required
                  autoComplete="address-level2"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-state" className="block text-xs font-semibold text-brand-muted">
                  State *
                </label>
                {states.length ? (
                  <select
                    id="chk-state"
                    required
                    autoComplete="address-level1"
                    value={stateKnown ? stateProvince : ''}
                    aria-invalid={!stateKnown}
                    onChange={(e) => setStateProvince(e.target.value)}
                    className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                  >
                    <option value="">{stateProvince && !stateKnown ? `Choose (saved: ${stateProvince})` : 'Choose your state'}</option>
                    {states.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="chk-state"
                    type="text"
                    required
                    autoComplete="address-level1"
                    value={stateProvince}
                    onChange={(e) => setStateProvince(e.target.value)}
                    className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                  />
                )}
              </div>
              <div>
                <label htmlFor="chk-zip" className="block text-xs font-semibold text-brand-muted">
                  PIN Code *
                </label>
                <input
                  id="chk-zip"
                  type="text"
                  inputMode="numeric"
                  required
                  pattern="[1-9][0-9]{5}"
                  maxLength={6}
                  autoComplete="postal-code"
                  value={postalCode}
                  aria-invalid={postalCode.length > 0 && !pinValid}
                  aria-describedby="chk-zip-hint"
                  onChange={(e) => setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="tabular-nums mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
                <p id="chk-zip-hint" className="mt-1 text-[11px] text-brand-muted">
                  Used to route your order to the nearest warehouse.
                </p>
              </div>
              <div>
                <label htmlFor="chk-country" className="block text-xs font-semibold text-brand-muted">
                  Country *
                </label>
                <select
                  id="chk-country"
                  autoComplete="country"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                >
                  <option value="IN">India</option>
                </select>
              </div>
            </div>

            <div className="mt-5 rounded-lg border border-brand-border p-4">
              <label className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
                <input type="checkbox" checked={b2b} disabled={!!pending} onChange={(e) => setB2b(e.target.checked)} />
                I need a GST invoice for my business
              </label>
              <p className="mt-1 text-[11px] text-brand-muted">
                Optional. Your GSTIN is printed on the tax invoice so your business can claim input tax credit. It cannot be added after
                the order is placed.
              </p>
              {b2b && (
                <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="chk-gstin" className="block text-xs font-semibold text-brand-muted">
                      GSTIN *
                    </label>
                    <input
                      id="chk-gstin"
                      type="text"
                      maxLength={15}
                      value={buyerGstin}
                      disabled={!!pending}
                      aria-invalid={buyerGstin.length === 15 && !!gstinProblem(buyerGstin)}
                      onChange={(e) => setBuyerGstin(e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 15))}
                      placeholder="22AAAAA0000A1Z5"
                      className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 font-mono text-sm uppercase"
                    />
                    {buyerGstin.length === 15 && gstinProblem(buyerGstin) && (
                      <p className="mt-1 text-[11px] text-red-700">{gstinProblem(buyerGstin)}</p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="chk-bizname" className="block text-xs font-semibold text-brand-muted">
                      Registered business name *
                    </label>
                    <input
                      id="chk-bizname"
                      type="text"
                      maxLength={200}
                      value={buyerBusinessName}
                      disabled={!!pending}
                      onChange={(e) => setBuyerBusinessName(e.target.value)}
                      autoComplete="organization"
                      className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                    />
                  </div>
                </div>
              )}
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
              <CreditCard className="h-4 w-4 text-brand-primary" aria-hidden="true" />
              2. Payment
            </h2>
            <fieldset className="mt-4 space-y-3" disabled={Boolean(pending)}>
              <legend className="sr-only">Payment method</legend>
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${payMethod === 'ONLINE' ? 'border-brand-primary bg-blue-50/50 ring-1 ring-brand-primary' : 'border-brand-border'}`}
              >
                <input
                  type="radio"
                  name="provider"
                  checked={payMethod === 'ONLINE'}
                  onChange={() => setPayMethod('ONLINE')}
                  className="mt-1 accent-brand-primary"
                />
                <span>
                  <span className="block text-sm font-bold text-brand-ink">Pay online (Razorpay)</span>
                  <span className="text-xs text-brand-muted">Pay instantly in INR (₹) via UPI, Credit/Debit Cards, NetBanking, or Wallets.</span>
                </span>
              </label>
              <label
                className={`flex items-start gap-3 rounded-xl border p-4 ${!codAvailable ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${payMethod === 'COD' ? 'border-brand-primary bg-blue-50/50 ring-1 ring-brand-primary' : 'border-brand-border'}`}
              >
                <input
                  type="radio"
                  name="provider"
                  checked={payMethod === 'COD'}
                  disabled={!codAvailable}
                  onChange={() => setPayMethod('COD')}
                  className="mt-1 accent-brand-primary"
                />
                <span>
                  <span className="block text-sm font-bold text-brand-ink">Cash on Delivery</span>
                  <span className="text-xs text-brand-muted">
                    {codAvailable
                      ? 'Pay the courier in cash when your order arrives. Refunds on COD orders are paid to your bank account.'
                      : !pinValid || !deliverable
                        ? 'Enter a PIN code we deliver to, to see if Cash on Delivery is available.'
                        : 'Not available for this order: one or more items, or this PIN code, do not allow Cash on Delivery.'}
                  </span>
                </span>
              </label>
            </fieldset>
          </Card>
        </div>

        <div className="lg:col-span-5">
          <Card className="bg-brand-subtle p-6">
            <h2 className="text-base font-bold text-brand-ink">Order Review ({items.length})</h2>
            <ul className="mt-4 divide-y divide-brand-border text-sm">
              {items.map((item) => (
                <li key={item.variantId} className="flex justify-between py-2.5">
                  <div>
                    <p className="font-semibold text-brand-ink">
                      {item.productTitle} × {item.quantity}
                    </p>
                    <p className="text-xs text-brand-muted">{item.sku}</p>
                  </div>
                  {(() => {
                    const q = quote?.items.find((x) => x.variantId === item.variantId);
                    if (!q || q.discountCents === 0) {
                      return <span className="tabular-nums font-semibold text-brand-ink">{format(item.unitPriceCents * item.quantity)}</span>;
                    }
                    return (
                      <span className="tabular-nums text-right">
                        <span className="block font-semibold text-brand-ink">{format(q.netCents)}</span>
                        <span className="block text-xs text-slate-400 line-through">{format(q.grossCents)}</span>
                      </span>
                    );
                  })()}
                </li>
              ))}
            </ul>

            <div className="mt-4 border-t border-brand-border pt-4">
              <h3 className="mb-2 text-sm font-bold text-brand-ink">Delivery</h3>
              {pinValid ? (
                <ShipmentPreview {...delivery} />
              ) : (
                <p className="text-xs text-brand-muted">Enter your PIN code to see delivery dates.</p>
              )}
            </div>

            <div className="mt-4 space-y-4 border-t border-brand-border pt-4">
              {!pending && <CouponField code={couponCode} onChange={setCouponCode} quote={quote} />}
              <QuoteSummary quote={quote} fallbackSubtotalCents={subtotalCents} shippingLabel="—" />
            </div>

            <Button
              type="submit"
              size="lg"
              disabled={submitting || (!pending && (items.length === 0 || !deliverable || delivery.loading || priced.loading || !quote || couponBlocked))}
              className="mt-6 w-full"
            >
              {submitting
                ? isCod
                  ? 'Placing order...'
                  : 'Processing payment...'
                : isCod
                  ? `Place order: pay ${format(totalCents)} on delivery`
                  : pending
                  ? `Pay ${format(pending.order.totalCents)}${pending.paymentIntent?.mode === 'sandbox' ? ' (test payment)' : ''}`
                  : `Pay ${format(totalCents)}`}
            </Button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-brand-muted">
              <ShieldCheck className="h-4 w-4 text-brand-trust" aria-hidden="true" />
              Free return pickup within each product's return window after delivery
            </p>
          </Card>
        </div>
      </form>
    </div>
  );
}

export default function CheckoutPage() {
  return (
    <ProtectedRoute>
      <CheckoutContent />
    </ProtectedRoute>
  );
}

/** Format and checksum of a GSTIN (the server checks the same). Returns a problem, or null when valid. */
function gstinProblem(raw: string): string | null {
  const g = raw.trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) return 'A GSTIN has 15 characters: state code, PAN, entity number, Z and a check character.';
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = chars.indexOf(g[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(v / 36) + (v % 36);
  }
  return chars[(36 - (sum % 36)) % 36] === g[14] ? null : 'This GSTIN is not valid: please check it.';
}
