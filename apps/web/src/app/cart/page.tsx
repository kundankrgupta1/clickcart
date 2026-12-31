'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Minus, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { usePincode } from '@/context/PincodeContext';
import { PincodeForm } from '@/components/delivery/PincodeForm';
import { ShipmentPreview } from '@/components/delivery/ShipmentPreview';
import { useCartDeliveryEstimate } from '@/components/delivery/useCartDeliveryEstimate';
import { useAuth } from '@/context/AuthContext';
import { CouponField, QuoteSummary, useCartQuote, useCouponCode } from '@/components/checkout/CartQuote';

function CartContent() {
  const { items, updateQuantity, removeItem, subtotalCents } = useCart();
  const { format } = useCurrency();
  const { pincode } = usePincode();
  const delivery = useCartDeliveryEstimate(items, pincode);
  const { token } = useAuth();
  const [couponCode, setCouponCode] = useCouponCode();
  // Priced by the server: offers, coupon and shipping. Listed prices include GST; nothing is added.
  const { quote } = useCartQuote(items, { couponCode, postalCode: pincode, token });
  const lineQuote = new Map((quote?.items ?? []).map((q) => [q.variantId, q]));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight text-brand-ink">Shopping Bag</h1>

      {items.length === 0 ? (
        <Card className="mt-8 p-12 text-center">
          <p className="text-base font-semibold text-brand-ink">Your shopping bag is currently empty.</p>
          <p className="mt-1 text-sm text-brand-muted">
            Add products from our global catalog to calculate shipping and proceed to checkout.
          </p>
          <Link href="/products" className="mt-5 inline-block">
            <Button>Continue Shopping</Button>
          </Link>
        </Card>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            {items.map((item) => (
              <Card key={item.variantId} className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
                <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-brand-subtle">
                  <Image
                    src={item.imageUrl || '/products/placeholder-studio.svg'}
                    alt={item.productTitle}
                    fill
                    unoptimized={(item.imageUrl || '').startsWith('http://localhost')}
                    className="object-contain p-2"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase text-brand-muted">{item.brand}</p>
                  <Link
                    href={`/products/${item.productSlug}`}
                    className="text-base font-bold text-brand-ink hover:text-brand-primary"
                  >
                    {item.productTitle}
                  </Link>
                  <p className="mt-0.5 text-xs text-brand-muted">
                    SKU: {item.sku} ·{' '}
                    {Object.entries(item.attributes)
                      .map(([k, v]) => `${k}: ${v}`)
                      .join(' · ')}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <div className="inline-flex items-center rounded-lg border border-brand-border">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                      aria-label="Decrease quantity"
                      className="p-2 text-brand-muted hover:text-brand-ink"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="tabular-nums px-3 text-sm font-semibold">{item.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                      aria-label="Increase quantity"
                      className="p-2 text-brand-muted hover:text-brand-ink"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                  <span className="tabular-nums w-28 text-right">
                    {(() => {
                      const q = lineQuote.get(item.variantId);
                      const gross = item.unitPriceCents * item.quantity;
                      if (!q || q.discountCents === 0) return <span className="text-base font-bold text-brand-ink">{format(gross)}</span>;
                      return (
                        <>
                          <span className="block text-base font-bold text-brand-ink">{format(q.netCents)}</span>
                          <span className="block text-xs text-slate-400 line-through">{format(q.grossCents)}</span>
                          {q.offerLabel && <span className="block text-xs font-medium text-emerald-700">{q.offerLabel}</span>}
                        </>
                      );
                    })()}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeItem(item.variantId)}
                    aria-label="Remove item"
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>

          <div className="lg:col-span-4">
            <Card className="bg-brand-subtle p-6">
              <h2 className="text-lg font-bold text-brand-ink">Order Summary</h2>
              <div className="mt-4">
                <QuoteSummary quote={quote} fallbackSubtotalCents={subtotalCents} shippingLabel={pincode ? '—' : 'Enter PIN code'} />
              </div>
              <div className="mt-4">
                <CouponField code={couponCode} onChange={setCouponCode} quote={quote} />
              </div>

              <div className="mt-5 border-t border-brand-border pt-4">
                <h3 className="text-sm font-bold text-brand-ink">Delivery</h3>
                <div className="mt-2">
                  <PincodeForm idPrefix="cart-pin" />
                </div>
                <div className="mt-3">
                  <ShipmentPreview {...delivery} />
                </div>
              </div>

              <Link
                href="/checkout"
                aria-disabled={delivery.estimate ? !delivery.estimate.deliverable : undefined}
                onClick={(e) => {
                  if (delivery.estimate && !delivery.estimate.deliverable) e.preventDefault();
                }}
                className="mt-6 block"
              >
                <Button size="lg" className="w-full" disabled={Boolean(delivery.estimate && !delivery.estimate.deliverable)}>
                  Proceed to Express Checkout
                </Button>
              </Link>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-brand-muted">
                <ShieldCheck className="h-4 w-4 text-brand-trust" aria-hidden="true" />
                30-day return guarantee · Secured by Razorpay
              </p>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

export default function CartPage() {
  return (
    <ProtectedRoute>
      <CartContent />
    </ProtectedRoute>
  );
}
