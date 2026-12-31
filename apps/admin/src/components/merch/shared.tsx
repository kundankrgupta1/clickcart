'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import { ArrowDown, ArrowUp, ImagePlus, Search, Trash2, X } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import {
  fetchAdminCategories,
  fetchAdminProducts,
  fetchStorefrontOptions,
  LinkTarget,
  StorefrontOptions,
  uploadImageToApi,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Category, Product } from '@/lib/types';

/** Everything the merchandising editors choose from, loaded once per screen. */
export interface MerchData {
  categories: Category[];
  products: Product[];
  options: StorefrontOptions;
}

export function useMerchData(): { data: MerchData | null; error: string | null; reload: () => void } {
  const { token } = useAdminAuth();
  const [data, setData] = useState<MerchData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!token) return;
    Promise.all([fetchAdminCategories(token), fetchAdminProducts(token), fetchStorefrontOptions(token)])
      .then(([categories, products, options]) => setData({ categories, products, options }))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load catalogue data'));
  }, [token, n]);
  return { data, error, reload: () => setN((x) => x + 1) };
}

export const inputCls = 'mt-1 block h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm text-brand-ink';
export const labelCls = 'block text-xs font-semibold text-brand-muted';

/** datetime-local value ⇄ ISO string (the browser's own time zone). */
export const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function DateRangeFields({
  startsAt,
  endsAt,
  onChange,
  hint = 'Leave empty to show it as soon as it is published, with no end.',
}: {
  startsAt: string | null;
  endsAt: string | null;
  onChange: (v: { startsAt: string | null; endsAt: string | null }) => void;
  hint?: string;
}) {
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className={labelCls}>
          Show from
          <input type="datetime-local" className={inputCls} value={toLocalInput(startsAt)} onChange={(e) => onChange({ startsAt: fromLocalInput(e.target.value), endsAt })} />
        </label>
        <label className={labelCls}>
          Show until
          <input type="datetime-local" className={inputCls} value={toLocalInput(endsAt)} onChange={(e) => onChange({ startsAt, endsAt: fromLocalInput(e.target.value) })} />
        </label>
      </div>
      <p className="mt-1 text-xs text-brand-muted">{hint} After the end it disappears from the store by itself.</p>
    </div>
  );
}

/** Upload one image to storage; shows it with a remove button. */
export function ImageField({
  label,
  url,
  onChange,
  aspect = 'aspect-[16/7]',
}: {
  label: string;
  url: string | null | undefined;
  onChange: (v: { imageUrl: string; imageR2Key: string } | null) => void;
  aspect?: string;
}) {
  const { token } = useAdminAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const up = await uploadImageToApi(file, 'banners', token);
      onChange({ imageUrl: up.publicUrl, imageR2Key: up.r2Key });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  };
  return (
    <div>
      <p className={labelCls}>{label}</p>
      {url ? (
        <div className={`relative mt-1 w-full max-w-md overflow-hidden rounded-lg border border-brand-border bg-brand-subtle ${aspect}`}>
          <Image src={url} alt="" fill sizes="28rem" className="object-cover" unoptimized />
          <button
            type="button"
            onClick={() => onChange(null)}
            className="absolute right-2 top-2 rounded-full bg-white/90 p-1 text-slate-600 shadow hover:text-red-600"
            aria-label={`Remove ${label.toLowerCase()}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <label className="mt-1 flex w-full max-w-md cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-brand-border bg-white px-4 py-6 text-sm text-brand-muted hover:border-brand-primary">
          <ImagePlus className="h-5 w-5" aria-hidden="true" />
          {busy ? 'Uploading…' : 'Upload an image'}
          <input type="file" accept="image/*" className="sr-only" onChange={upload} disabled={busy} />
        </label>
      )}
      {error && <p className="mt-1 text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
}

const primaryImage = (p: Product) => p.images?.find((i) => i.isPrimary)?.url ?? p.images?.[0]?.url ?? null;

/** A small product row with image, title, brand and price. */
export function ProductLine({ p, children }: { p: Product; children?: React.ReactNode }) {
  const img = primaryImage(p);
  return (
    <div className="flex items-center gap-3 py-2">
      <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded border border-brand-border bg-brand-subtle">
        {img && <Image src={img} alt="" fill sizes="40px" className="object-cover" unoptimized />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-brand-ink">{p.title}</p>
        <p className="text-xs text-brand-muted">
          {p.brand} · {formatMoney(p.basePriceCents)}
          {p.status !== 'ACTIVE' && <span className="ml-1 text-amber-700">({p.status.toLowerCase()}: not shown to shoppers)</span>}
        </p>
      </div>
      {children}
    </div>
  );
}

/**
 * FR-MER-001 step 3-4: filter the catalogue by category, brand, price and text, then pick
 * products. The picked list keeps its order (shown in that order).
 */
export function ProductPicker({ data, selected, onChange, max = 200 }: { data: MerchData; selected: string[]; onChange: (ids: string[]) => void; max?: number }) {
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [brand, setBrand] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const byId = useMemo(() => new Map(data.products.map((p) => [p.id, p])), [data.products]);
  const brands = useMemo(() => [...new Set(data.products.map((p) => p.brand))].sort(), [data.products]);
  const chosen = new Set(selected);
  const matches = data.products
    .filter((p) => p.status === 'ACTIVE' && !chosen.has(p.id))
    .filter((p) => !cat || p.categoryId === cat)
    .filter((p) => !brand || p.brand === brand)
    .filter((p) => !maxPrice || p.basePriceCents <= Number(maxPrice) * 100)
    .filter((p) => !q.trim() || `${p.title} ${p.brand}`.toLowerCase().includes(q.trim().toLowerCase()))
    .slice(0, 40);
  const move = (i: number, by: number) => {
    const next = [...selected];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    onChange(next);
  };
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-lg border border-brand-border p-3">
        <p className="text-sm font-semibold text-brand-ink">Find products</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <label className="col-span-2 flex items-center gap-2 rounded-lg border border-brand-border px-2">
            <Search className="h-4 w-4 text-brand-muted" aria-hidden="true" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or brand" className="h-9 w-full bg-transparent text-sm outline-none" aria-label="Search products" />
          </label>
          <select value={cat} onChange={(e) => setCat(e.target.value)} className="h-9 rounded-lg border border-brand-border bg-white px-2 text-sm" aria-label="Category">
            <option value="">All categories</option>
            {data.categories.filter((c) => c.vertical).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select value={brand} onChange={(e) => setBrand(e.target.value)} className="h-9 rounded-lg border border-brand-border bg-white px-2 text-sm" aria-label="Brand">
            <option value="">All brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
          <input type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} placeholder="Max price (₹)" className="col-span-2 h-9 rounded-lg border border-brand-border px-2 text-sm" aria-label="Highest price in rupees" />
        </div>
        <ul className="mt-2 max-h-80 divide-y divide-slate-100 overflow-y-auto">
          {matches.map((p) => (
            <li key={p.id}>
              <ProductLine p={p}>
                <button type="button" disabled={selected.length >= max} onClick={() => onChange([...selected, p.id])} className="rounded border border-brand-border px-2 py-1 text-xs font-semibold text-brand-primary hover:bg-brand-subtle disabled:opacity-40">
                  Add
                </button>
              </ProductLine>
            </li>
          ))}
          {!matches.length && <li className="py-6 text-center text-xs text-brand-muted">No matching products</li>}
        </ul>
      </div>
      <div className="rounded-lg border border-brand-border p-3">
        <p className="text-sm font-semibold text-brand-ink">
          Picked ({selected.length}) <span className="font-normal text-brand-muted">shown in this order</span>
        </p>
        <ul className="mt-2 max-h-[26rem] divide-y divide-slate-100 overflow-y-auto">
          {selected.map((id, i) => {
            const p = byId.get(id);
            if (!p) return null;
            return (
              <li key={id}>
                <ProductLine p={p}>
                  <span className="flex items-center">
                    <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-brand-muted hover:bg-brand-subtle disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label="Move down" disabled={i === selected.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-brand-muted hover:bg-brand-subtle disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Remove ${p.title}`} onClick={() => onChange(selected.filter((x) => x !== id))} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                  </span>
                </ProductLine>
              </li>
            );
          })}
          {!selected.length && <li className="py-6 text-center text-xs text-brand-muted">Nothing picked yet</li>}
        </ul>
      </div>
    </div>
  );
}

const LINK_LABELS: Record<LinkTarget['type'] | '', string> = {
  '': 'Nowhere (not clickable)',
  CATEGORY: 'A category',
  SUBCATEGORY: 'A subcategory',
  BRAND: 'A brand',
  COLLECTION: 'A collection',
  LISTING: 'A filtered product list',
  PRODUCT: 'A product',
  CAMPAIGN: 'A campaign page',
  VERTICAL: 'A business vertical page',
};

/**
 * Where a banner leads. The store checks the destination every time: a banner whose
 * destination is missing, ended or empty is not shown.
 */
export function LinkPicker({ data, value, onChange }: { data: MerchData; value: LinkTarget | undefined; onChange: (v: LinkTarget | undefined) => void }) {
  const type = value?.type ?? '';
  const cats = data.categories.filter((c) => c.vertical);
  const v = (value ?? {}) as Record<string, string | number | undefined>;
  const set = (patch: Record<string, unknown>) => onChange({ ...(value as object), ...patch } as LinkTarget);
  const sel = (val: string, onSel: (x: string) => void, opts: Array<[string, string]>, aria: string) => (
    <select value={val} onChange={(e) => onSel(e.target.value)} className={inputCls} aria-label={aria}>
      <option value="">Choose…</option>
      {opts.map(([k, l]) => (
        <option key={k} value={k}>{l}</option>
      ))}
    </select>
  );
  const subsOf = (slug: string) => cats.find((c) => c.slug === slug)?.subcategories ?? [];
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <label className={labelCls}>
        Leads to
        <select
          value={type}
          onChange={(e) => onChange(e.target.value ? ({ type: e.target.value } as LinkTarget) : undefined)}
          className={inputCls}
        >
          {Object.entries(LINK_LABELS).map(([k, l]) => (
            <option key={k} value={k}>{l}</option>
          ))}
        </select>
      </label>
      <div className="space-y-2">
        {(type === 'CATEGORY' || type === 'SUBCATEGORY') &&
          sel(String((type === 'CATEGORY' ? v.slug : v.categorySlug) ?? ''), (x) => set(type === 'CATEGORY' ? { slug: x } : { categorySlug: x, slug: '' }), cats.map((c) => [c.slug, c.name]), 'Category')}
        {type === 'SUBCATEGORY' && v.categorySlug &&
          sel(String(v.slug ?? ''), (x) => set({ slug: x }), subsOf(String(v.categorySlug)).map((s) => [s.slug, s.name]), 'Subcategory')}
        {type === 'BRAND' && sel(String(v.brand ?? ''), (x) => set({ brand: x }), data.options.brands.map((b) => [b, b]), 'Brand')}
        {type === 'COLLECTION' &&
          sel(String(v.slug ?? ''), (x) => set({ slug: x }), data.options.collections.map((c) => [c.slug, `${c.name}${c.live ? '' : ' (not live)'}`]), 'Collection')}
        {type === 'CAMPAIGN' &&
          sel(String(v.slug ?? ''), (x) => set({ slug: x }), data.options.campaigns.map((c) => [c.slug, `${c.title}${c.live ? '' : ' (not live)'}`]), 'Campaign')}
        {type === 'VERTICAL' && sel(String(v.key ?? ''), (x) => set({ key: x }), data.options.verticals.map((x) => [x.key, x.name]), 'Business vertical')}
        {type === 'PRODUCT' &&
          sel(String(v.slug ?? ''), (x) => set({ slug: x }), data.products.filter((p) => p.status === 'ACTIVE').map((p) => [p.slug, `${p.title} (${p.brand})`]), 'Product')}
        {type === 'LISTING' && (
          <>
            {sel(String(v.category ?? ''), (x) => set({ category: x || undefined, subcategory: undefined }), cats.map((c) => [c.slug, c.name]), 'Category (optional)')}
            {v.category && sel(String(v.subcategory ?? ''), (x) => set({ subcategory: x || undefined }), subsOf(String(v.category)).map((s) => [s.slug, s.name]), 'Subcategory (optional)')}
            {sel(String(v.brand ?? ''), (x) => set({ brand: x || undefined }), data.options.brands.map((b) => [b, b]), 'Brand (optional)')}
            <input type="number" min={1} value={v.maxPrice ?? ''} onChange={(e) => set({ maxPrice: e.target.value ? Number(e.target.value) : undefined })} placeholder="Highest price, ₹ (optional)" className={inputCls} aria-label="Highest price in rupees" />
          </>
        )}
      </div>
    </div>
  );
}

export function Feedback({ value }: { value: { type: 'ok' | 'err'; msg: string } | null }) {
  if (!value) return null;
  return (
    <p role={value.type === 'err' ? 'alert' : 'status'} className={`whitespace-pre-line rounded-lg p-3 text-sm ${value.type === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
      {value.type === 'err' ? value.msg.split(', ').join('\n') : value.msg}
    </p>
  );
}
