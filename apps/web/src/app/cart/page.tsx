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

function CartContent() {
  const { items, updateQuantity, removeItem, subtotalCents } = useCart();
  const { format } = useCurrency();

  const shippingCents = subtotalCents >= 149900 || subtotalCents === 0 ? 0 : 9900;
  const taxCents = Math.round(subtotalCents * 0.18);
  const totalCents = subtotalCents + shippingCents + taxCents;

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
                  <span className="tabular-nums w-24 text-right text-base font-bold text-brand-ink">
                    {format(item.unitPriceCents * item.quantity)}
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
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-brand-muted">Subtotal</dt>
                  <dd className="tabular-nums font-semibold text-brand-ink">{format(subtotalCents)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-brand-muted">Shipping</dt>
                  <dd className="tabular-nums font-semibold text-brand-ink">
                    {shippingCents === 0 ? 'Complimentary' : format(shippingCents)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-brand-muted">Estimated GST (18%)</dt>
                  <dd className="tabular-nums font-semibold text-brand-ink">{format(taxCents)}</dd>
                </div>
                <div className="flex justify-between border-t border-brand-border pt-3 text-base font-extrabold text-brand-ink">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{format(totalCents)}</dd>
                </div>
              </dl>

              <Link href="/checkout" className="mt-6 block">
                <Button size="lg" className="w-full">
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
