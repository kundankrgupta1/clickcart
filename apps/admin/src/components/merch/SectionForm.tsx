'use client';

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { AdminSection, BannerItem, SectionConfig, SectionInput, SectionLayout } from '@/lib/api-client';
import { Button } from '@/components/ui/button';
import { DateRangeFields, ImageField, inputCls, labelCls, LinkPicker, MerchData, ProductPicker } from './shared';

/** The predefined layouts, described for admins (FR-STF-001). */
export const LAYOUTS: Array<{ value: SectionLayout; name: string; description: string }> = [
  { value: 'HERO_SLIDER', name: 'Hero slider', description: 'Large rotating banners at the top of a page.' },
  { value: 'FULL_BANNER', name: 'Full-width banner', description: 'One wide promotional image.' },
  { value: 'PROMO_CARDS_2', name: 'Two promotional cards', description: 'Two banners side by side.' },
  { value: 'PROMO_CARDS_3', name: 'Three promotional cards', description: 'Three banners in a row.' },
  { value: 'CATEGORY_TILES', name: 'Category tiles', description: 'Shortcuts to departments or subcategories, with photos.' },
  { value: 'COLLECTION_CARDS', name: 'Collection cards', description: 'Cards that open collections such as Wedding Edit.' },
  { value: 'PRODUCT_GRID', name: 'Product grid', description: 'Products from a collection or picked by hand, in rows.' },
  { value: 'PRODUCT_CAROUSEL', name: 'Product carousel', description: 'A sideways-scrolling row of products.' },
  { value: 'BRAND_SPOTLIGHT', name: 'Brand spotlight', description: 'One brand with a banner and its products.' },
  { value: 'CAMPAIGN_SHOWCASE', name: 'Campaign showcase', description: 'Cards for live festival and sale campaigns.' },
];
export const layoutName = (l: SectionLayout) => LAYOUTS.find((x) => x.value === l)?.name ?? l;

const BANNERS: SectionLayout[] = ['HERO_SLIDER', 'FULL_BANNER', 'PROMO_CARDS_2', 'PROMO_CARDS_3'];
const PRODUCTS: SectionLayout[] = ['PRODUCT_GRID', 'PRODUCT_CAROUSEL'];

const toggle = (list: string[] | undefined, v: string) => ((list ?? []).includes(v) ? (list ?? []).filter((x) => x !== v) : [...(list ?? []), v]);

function BannerItems({ data, items, onChange, single }: { data: MerchData; items: BannerItem[]; onChange: (v: BannerItem[]) => void; single: boolean }) {
  const update = (i: number, patch: Partial<BannerItem>) => onChange(items.map((it, j) => (j === i ? { ...it, ...patch } : it)));
  const move = (i: number, by: number) => {
    const next = [...items];
    const [x] = next.splice(i, 1);
    next.splice(i + by, 0, x);
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {items.map((it, i) => (
        <div key={i} className="rounded-lg border border-brand-border p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-brand-ink">Banner {i + 1}</p>
            <span className="flex items-center">
              {!single && (
                <>
                  <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-brand-muted disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-brand-muted disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                </>
              )}
              <button type="button" aria-label={`Remove banner ${i + 1}`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="rounded p-1 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <ImageField label="Image *" url={it.imageUrl || null} onChange={(v) => update(i, { imageUrl: v?.imageUrl ?? '', imageR2Key: v?.imageR2Key })} />
            <div className="space-y-2">
              <label className={labelCls}>
                Heading
                <input className={inputCls} value={it.title ?? ''} onChange={(e) => update(i, { title: e.target.value })} />
              </label>
              <label className={labelCls}>
                Line below
                <input className={inputCls} value={it.subtitle ?? ''} onChange={(e) => update(i, { subtitle: e.target.value })} />
              </label>
              <label className={labelCls}>
                Small label (for example Festive offer)
                <input className={inputCls} value={it.badge ?? ''} onChange={(e) => update(i, { badge: e.target.value })} />
              </label>
            </div>
          </div>
          <div className="mt-3">
            <LinkPicker data={data} value={it.link} onChange={(link) => update(i, { link })} />
          </div>
        </div>
      ))}
      {(!single || items.length === 0) && (
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([...items, { imageUrl: '' }])}>
          <Plus className="h-4 w-4" /> Add a banner
        </Button>
      )}
    </div>
  );
}

/** Edits one section: what it shows, its heading, dates, and sponsorship. */
export function SectionForm({
  data,
  initial,
  layout,
  pageKind,
  onSave,
  onCancel,
}: {
  data: MerchData;
  initial?: AdminSection;
  layout: SectionLayout;
  pageKind: 'HOME' | 'VERTICAL' | 'CAMPAIGN';
  onSave: (input: SectionInput) => Promise<void>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? '');
  const [subtitle, setSubtitle] = useState(initial?.subtitle ?? '');
  const [config, setConfig] = useState<SectionConfig>(initial?.config ?? (layout === 'HERO_SLIDER' && pageKind === 'HOME' ? { useHeroBanners: true } : {}));
  const [isActive, setIsActive] = useState(initial?.isActive ?? true);
  const [dates, setDates] = useState({ startsAt: initial?.startsAt ?? null, endsAt: initial?.endsAt ?? null });
  const [isSponsored, setIsSponsored] = useState(initial?.isSponsored ?? false);
  const [sponsorName, setSponsorName] = useState(initial?.sponsorName ?? '');
  const [source, setSource] = useState<'collection' | 'products'>(initial?.config?.productIds?.length ? 'products' : 'collection');
  const [busy, setBusy] = useState(false);
  const cfg = (patch: Partial<SectionConfig>) => setConfig((c) => ({ ...c, ...patch }));

  const submit = async () => {
    setBusy(true);
    const c: SectionConfig = { ...config };
    if (PRODUCTS.includes(layout)) {
      if (source === 'collection') delete c.productIds;
      else delete c.collectionId;
    }
    try {
      await onSave({ layout, title, subtitle, config: c, isActive, ...dates, isSponsored, sponsorName: isSponsored ? sponsorName : undefined });
    } finally {
      setBusy(false);
    }
  };

  const cats = data.categories.filter((c) => c.vertical);

  return (
    <div className="space-y-5 rounded-xl border border-brand-primary/40 bg-white p-5">
      <p className="text-base font-bold text-brand-ink">{initial ? 'Edit' : 'New'} section: {layoutName(layout)}</p>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className={labelCls}>
          Heading shown above it (optional)
          <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className={labelCls}>
          Line below the heading (optional)
          <input className={inputCls} value={subtitle} onChange={(e) => setSubtitle(e.target.value)} />
        </label>
      </div>

      {BANNERS.includes(layout) && (
        <div className="space-y-3">
          {layout === 'HERO_SLIDER' && (
            <label className="flex items-center gap-2 text-sm text-brand-ink">
              <input type="checkbox" className="accent-brand-primary" checked={Boolean(config.useHeroBanners)} onChange={(e) => cfg({ useHeroBanners: e.target.checked })} />
              Use the Hero Slider Banners (managed on their own admin page)
            </label>
          )}
          {!config.useHeroBanners && (
            <BannerItems data={data} items={config.items ?? []} single={layout === 'FULL_BANNER'} onChange={(items) => cfg({ items })} />
          )}
          <p className="text-xs text-brand-muted">A banner whose destination is missing, ended or has no products is not shown.</p>
        </div>
      )}

      {PRODUCTS.includes(layout) && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-3 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" className="accent-brand-primary" checked={source === 'collection'} onChange={() => setSource('collection')} /> From a collection
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" className="accent-brand-primary" checked={source === 'products'} onChange={() => setSource('products')} /> Pick products
            </label>
          </div>
          {source === 'collection' ? (
            <label className={`${labelCls} max-w-md`}>
              Collection
              <select className={inputCls} value={config.collectionId ?? ''} onChange={(e) => cfg({ collectionId: e.target.value || undefined })}>
                <option value="">Choose…</option>
                {data.options.collections.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}{c.live ? '' : ' (not live)'}</option>
                ))}
              </select>
            </label>
          ) : (
            <ProductPicker data={data} selected={config.productIds ?? []} onChange={(productIds) => cfg({ productIds })} max={60} />
          )}
          <label className={`${labelCls} max-w-xs`}>
            Show at most
            <input type="number" min={1} max={60} className={inputCls} value={config.limit ?? 12} onChange={(e) => cfg({ limit: Number(e.target.value) })} />
          </label>
          {pageKind === 'VERTICAL' && <p className="text-xs text-brand-muted">On a vertical page, only that vertical&apos;s products are shown.</p>}
        </div>
      )}

      {layout === 'CATEGORY_TILES' && (
        <div className="space-y-2">
          <p className="text-xs text-brand-muted">
            Tick nothing to show {pageKind === 'VERTICAL' ? "this vertical's subcategories" : 'every enabled department'}. Empty departments never show.
          </p>
          {cats.map((c) => (
            <div key={c.id}>
              <label className="flex items-center gap-2 text-sm font-semibold text-brand-ink">
                <input type="checkbox" className="accent-brand-primary" checked={config.categoryIds?.includes(c.id) ?? false} onChange={() => cfg({ categoryIds: toggle(config.categoryIds, c.id) })} />
                {c.name}
              </label>
              <div className="ml-6 flex flex-wrap gap-2">
                {(c.subcategories ?? []).map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-xs text-brand-muted">
                    <input type="checkbox" className="accent-brand-primary" checked={config.subcategoryIds?.includes(s.id) ?? false} onChange={() => cfg({ subcategoryIds: toggle(config.subcategoryIds, s.id) })} />
                    {s.name}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {layout === 'COLLECTION_CARDS' && (
        <fieldset>
          <legend className={labelCls}>Collections to show</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {data.options.collections.map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-full border border-brand-border px-3 py-1 text-sm">
                <input type="checkbox" className="accent-brand-primary" checked={config.collectionIds?.includes(c.id) ?? false} onChange={() => cfg({ collectionIds: toggle(config.collectionIds, c.id) })} />
                {c.name}{c.live ? '' : ' (not live)'}
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {layout === 'BRAND_SPOTLIGHT' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="space-y-3">
            <label className={labelCls}>
              Brand *
              <select className={inputCls} value={config.brand ?? ''} onChange={(e) => cfg({ brand: e.target.value || undefined })}>
                <option value="">Choose…</option>
                {data.options.brands.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </label>
            <label className={labelCls}>
              Products to show
              <input type="number" min={1} max={24} className={inputCls} value={config.limit ?? 8} onChange={(e) => cfg({ limit: Number(e.target.value) })} />
            </label>
          </div>
          <ImageField label="Brand image (optional)" url={config.imageUrl} aspect="aspect-[4/3]" onChange={(v) => cfg({ imageUrl: v?.imageUrl, imageR2Key: v?.imageR2Key })} />
        </div>
      )}

      {layout === 'CAMPAIGN_SHOWCASE' && (
        <fieldset>
          <legend className={labelCls}>Campaigns (tick none to show every live campaign)</legend>
          <div className="mt-1 flex flex-wrap gap-2">
            {data.options.campaigns.map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-full border border-brand-border px-3 py-1 text-sm">
                <input type="checkbox" className="accent-brand-primary" checked={config.campaignIds?.includes(c.id) ?? false} onChange={() => cfg({ campaignIds: toggle(config.campaignIds, c.id) })} />
                {c.title}{c.live ? '' : ' (not live)'}
              </label>
            ))}
            {!data.options.campaigns.length && <p className="text-xs text-brand-muted">No campaigns yet. Ended campaigns disappear by themselves.</p>}
          </div>
        </fieldset>
      )}

      <div className="space-y-3 border-t border-brand-border pt-4">
        <label className="flex items-center gap-2 text-sm text-brand-ink">
          <input type="checkbox" className="accent-brand-primary" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Show this section
        </label>
        <DateRangeFields startsAt={dates.startsAt} endsAt={dates.endsAt} onChange={setDates} hint="Optional: limit this section to a festival or sale period." />
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex items-center gap-2 text-sm text-brand-ink">
            <input type="checkbox" className="accent-brand-primary" checked={isSponsored} onChange={(e) => setIsSponsored(e.target.checked)} />
            Paid placement (shown with a &quot;Sponsored&quot; label)
          </label>
          {isSponsored && (
            <label className={`${labelCls} w-64`}>
              Sponsor&apos;s name *
              <input className={inputCls} value={sponsorName} onChange={(e) => setSponsorName(e.target.value)} />
            </label>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={submit} disabled={busy}>
          {busy ? 'Saving…' : 'Save section'}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
