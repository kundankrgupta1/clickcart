'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Minus, Plus, ShieldCheck, ShoppingBag, Trash2, X } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCurrency } from '@/context/CurrencyContext';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';

export function CartDrawer() {
  const { user, token } = useAuth();
  const { items, isDrawerOpen, closeDrawer, updateQuantity, removeItem, subtotalCents } =
    useCart();
  const { format } = useCurrency();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isDrawerOpen) closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  if (!user || !token || !isDrawerOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping Cart">
      <div
        className="fixed inset-0 bg-slate-900/40"
        onClick={closeDrawer}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-brand-border px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-brand-primary" aria-hidden="true" />
            <h2 className="text-base font-bold text-brand-ink">Your Bag ({items.length})</h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            aria-label="Close shopping cart"
            className="rounded-lg p-2 text-brand-muted hover:bg-brand-subtle hover:text-brand-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <ShoppingBag className="mb-3 h-10 w-10 text-slate-300" aria-hidden="true" />
              <p className="text-sm font-semibold text-brand-ink">Your shopping bag is empty</p>
              <Link
                href="/"
                onClick={closeDrawer}
                className="mt-4 inline-flex h-10 items-center rounded-lg bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-hover"
              >
                Shop now
              </Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li
                  key={item.variantId}
                  className="flex gap-3.5 rounded-xl border border-brand-border p-3"
                >
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-brand-subtle">
                    <Image
                      src={item.imageUrl || '/products/placeholder-studio.svg'}
                      alt={item.productTitle}
                      fill
                      unoptimized={(item.imageUrl || '').startsWith('http://localhost')}
                      className="object-contain p-1.5"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/products/${item.productSlug}`}
                      onClick={closeDrawer}
                      className="block truncate text-sm font-semibold text-brand-ink hover:text-brand-primary"
                    >
                      {item.productTitle}
                    </Link>
                    <p className="mt-0.5 text-xs text-brand-muted">
                      {Object.entries(item.attributes)
                        .map(([k, v]) => `${k}: ${v}`)
                        .join(' · ') || item.sku}
                    </p>
                    <div className="mt-2.5 flex items-center justify-between">
                      <div className="inline-flex items-center rounded-lg border border-brand-border">
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.variantId, item.quantity - 1)}
                          aria-label={`Decrease quantity for ${item.productTitle}`}
                          className="p-1.5 text-brand-muted hover:text-brand-ink"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="tabular-nums px-2.5 text-xs font-semibold">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.variantId, item.quantity + 1)}
                          aria-label={`Increase quantity for ${item.productTitle}`}
                          className="p-1.5 text-brand-muted hover:text-brand-ink"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="tabular-nums text-sm font-bold text-brand-ink">
                          {format(item.unitPriceCents * item.quantity)}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeItem(item.variantId)}
                          aria-label={`Remove ${item.productTitle}`}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-brand-border bg-brand-subtle p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-brand-muted">Subtotal</span>
              <span className="tabular-nums text-base font-bold text-brand-ink">
                {format(subtotalCents)}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {subtotalCents >= 149900
                ? 'Unlocked complimentary express shipping'
                : `Add ${format(149900 - subtotalCents)} more for free shipping`}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              <Link
                href="/cart"
                onClick={closeDrawer}
                className="inline-flex h-11 items-center justify-center rounded-lg border border-brand-border bg-white text-sm font-semibold text-brand-ink hover:bg-slate-50"
              >
                View Cart
              </Link>
              <Link href="/checkout" onClick={closeDrawer}>
                <Button className="w-full">Checkout</Button>
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
