'use client';

import React, { useEffect, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { CartQuote, fetchCartQuote } from '@/lib/api-client';
import { useCurrency } from '@/context/CurrencyContext';

const COUPON_KEY = 'clickcart.coupon';

/** The coupon the customer entered, kept for this browser session so it follows them to checkout. */
export function useCouponCode() {
  const [code, setCode] = useState<string>('');
  useEffect(() => {
    setCode(sessionStorage.getItem(COUPON_KEY) ?? '');
  }, []);
  const update = (next: string) => {
    const c = next.trim().toUpperCase();
    setCode(c);
    if (c) sessionStorage.setItem(COUPON_KEY, c);
    else sessionStorage.removeItem(COUPON_KEY);
  };
  return [code, update] as const;
}

/**
 * Master §10: the cart is always priced by the server (offers, coupon, shipping, GST included), so
 * the cart, checkout review and the order itself show the same numbers.
 */
export function useCartQuote(
  items: Array<{ variantId: string; quantity: number }>,
  opts: { couponCode?: string; postalCode?: string | null; stateProvince?: string; token?: string | null },
) {
  const [quote, setQuote] = useState<CartQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  const key = JSON.stringify([items.map((i) => [i.variantId, i.quantity]), opts.couponCode, opts.postalCode, opts.stateProvince]);

  useEffect(() => {
    if (!items.length) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = setTimeout(() => {
      fetchCartQuote(
        {
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
          couponCode: opts.couponCode || undefined,
          postalCode: opts.postalCode || undefined,
          stateProvince: opts.stateProvince || undefined,
        },
        opts.token,
      )
        .then((q) => {
          if (cancelled) return;
          setQuote(q);
          setError(null);
        })
        .catch((e) => !cancelled && setError(e instanceof Error ? e.message : 'Could not price the cart'))
        .finally(() => !cancelled && setLoading(false));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, opts.token, n]);

  return { quote, loading, error, refresh: () => setN((x) => x + 1) };
}

export function CouponField({ code, onChange, quote }: { code: string; onChange: (c: string) => void; quote: CartQuote | null }) {
  const [draft, setDraft] = useState('');
  const result = quote?.coupon;
  if (code) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between rounded-lg border border-brand-border bg-white px-3 py-2 text-sm">
          <span className="flex items-center gap-2 font-mono font-semibold">
            <Tag className="h-4 w-4 text-brand-primary" aria-hidden="true" />
            {code}
          </span>
          <button type="button" aria-label={`Remove coupon ${code}`} onClick={() => onChange('')} className="rounded p-1 text-brand-muted hover:text-brand-ink">
            <X className="h-4 w-4" />
          </button>
        </div>
        {result?.status === 'APPLIED' && <p className="text-xs font-medium text-emerald-700">{result.label} applied.</p>}
        {result?.status === 'REJECTED' && (
          <p className="text-xs font-medium text-red-700" role="alert">
            {result.message}
          </p>
        )}
      </div>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (draft.trim()) onChange(draft);
        setDraft('');
      }}
    >
      <label htmlFor="coupon-code" className="visually-hidden">
        Coupon code
      </label>
      <input
        id="coupon-code"
        value={draft}
        onChange={(e) => setDraft(e.target.value.toUpperCase())}
        placeholder="Coupon code"
        className="h-10 min-w-0 flex-1 rounded-lg border border-brand-border bg-white px-3 font-mono text-sm uppercase"
      />
      <button type="submit" className="h-10 rounded-lg border border-brand-border bg-white px-4 text-sm font-semibold text-brand-ink hover:border-brand-primary">
        Apply
      </button>
    </form>
  );
}

/** Subtotal, offers, coupon, shipping and total, all from the server quote. */
export function QuoteSummary({
  quote,
  fallbackSubtotalCents,
  shippingLabel,
}: {
  quote: CartQuote | null;
  fallbackSubtotalCents: number;
  /** Shown instead of the shipping amount when no PIN code is known yet. */
  shippingLabel?: string;
}) {
  const { format } = useCurrency();
  const t = quote?.totals;
  const knownShipping = Boolean(quote?.delivery?.deliverable);
  return (
    <dl className="space-y-2.5 text-sm">
      <div className="flex justify-between">
        <dt className="text-brand-muted">Subtotal</dt>
        <dd className="tabular-nums font-semibold text-brand-ink">{format(t?.grossCents ?? fallbackSubtotalCents)}</dd>
      </div>
      {quote?.offers
        .filter((o) => o.kind === 'AUTOMATIC' && o.discountCents > 0 && o.label)
        .map((o) => (
          <div key={o.label} className="flex justify-between text-emerald-700">
            <dt>{o.label}</dt>
            <dd className="tabular-nums font-semibold">−{format(o.discountCents)}</dd>
          </div>
        ))}
      {t && t.couponDiscountCents > 0 && quote?.coupon.status === 'APPLIED' && (
        <div className="flex justify-between text-emerald-700">
          <dt>Coupon {quote.coupon.code}</dt>
          <dd className="tabular-nums font-semibold">−{format(t.couponDiscountCents)}</dd>
        </div>
      )}
      <div className="flex justify-between">
        <dt className="text-brand-muted">Shipping</dt>
        <dd className="tabular-nums font-semibold text-brand-ink">
          {!knownShipping ? (
            shippingLabel ?? '—'
          ) : t!.shippingPayableCents === 0 ? (
            t!.shippingDiscountCents > 0 ? (
              <span>
                <span className="mr-1 text-slate-400 line-through">{format(t!.shippingCents)}</span>Free
              </span>
            ) : (
              'Complimentary'
            )
          ) : (
            format(t!.shippingPayableCents)
          )}
        </dd>
      </div>
      <div className="flex justify-between border-t border-brand-border pt-3 text-base font-extrabold text-brand-ink">
        <dt>Total</dt>
        <dd className="tabular-nums">{format(t ? t.totalCents : fallbackSubtotalCents)}</dd>
      </div>
      {t && t.discountCents + t.shippingDiscountCents > 0 && (
        <p className="text-xs font-semibold text-emerald-700">You save {format(t.discountCents + t.shippingDiscountCents)} on this order.</p>
      )}
      <p className="text-xs text-brand-muted">
        Prices include GST. No tax is added at checkout.
      </p>
    </dl>
  );
}
