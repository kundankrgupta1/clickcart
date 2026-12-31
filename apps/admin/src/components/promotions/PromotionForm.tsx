'use client';

import React, { useState } from 'react';
import { PromotionInput } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/primitives';
import { DateRangeFields, inputCls, labelCls, MerchData, ProductPicker } from '@/components/merch/shared';

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function describeBenefit(p: Pick<PromotionInput, 'benefit' | 'percentBps' | 'amountCents' | 'maxDiscountCents' | 'minOrderCents' | 'kind'>) {
  const main =
    p.benefit === 'PERCENT'
      ? `${(p.percentBps ?? 0) / 100}% off`
      : p.benefit === 'FIXED'
        ? `${rupees(p.amountCents ?? 0)} off${p.kind === 'AUTOMATIC' ? ' each unit' : ''}`
        : 'Free shipping';
  const extra = [p.maxDiscountCents ? `up to ${rupees(p.maxDiscountCents)}` : '', p.minOrderCents ? `on orders of ${rupees(p.minOrderCents)}+` : ''].filter(Boolean).join(', ');
  return extra ? `${main}, ${extra}` : main;
}

export const emptyPromotion: PromotionInput = {
  name: '',
  label: '',
  kind: 'AUTOMATIC',
  code: null,
  benefit: 'PERCENT',
  percentBps: null,
  amountCents: null,
  maxDiscountCents: null,
  minOrderCents: null,
  appliesTo: 'ALL',
  productIds: [],
  categoryIds: [],
  brands: [],
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  perCustomerLimit: null,
  combinableWithAutomatic: false,
  priority: 100,
  status: 'DRAFT',
};

/** Rupees or percent typed by a person ↔ integer paise or basis points. */
const fromNum = (v: number | null, scale = 100) => (v == null ? '' : String(v / scale));
const toNum = (v: string, scale = 100) => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * scale));
const toInt = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v))) || null);

export function PromotionForm({
  data,
  initial,
  used,
  onSave,
}: {
  data: MerchData;
  initial: PromotionInput;
  /** Has orders: type, code and kind of benefit are locked. */
  used: boolean;
  onSave: (p: PromotionInput) => Promise<void>;
}) {
  const [p, setP] = useState<PromotionInput>(initial);
  const [percent, setPercent] = useState(fromNum(initial.percentBps));
  const [amount, setAmount] = useState(fromNum(initial.amountCents));
  const [maxDiscount, setMaxDiscount] = useState(fromNum(initial.maxDiscountCents));
  const [minOrder, setMinOrder] = useState(fromNum(initial.minOrderCents));
  const [usageLimit, setUsageLimit] = useState(initial.usageLimit?.toString() ?? '');
  const [perCustomer, setPerCustomer] = useState(initial.perCustomerLimit?.toString() ?? '');
  const [saving, setSaving] = useState(false);
  const set = (patch: Partial<PromotionInput>) => setP({ ...p, ...patch });

  const build = (status: PromotionInput['status']): PromotionInput => ({
    ...p,
    status,
    code: p.kind === 'COUPON' ? (p.code ?? '').trim().toUpperCase() : null,
    percentBps: p.benefit === 'PERCENT' ? toNum(percent) : null,
    amountCents: p.benefit === 'FIXED' ? toNum(amount) : null,
    maxDiscountCents: p.benefit === 'FREE_SHIPPING' ? null : toNum(maxDiscount),
    minOrderCents: toNum(minOrder),
    usageLimit: toInt(usageLimit),
    perCustomerLimit: toInt(perCustomer),
  });
  const submit = async (status: PromotionInput['status']) => {
    setSaving(true);
    try {
      await onSave(build(status));
    } finally {
      setSaving(false);
    }
  };

  const brands = data.options.brands;
  const roots = data.categories;

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">1. What it is</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className={labelCls}>
            Name (admins only) *
            <input className={inputCls} value={p.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <label className={labelCls}>
            Text customers see *
            <input className={inputCls} placeholder="e.g. 10% off on Books" value={p.label} onChange={(e) => set({ label: e.target.value })} />
          </label>
        </div>
        <fieldset disabled={used} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <span className={labelCls}>How it applies</span>
            <div className="mt-1 flex gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" checked={p.kind === 'AUTOMATIC'} onChange={() => set({ kind: 'AUTOMATIC', code: null, combinableWithAutomatic: false })} /> Automatically
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" checked={p.kind === 'COUPON'} onChange={() => set({ kind: 'COUPON' })} /> With a coupon code
              </label>
            </div>
          </div>
          {p.kind === 'COUPON' && (
            <label className={labelCls}>
              Coupon code *
              <input className={`${inputCls} font-mono uppercase`} maxLength={40} value={p.code ?? ''} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '') })} />
            </label>
          )}
        </fieldset>
        {used && <p className="text-xs text-brand-muted">Orders have used this promotion, so how it applies, its code and its kind of benefit are fixed.</p>}
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">2. The benefit</h2>
        <fieldset disabled={used} className="flex flex-wrap gap-4 text-sm">
          {(['PERCENT', 'FIXED', 'FREE_SHIPPING'] as const).map((b) => (
            <label key={b} className="flex items-center gap-2">
              <input type="radio" checked={p.benefit === b} onChange={() => set({ benefit: b })} />
              {b === 'PERCENT' ? 'Percentage off' : b === 'FIXED' ? 'Amount off' : 'Free shipping'}
            </label>
          ))}
        </fieldset>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {p.benefit === 'PERCENT' && (
            <label className={labelCls}>
              Percentage (up to 90) *
              <input className={inputCls} inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} />
            </label>
          )}
          {p.benefit === 'FIXED' && (
            <label className={labelCls}>
              Amount off (₹) * {p.kind === 'AUTOMATIC' ? '— off each unit' : '— off the eligible items together'}
              <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </label>
          )}
          {p.benefit !== 'FREE_SHIPPING' && (
            <label className={labelCls}>
              Maximum discount (₹, optional)
              <input className={inputCls} inputMode="decimal" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
            </label>
          )}
          <label className={labelCls}>
            Minimum order (₹, optional)
            <input className={inputCls} inputMode="decimal" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
          </label>
        </div>
        <p className="text-xs text-brand-muted">Every unit keeps a price of at least ₹1. The minimum order is checked on the item total after automatic offers.</p>
        {p.kind === 'COUPON' && p.benefit !== 'FREE_SHIPPING' && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={p.combinableWithAutomatic} onChange={(e) => set({ combinableWithAutomatic: e.target.checked })} />
            Also apply to items that already have an automatic offer (on the price after that offer). Off by default, so discounts do not stack by accident.
          </label>
        )}
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">3. Which items</h2>
        <div className="flex flex-wrap gap-4 text-sm">
          {(['ALL', 'CATEGORIES', 'BRANDS', 'PRODUCTS'] as const).map((s) => (
            <label key={s} className="flex items-center gap-2">
              <input type="radio" checked={p.appliesTo === s} onChange={() => set({ appliesTo: s })} />
              {s === 'ALL' ? 'Everything' : s === 'CATEGORIES' ? 'Categories' : s === 'BRANDS' ? 'Brands' : 'Chosen products'}
            </label>
          ))}
        </div>
        {p.appliesTo === 'CATEGORIES' && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {roots.map((c) => (
              <div key={c.id} className="rounded-lg border border-brand-border p-3 text-sm">
                <label className="flex items-center gap-2 font-semibold">
                  <input type="checkbox" checked={p.categoryIds.includes(c.id)} onChange={(e) => set({ categoryIds: e.target.checked ? [...p.categoryIds, c.id] : p.categoryIds.filter((x) => x !== c.id) })} />
                  {c.name}
                </label>
                {(c.subcategories ?? []).map((s) => (
                  <label key={s.id} className="ml-6 mt-1 flex items-center gap-2 text-brand-muted">
                    <input type="checkbox" checked={p.categoryIds.includes(s.id)} onChange={(e) => set({ categoryIds: e.target.checked ? [...p.categoryIds, s.id] : p.categoryIds.filter((x) => x !== s.id) })} />
                    {s.name}
                  </label>
                ))}
              </div>
            ))}
          </div>
        )}
        {p.appliesTo === 'BRANDS' && (
          <div className="flex flex-wrap gap-2">
            {brands.map((b) => {
              const on = p.brands.includes(b);
              return (
                <button
                  key={b}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ brands: on ? p.brands.filter((x) => x !== b) : [...p.brands, b] })}
                  className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-brand-primary bg-brand-primary text-white' : 'border-brand-border text-brand-ink'}`}
                >
                  {b}
                </button>
              );
            })}
          </div>
        )}
        {p.appliesTo === 'PRODUCTS' && <ProductPicker data={data} selected={p.productIds} onChange={(ids) => set({ productIds: ids })} />}
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">4. When and how often</h2>
        <DateRangeFields startsAt={p.startsAt} endsAt={p.endsAt} onChange={(v) => set(v)} hint="Leave empty to start now and run until paused." />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <label className={labelCls}>
            Total uses (optional)
            <input className={inputCls} inputMode="numeric" value={usageLimit} onChange={(e) => setUsageLimit(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className={labelCls}>
            Uses per customer (optional)
            <input className={inputCls} inputMode="numeric" value={perCustomer} onChange={(e) => setPerCustomer(e.target.value.replace(/\D/g, ''))} />
          </label>
          <label className={labelCls}>
            Priority (lower wins a tie)
            <input className={inputCls} inputMode="numeric" value={p.priority} onChange={(e) => set({ priority: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
          </label>
        </div>
        <p className="text-xs text-brand-muted">Cancelled and expired orders give their use back.</p>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button disabled={saving} onClick={() => submit('ACTIVE')}>
          {initial.status === 'ACTIVE' ? 'Save' : 'Save and switch on'}
        </Button>
        <Button disabled={saving} variant="outline" onClick={() => submit(initial.status === 'ACTIVE' ? 'PAUSED' : initial.status === 'PAUSED' ? 'PAUSED' : 'DRAFT')}>
          {initial.status === 'ACTIVE' ? 'Pause' : initial.status === 'PAUSED' ? 'Save, keep paused' : 'Save as draft'}
        </Button>
      </div>
    </div>
  );
}
