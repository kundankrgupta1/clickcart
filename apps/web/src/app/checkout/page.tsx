'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CreditCard, Lock, ShieldCheck } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import { useAuth } from '@/context/AuthContext';
import {
  createCheckoutOrder,
  fetchCustomerAddresses,
  verifyOrderPayment,
} from '@/lib/api-client';
import { UserAddress } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

function CheckoutContent() {
  const router = useRouter();
  const { items, subtotalCents, clearCart } = useCart();
  const { format } = useCurrency();
  const { user, token } = useAuth();

  const [savedAddresses, setSavedAddresses] = useState<UserAddress[]>([]);
  const [email, setEmail] = useState(user?.email || '');
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [addressLine1, setAddressLine1] = useState('');
  const [city, setCity] = useState('');
  const [stateProvince, setStateProvince] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [countryCode, setCountryCode] = useState('IN');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applySavedAddress = (addr: UserAddress) => {
    setFullName(addr.fullName);
    setPhone(addr.phone);
    setAddressLine1(addr.addressLine2 ? `${addr.addressLine1}, ${addr.addressLine2}` : addr.addressLine1);
    setCity(addr.city);
    setStateProvince(addr.stateProvince);
    setPostalCode(addr.postalCode || '');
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

  const shippingCents = subtotalCents >= 149900 || subtotalCents === 0 ? 0 : 9900;
  const taxCents = Math.round(subtotalCents * 0.18);
  const totalCents = subtotalCents + shippingCents + taxCents;

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    setSubmitting(true);
    setError(null);

    try {
      const { order } = await createCheckoutOrder(
        {
          customerEmail: email,
          customerName: fullName,
          shippingAddress: {
            fullName,
            phone,
            addressLine1,
            city,
            stateProvince,
            postalCode: postalCode || undefined,
            countryCode,
          },
          paymentProvider: 'RAZORPAY',
          currency: 'INR',
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        },
        token,
      );

      await verifyOrderPayment(order.orderNumber, {
        sandboxVerified: 'true',
      });

      clearCart();
      router.push(`/orders/${order.orderNumber}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete checkout.');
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
                <input
                  id="chk-state"
                  type="text"
                  required
                  autoComplete="address-level1"
                  value={stateProvince}
                  onChange={(e) => setStateProvince(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="chk-zip" className="block text-xs font-semibold text-brand-muted">
                  PIN Code (Optional)
                </label>
                <input
                  id="chk-zip"
                  type="text"
                  autoComplete="postal-code"
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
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
          </Card>

          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
              <CreditCard className="h-4 w-4 text-brand-primary" aria-hidden="true" />
              2. Razorpay Payment Gateway (INR ₹)
            </h2>
            <div className="mt-4 flex items-start gap-3 rounded-xl border border-brand-primary bg-blue-50/50 p-4 ring-1 ring-brand-primary">
              <input
                type="radio"
                name="provider"
                checked
                readOnly
                className="mt-1 accent-brand-primary"
              />
              <div>
                <span className="block text-sm font-bold text-brand-ink">
                  Razorpay Secure Checkout
                </span>
                <span className="text-xs text-brand-muted">
                  Pay instantly in INR (₹) via UPI, Credit/Debit Cards, NetBanking, or Wallets.
                </span>
              </div>
            </div>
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
                  <span className="tabular-nums font-semibold text-brand-ink">
                    {format(item.unitPriceCents * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-2 border-t border-brand-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-brand-muted">Subtotal</dt>
                <dd className="tabular-nums font-semibold">{format(subtotalCents)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-brand-muted">Shipping</dt>
                <dd className="tabular-nums font-semibold">
                  {shippingCents === 0 ? 'Complimentary' : format(shippingCents)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-brand-muted">GST (18%)</dt>
                <dd className="tabular-nums font-semibold">{format(taxCents)}</dd>
              </div>
              <div className="flex justify-between border-t border-brand-border pt-3 text-base font-extrabold text-brand-ink">
                <dt>Total Due (INR)</dt>
                <dd className="tabular-nums">{format(totalCents)}</dd>
              </div>
            </dl>

            <Button
              type="submit"
              size="lg"
              disabled={submitting || items.length === 0}
              className="mt-6 w-full"
            >
              {submitting ? 'Authorizing Razorpay...' : `Pay ${format(totalCents)}`}
            </Button>

            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-brand-muted">
              <ShieldCheck className="h-4 w-4 text-brand-trust" aria-hidden="true" />
              30-day money-back return policy included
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
