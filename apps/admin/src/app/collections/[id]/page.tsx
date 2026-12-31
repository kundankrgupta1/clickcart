'use client';

import React, { use, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, Plus, Trash2 } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import {
  collectionPreviewLink,
  CollectionInput,
  CollectionRule,
  CollectionSort,
  deleteAdminCollection,
  fetchAdminCollection,
  previewCollectionProducts,
  saveAdminCollection,
  STOREFRONT_URL,
} from '@/lib/api-client';
import { Product } from '@/lib/types';
import { Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { DateRangeFields, Feedback, ImageField, inputCls, labelCls, ProductLine, ProductPicker, useMerchData } from '@/components/merch/shared';

const SORTS: Array<{ value: CollectionSort; label: string }> = [
  { value: 'FEATURED', label: 'Featured first' },
  { value: 'NEWEST', label: 'Newest first (new arrivals)' },
  { value: 'BEST_SELLING', label: 'Best selling: real paid orders only' },
  { value: 'RATING', label: 'Top rated' },
  { value: 'PRICE_ASC', label: 'Lowest price first' },
  { value: 'PRICE_DESC', label: 'Highest price first' },
];

const blank: CollectionInput = { name: '', mode: 'AUTOMATIC', verticals: [], rule: { sort: 'FEATURED' }, productIds: [], productLimit: 24, status: 'DRAFT', startsAt: null, endsAt: null };

/** FR-MER-001 collection editor: name, verticals, products (by hand or by rule), image, dates, preview, publish. */
export default function CollectionEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const isNew = id === 'new';
  const router = useRouter();
  const { token } = useAdminAuth();
  const { data, error: dataError } = useMerchData();
  const [form, setForm] = useState<CollectionInput>(blank);
  const [savedId, setSavedId] = useState<string | null>(isNew ? null : id);
  const [preview, setPreview] = useState<Product[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    if (isNew || !token) return;
    fetchAdminCollection(id, token)
      .then((c) =>
        setForm({
          name: c.name,
          slug: c.slug,
          description: c.description ?? '',
          imageUrl: c.imageUrl ?? undefined,
          imageR2Key: c.imageR2Key ?? undefined,
          mode: c.mode,
          verticals: c.verticals ?? [],
          rule: { sort: 'FEATURED', ...c.rule },
          productIds: c.productIds ?? [],
          productLimit: c.productLimit,
          status: c.status,
          startsAt: c.startsAt,
          endsAt: c.endsAt,
        }),
      )
      .catch((e) => setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not load the collection' }));
  }, [id, isNew, token]);

  const set = (patch: Partial<CollectionInput>) => {
    setForm((f) => ({ ...f, ...patch }));
    setPreview(null);
  };
  const setRule = (patch: Partial<CollectionRule>) => set({ rule: { ...form.rule, ...patch } });
  const toggle = (list: string[] | undefined, v: string) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v]);

  /** List attributes (select / multi-select) across categories, for "season is Winter" style rules. */
  const attributeChoices = useMemo(() => {
    const byKey = new Map<string, { label: string; options: Set<string> }>();
    for (const c of data?.categories ?? []) {
      for (const f of [...(c.attributeSchema ?? []), ...(c.subcategories ?? []).flatMap((s) => s.attributeSchema ?? [])]) {
        if ((f.type !== 'select' && f.type !== 'multiselect') || !f.options?.length || f.active === false) continue;
        const e = byKey.get(f.key) ?? { label: f.label, options: new Set<string>() };
        f.options.forEach((o) => e.options.add(o));
        byKey.set(f.key, e);
      }
    }
    return [...byKey.entries()].map(([key, v]) => ({ key, label: v.label, options: [...v.options] })).sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);

  const runPreview = async () => {
    setFeedback(null);
    try {
      const r = await previewCollectionProducts({ mode: form.mode, rule: form.rule, productIds: form.productIds, verticals: form.verticals, productLimit: form.productLimit }, token);
      setPreview(r.products);
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Preview failed' });
    }
  };

  const save = async (status?: 'DRAFT' | 'PUBLISHED') => {
    setBusy(true);
    setFeedback(null);
    try {
      const saved = await saveAdminCollection(savedId, { ...form, status: status ?? form.status }, token);
      setForm((f) => ({ ...f, slug: saved.slug, status: saved.status }));
      setSavedId(saved.id);
      if (isNew) router.replace(`/collections/${saved.id}`);
      setFeedback({
        type: 'ok',
        msg: saved.live ? 'Saved. The collection is live.' : saved.status === 'PUBLISHED' ? 'Saved and published. It shows during its dates.' : 'Saved as a draft. Shoppers cannot see it.',
      });
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not save' });
    } finally {
      setBusy(false);
    }
  };

  const openStorefrontPreview = async () => {
    if (!savedId) return;
    try {
      const { path } = await collectionPreviewLink(savedId, token);
      window.open(`${STOREFRONT_URL}${path}`, '_blank', 'noopener');
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not create a preview link' });
    }
  };

  const remove = async () => {
    if (!savedId || !window.confirm(`Delete the collection "${form.name}"? Its products are not affected.`)) return;
    try {
      await deleteAdminCollection(savedId, token);
      router.push('/collections');
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not delete' });
    }
  };

  if (dataError) return <p className="text-sm text-red-700" role="alert">{dataError}</p>;
  if (!data) return <p className="text-sm text-brand-muted">Loading…</p>;
  const rule = form.rule ?? {};
  const cats = data.categories.filter((c) => c.vertical);
  const brands = data.options.brands;

  return (
    <div className="space-y-6">
      <Link href="/collections" className="inline-flex items-center gap-1 text-sm text-brand-muted hover:text-brand-ink">
        <ArrowLeft className="h-4 w-4" /> All collections
      </Link>
      <h1 className="text-2xl font-bold text-brand-ink">{isNew ? 'New collection' : form.name || 'Collection'}</h1>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">1. Name and look</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className={labelCls}>
            Name *
            <input className={inputCls} value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Wedding Edit" />
          </label>
          <label className={labelCls}>
            Web address
            <div className="mt-1 flex items-center rounded-lg border border-brand-border bg-white pl-3 text-sm">
              <span className="text-brand-muted">/collections/</span>
              <input className="h-10 w-full rounded-r-lg px-1 outline-none" value={form.slug ?? ''} onChange={(e) => set({ slug: e.target.value })} placeholder="made from the name" />
            </div>
          </label>
          <label className={`${labelCls} md:col-span-2`}>
            Short description
            <textarea rows={2} className="mt-1 block w-full rounded-lg border border-brand-border p-3 text-sm" value={form.description ?? ''} onChange={(e) => set({ description: e.target.value })} />
          </label>
        </div>
        <ImageField label="Collection banner (optional; otherwise the first product's photo)" url={form.imageUrl} onChange={(v) => set({ imageUrl: v?.imageUrl, imageR2Key: v?.imageR2Key })} />
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">2. Business verticals</h2>
        <p className="text-xs text-brand-muted">Only products of the ticked verticals are included. Tick none to include all enabled verticals.</p>
        <div className="flex flex-wrap gap-2">
          {data.options.verticals.map((v) => (
            <label key={v.key} className="flex items-center gap-2 rounded-full border border-brand-border px-3 py-1.5 text-sm">
              <input type="checkbox" className="accent-brand-primary" checked={form.verticals?.includes(v.key)} onChange={() => set({ verticals: toggle(form.verticals, v.key) })} />
              {v.name}
            </label>
          ))}
        </div>
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">3. Products</h2>
        <div className="flex flex-wrap gap-3">
          {(['AUTOMATIC', 'MANUAL'] as const).map((m) => (
            <label key={m} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${form.mode === m ? 'border-brand-primary bg-brand-primary/5' : 'border-brand-border'}`}>
              <input type="radio" name="mode" className="mt-0.5 accent-brand-primary" checked={form.mode === m} onChange={() => set({ mode: m })} />
              <span>
                <span className="block font-semibold text-brand-ink">{m === 'AUTOMATIC' ? 'Automatic' : 'Picked by hand'}</span>
                <span className="block text-xs text-brand-muted">{m === 'AUTOMATIC' ? 'Products that meet the conditions, kept up to date by themselves' : 'Exactly the products you choose, in your order'}</span>
              </span>
            </label>
          ))}
        </div>

        {form.mode === 'MANUAL' ? (
          <ProductPicker data={data} selected={form.productIds ?? []} onChange={(ids) => set({ productIds: ids })} />
        ) : (
          <div className="space-y-4">
            <fieldset>
              <legend className={labelCls}>Categories (none = any)</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {cats.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 rounded-full border border-brand-border px-3 py-1 text-sm">
                    <input type="checkbox" className="accent-brand-primary" checked={rule.categoryIds?.includes(c.id) ?? false} onChange={() => setRule({ categoryIds: toggle(rule.categoryIds, c.id) })} />
                    {c.name}
                  </label>
                ))}
              </div>
              {cats.filter((c) => rule.categoryIds?.includes(c.id)).map((c) => (
                <div key={c.id} className="mt-2 flex flex-wrap gap-2 pl-2">
                  {(c.subcategories ?? []).map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5 rounded-full border border-dashed border-brand-border px-2.5 py-0.5 text-xs">
                      <input type="checkbox" className="accent-brand-primary" checked={rule.subcategoryIds?.includes(s.id) ?? false} onChange={() => setRule({ subcategoryIds: toggle(rule.subcategoryIds, s.id) })} />
                      {c.name} → {s.name}
                    </label>
                  ))}
                </div>
              ))}
            </fieldset>
            <fieldset>
              <legend className={labelCls}>Brands (none = any)</legend>
              <div className="mt-1 flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                {brands.map((b) => (
                  <label key={b} className="flex items-center gap-1.5 rounded-full border border-brand-border px-2.5 py-0.5 text-xs">
                    <input type="checkbox" className="accent-brand-primary" checked={rule.brands?.includes(b) ?? false} onChange={() => setRule({ brands: toggle(rule.brands, b) })} />
                    {b}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <label className={labelCls}>
                Lowest price (₹)
                <input type="number" min={0} className={inputCls} value={rule.minPriceCents != null ? rule.minPriceCents / 100 : ''} onChange={(e) => setRule({ minPriceCents: e.target.value === '' ? undefined : Math.round(Number(e.target.value) * 100) })} />
              </label>
              <label className={labelCls}>
                Highest price (₹)
                <input type="number" min={0} className={inputCls} value={rule.maxPriceCents != null ? rule.maxPriceCents / 100 : ''} onChange={(e) => setRule({ maxPriceCents: e.target.value === '' ? undefined : Math.round(Number(e.target.value) * 100) })} />
              </label>
              <label className={labelCls}>
                Added in the last (days)
                <input type="number" min={0} className={inputCls} value={rule.newWithinDays ?? ''} onChange={(e) => setRule({ newWithinDays: e.target.value === '' ? undefined : Number(e.target.value) })} />
              </label>
              <label className="mt-6 flex items-center gap-2 text-sm text-brand-ink">
                <input type="checkbox" className="accent-brand-primary" checked={Boolean(rule.onlyDiscounted)} onChange={(e) => setRule({ onlyDiscounted: e.target.checked })} />
                Only items below MRP
              </label>
            </div>
            <fieldset>
              <legend className={labelCls}>Attribute conditions (for example Season is Winter)</legend>
              <div className="mt-1 space-y-2">
                {Object.entries(rule.attributes ?? {}).map(([key, values]) => {
                  const choice = attributeChoices.find((a) => a.key === key);
                  return (
                    <div key={key} className="rounded-lg border border-brand-border p-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-brand-ink">{choice?.label ?? key} is any of</span>
                        <button type="button" aria-label={`Remove ${choice?.label ?? key} condition`} className="rounded p-1 text-slate-400 hover:text-red-600" onClick={() => { const a = { ...rule.attributes }; delete a[key]; setRule({ attributes: a }); }}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {(choice?.options ?? values).map((o) => (
                          <label key={o} className="flex items-center gap-1 rounded-full border border-brand-border px-2 py-0.5 text-xs">
                            <input type="checkbox" className="accent-brand-primary" checked={values.includes(o)} onChange={() => setRule({ attributes: { ...rule.attributes, [key]: toggle(values, o) } })} />
                            {o}
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <select
                  className="h-9 rounded-lg border border-brand-border bg-white px-2 text-sm"
                  value=""
                  onChange={(e) => e.target.value && setRule({ attributes: { ...rule.attributes, [e.target.value]: [] } })}
                  aria-label="Add an attribute condition"
                >
                  <option value="">+ Add a condition…</option>
                  {attributeChoices.filter((a) => !(a.key in (rule.attributes ?? {}))).map((a) => (
                    <option key={a.key} value={a.key}>{a.label}</option>
                  ))}
                </select>
              </div>
            </fieldset>
            <label className={`${labelCls} max-w-sm`}>
              Order
              <select className={inputCls} value={rule.sort ?? 'FEATURED'} onChange={(e) => setRule({ sort: e.target.value as CollectionSort })}>
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <label className={`${labelCls} max-w-xs`}>
          Show at most (products)
          <input type="number" min={1} max={60} className={inputCls} value={form.productLimit ?? 24} onChange={(e) => set({ productLimit: Number(e.target.value) })} />
        </label>
      </Card>

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">4. Display dates</h2>
        <DateRangeFields startsAt={form.startsAt ?? null} endsAt={form.endsAt ?? null} onChange={(v) => set(v)} />
      </Card>

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-brand-ink">5. Preview</h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={runPreview}>
              <Eye className="h-4 w-4" /> Show matching products
            </Button>
            {savedId && (
              <Button type="button" size="sm" variant="outline" onClick={openStorefrontPreview}>
                Open in the store (preview)
              </Button>
            )}
          </div>
        </div>
        {preview && (
          <div>
            <p className="text-sm text-brand-ink">
              {preview.length
                ? `${preview.length} product${preview.length === 1 ? '' : 's'} would show now.`
                : 'No products match right now, so shoppers would not see this collection.'}
            </p>
            <ul className="mt-2 grid grid-cols-1 gap-x-6 divide-y divide-slate-100 md:grid-cols-2">
              {preview.map((p) => (
                <li key={p.id}><ProductLine p={p} /></li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <Feedback value={feedback} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => save('PUBLISHED')} disabled={busy}>
          <Plus className="h-4 w-4" /> {form.status === 'PUBLISHED' ? 'Save' : 'Publish'}
        </Button>
        <Button type="button" variant="outline" onClick={() => save('DRAFT')} disabled={busy}>
          {form.status === 'PUBLISHED' ? 'Unpublish (save as draft)' : 'Save as draft'}
        </Button>
        {savedId && (
          <Button type="button" variant="danger" onClick={remove} className="ml-auto">
            Delete collection
          </Button>
        )}
      </div>
    </div>
  );
}
