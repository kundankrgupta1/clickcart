'use client';

import { Button } from '@/components/ui/button';
import { Badge, Card } from '@/components/ui/primitives';
import { useAdminAuth } from '@/context/AuthContext';
import {
    createAdminHeroBanner,
    deleteAdminHeroBanner,
    fetchAdminHeroBanners,
    fetchAdminProducts,
    fetchCategories,
    STOREFRONT_URL,
    updateAdminHeroBanner,
    uploadImageToApi,
} from '@/lib/api-client';
import { formatMoney } from '@/lib/currency';
import { Category, HeroBanner, HeroLinkType, Product } from '@/lib/types';
import {
    CheckSquare,
    ExternalLink,
    Images,
    Search,
    Square,
    Trash2,
    UploadCloud,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

export default function AdminHeroBannersPage() {
    const { token } = useAdminAuth();

    const [banners, setBanners] = useState<HeroBanner[]>([]);
    const [categories, setCategories] = useState<Category[]>([]);
    const [products, setProducts] = useState<Product[]>([]);
    const [loading, setLoading] = useState(true);

    // Create form state
    const [title, setTitle] = useState('');
    const [subtitle, setSubtitle] = useState('');
    const [badgeText, setBadgeText] = useState('');
    const [imageR2Key, setImageR2Key] = useState('');
    const [imageUrl, setImageUrl] = useState('');
    const [linkType, setLinkType] = useState<HeroLinkType>('CATEGORY');
    const [targetCategorySlug, setTargetCategorySlug] = useState('');
    const [targetBrand, setTargetBrand] = useState('');
    const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
    const [productSearch, setProductSearch] = useState('');
    const [sortOrder, setSortOrder] = useState(0);

    const [uploading, setUploading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

    const loadAll = async () => {
        setLoading(true);
        try {
            const [bannerList, catList, prodList] = await Promise.all([
                fetchAdminHeroBanners(token),
                fetchCategories(),
                fetchAdminProducts(token),
            ]);
            setBanners(bannerList);
            setCategories(catList);
            setProducts(prodList);
            if (catList.length > 0 && !targetCategorySlug) {
                setTargetCategorySlug(catList[0].slug);
            }
        } catch (err) {
            setFeedback({
                type: 'err',
                msg: err instanceof Error ? err.message : 'Failed to load hero slider data',
            });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token]);

    const availableBrands = useMemo(() => {
        const set = new Set<string>();
        for (const p of products) {
            if (p.brand) set.add(p.brand);
        }
        return Array.from(set).sort();
    }, [products]);

    const filteredProducts = useMemo(() => {
        const t = productSearch.trim().toLowerCase();
        if (!t) return products;
        return products.filter(
            (p) =>
                p.title.toLowerCase().includes(t) ||
                p.brand.toLowerCase().includes(t) ||
                p.category?.name.toLowerCase().includes(t),
        );
    }, [products, productSearch]);

    const toggleProduct = (id: string) => {
        setSelectedProductIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
        );
    };

    const handleBannerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setUploading(true);
        setFeedback(null);
        try {
            const uploaded = await uploadImageToApi(file, 'banners', token);
            setImageR2Key(uploaded.r2Key);
            setImageUrl(uploaded.publicUrl);
            setFeedback({
                type: 'ok',
                msg: `Uploaded banner image to Cloudflare R2 (${uploaded.r2Key})`,
            });
        } catch (err) {
            setFeedback({
                type: 'err',
                msg: err instanceof Error ? err.message : 'Banner upload failed',
            });
        } finally {
            setUploading(false);
            e.target.value = '';
        }
    };

    const handleCreate = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        setFeedback(null);
        try {
            const created = await createAdminHeroBanner(
                {
                    title,
                    subtitle: subtitle || undefined,
                    badgeText: badgeText || undefined,
                    imageR2Key: imageR2Key || `external/${Date.now()}`,
                    imageUrl,
                    linkType,
                    targetCategorySlug: linkType === 'CATEGORY' ? targetCategorySlug : undefined,
                    targetBrand: linkType === 'BRAND' ? targetBrand : undefined,
                    targetProductIds: linkType === 'PRODUCTS' ? selectedProductIds : undefined,
                    sortOrder: Number(sortOrder),
                    isActive: true,
                },
                token,
            );
            setBanners((prev) => [...prev, created].sort((a, b) => a.sortOrder - b.sortOrder));
            setTitle('');
            setSubtitle('');
            setBadgeText('');
            setImageR2Key('');
            setImageUrl('');
            setSelectedProductIds([]);
            setFeedback({ type: 'ok', msg: `Hero slide "${created.title}" published to Storefront.` });
        } catch (err) {
            setFeedback({
                type: 'err',
                msg: err instanceof Error ? err.message : 'Could not publish hero banner',
            });
        } finally {
            setSaving(false);
        }
    };

    const toggleActive = async (b: HeroBanner) => {
        try {
            const updated = await updateAdminHeroBanner(
                b.id,
                {
                    title: b.title,
                    subtitle: b.subtitle ?? undefined,
                    badgeText: b.badgeText ?? undefined,
                    imageR2Key: b.imageR2Key,
                    imageUrl: b.imageUrl,
                    linkType: b.linkType,
                    targetCategorySlug: b.targetCategorySlug ?? undefined,
                    targetBrand: b.targetBrand ?? undefined,
                    targetProductIds: b.targetProductIds,
                    sortOrder: b.sortOrder,
                    isActive: !b.isActive,
                },
                token,
            );
            setBanners((prev) => prev.map((x) => (x.id === b.id ? updated : x)));
        } catch (err) {
            setFeedback({
                type: 'err',
                msg: err instanceof Error ? err.message : 'Failed to update slide status',
            });
        }
    };

    const handleDelete = async (id: string) => {
        try {
            await deleteAdminHeroBanner(id, token);
            setBanners((prev) => prev.filter((x) => x.id !== id));
        } catch (err) {
            setFeedback({
                type: 'err',
                msg: err instanceof Error ? err.message : 'Failed to delete banner',
            });
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-brand-ink">
                        Hero Slider Banner Builder
                    </h1>
                </div>
                <a
                    href={STOREFRONT_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-brand-border bg-white px-4 text-xs font-semibold text-brand-ink hover:bg-brand-subtle"
                >
                    Preview Storefront Slider
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
            </div>

            {feedback && (
                <div
                    role="status"
                    className={`rounded-xl border px-4 py-3 text-sm font-medium ${feedback.type === 'ok'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-900'
                        }`}
                >
                    {feedback.msg}
                </div>
            )}

            {/* Create Hero Banner Slide */}
            <form onSubmit={handleCreate}>
                <Card className="p-6 space-y-6">
                    <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
                        <Images className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                        Add New Hero Slide
                    </h2>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                        <div>
                            <label htmlFor="hb-title" className="block text-xs font-semibold text-brand-muted">
                                Slide Headline *
                            </label>
                            <input
                                id="hb-title"
                                required
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="e.g., Festive Electronics Sale"
                                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                            />
                        </div>

                        <div>
                            <label htmlFor="hb-sub" className="block text-xs font-semibold text-brand-muted">
                                Subtitle / Offer Tagline
                            </label>
                            <input
                                id="hb-sub"
                                value={subtitle}
                                onChange={(e) => setSubtitle(e.target.value)}
                                placeholder="e.g., Starting ₹14,999 with No-Cost EMI"
                                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                            />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor="hb-badge" className="block text-xs font-semibold text-brand-muted">
                                    Badge Text
                                </label>
                                <input
                                    id="hb-badge"
                                    value={badgeText}
                                    onChange={(e) => setBadgeText(e.target.value)}
                                    placeholder="Top Deal"
                                    className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                                />
                            </div>
                            <div>
                                <label htmlFor="hb-order" className="block text-xs font-semibold text-brand-muted">
                                    Slide Order
                                </label>
                                <input
                                    id="hb-order"
                                    type="number"
                                    min={0}
                                    value={sortOrder}
                                    onChange={(e) => setSortOrder(Number(e.target.value))}
                                    className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm tabular-nums"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Image Upload or URL */}
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                        <div className="lg:col-span-5">
                            <label className="flex h-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-brand-border bg-brand-subtle p-5 text-center hover:border-brand-primary">
                                <UploadCloud className="h-6 w-6 text-brand-primary" aria-hidden="true" />
                                <span className="mt-2 text-xs font-semibold text-brand-ink">
                                    {uploading
                                        ? 'Uploading to Cloudflare R2...'
                                        : 'Upload Wide Slider Image (1600×500 recommended)'}
                                </span>
                                <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/avif"
                                    onChange={handleBannerUpload}
                                    className="visually-hidden"
                                />
                            </label>
                        </div>

                        <div className="lg:col-span-7 space-y-2">
                            <label htmlFor="hb-url" className="block text-xs font-semibold text-brand-muted">
                                Banner Image URL (Auto-filled on R2 upload or paste HTTPS URL) *
                            </label>
                            <input
                                id="hb-url"
                                required
                                value={imageUrl}
                                onChange={(e) => setImageUrl(e.target.value)}
                                placeholder="https://..."
                                className="h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
                            />
                            {imageUrl && (
                                <div className="relative h-28 w-full overflow-hidden rounded-xl border border-brand-border bg-slate-100">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={imageUrl}
                                        alt={title || 'Banner preview'}
                                        className="h-full w-full object-cover"
                                    />
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Product Linking Mode */}
                    <div className="rounded-xl border border-brand-border bg-brand-subtle p-5 space-y-4">
                        <fieldset>
                            <legend className="text-xs font-bold uppercase tracking-wider text-brand-ink">
                                Link This Slide To Products By:
                            </legend>
                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                {[
                                    { value: 'CATEGORY', label: 'Category', desc: 'All products in a department' },
                                    { value: 'BRAND', label: 'Brand', desc: 'All products from one brand' },
                                    { value: 'PRODUCTS', label: 'Specific Products', desc: 'Hand-picked product selection' },
                                ].map((opt) => (
                                    <label
                                        key={opt.value}
                                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border bg-white p-3.5 ${linkType === opt.value
                                                ? 'border-brand-primary ring-1 ring-brand-primary'
                                                : 'border-brand-border'
                                            }`}
                                    >
                                        <input
                                            type="radio"
                                            name="linkType"
                                            checked={linkType === opt.value}
                                            onChange={() => setLinkType(opt.value as HeroLinkType)}
                                            className="mt-1 accent-brand-primary"
                                        />
                                        <div>
                                            <span className="block text-sm font-bold text-brand-ink">{opt.label}</span>
                                            <span className="text-xs text-brand-muted">{opt.desc}</span>
                                        </div>
                                    </label>
                                ))}
                            </div>
                        </fieldset>

                        {linkType === 'CATEGORY' && (
                            <div>
                                <label htmlFor="hb-cat" className="block text-xs font-semibold text-brand-muted">
                                    Target Category *
                                </label>
                                <select
                                    id="hb-cat"
                                    required
                                    value={targetCategorySlug}
                                    onChange={(e) => setTargetCategorySlug(e.target.value)}
                                    className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm font-semibold"
                                >
                                    {categories.map((cat) => (
                                        <option key={cat.id} value={cat.slug}>
                                            {cat.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        )}

                        {linkType === 'BRAND' && (
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label htmlFor="hb-brand-sel" className="block text-xs font-semibold text-brand-muted">
                                        Choose Existing Brand
                                    </label>
                                    <select
                                        id="hb-brand-sel"
                                        value={availableBrands.includes(targetBrand) ? targetBrand : ''}
                                        onChange={(e) => setTargetBrand(e.target.value)}
                                        className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                                    >
                                        <option value="">-- Select brand from catalog --</option>
                                        {availableBrands.map((b) => (
                                            <option key={b} value={b}>
                                                {b}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label htmlFor="hb-brand-txt" className="block text-xs font-semibold text-brand-muted">
                                        Or Type Brand Name *
                                    </label>
                                    <input
                                        id="hb-brand-txt"
                                        required
                                        value={targetBrand}
                                        onChange={(e) => setTargetBrand(e.target.value)}
                                        placeholder="e.g., Vektor Labs"
                                        className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                                    />
                                </div>
                            </div>
                        )}

                        {linkType === 'PRODUCTS' && (
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs font-semibold text-brand-ink">
                                        Select Specific Products ({selectedProductIds.length} selected)
                                    </span>
                                    <div className="relative w-full sm:w-64">
                                        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                                        <input
                                            type="search"
                                            value={productSearch}
                                            onChange={(e) => setProductSearch(e.target.value)}
                                            placeholder="Filter products..."
                                            className="h-9 w-full rounded-lg border border-brand-border bg-white pl-8 pr-3 text-xs"
                                        />
                                    </div>
                                </div>

                                {products.length === 0 ? (
                                    <p className="rounded-lg border border-brand-border bg-white p-4 text-xs text-brand-muted">
                                        No products in catalog yet. Create products first under &ldquo;Add Product&rdquo;.
                                    </p>
                                ) : (
                                    <div className="max-h-60 overflow-y-auto rounded-lg border border-brand-border bg-white divide-y divide-slate-100">
                                        {filteredProducts.map((prod) => {
                                            const checked = selectedProductIds.includes(prod.id);
                                            return (
                                                <button
                                                    key={prod.id}
                                                    type="button"
                                                    onClick={() => toggleProduct(prod.id)}
                                                    className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition-colors ${checked ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                                                        }`}
                                                >
                                                    <div className="flex items-center gap-2.5 min-w-0">
                                                        {checked ? (
                                                            <CheckSquare className="h-4 w-4 shrink-0 text-brand-primary" />
                                                        ) : (
                                                            <Square className="h-4 w-4 shrink-0 text-slate-300" />
                                                        )}
                                                        <div className="min-w-0">
                                                            <p className="truncate font-bold text-brand-ink">{prod.title}</p>
                                                            <p className="text-[11px] text-brand-muted">
                                                                {prod.brand} · {prod.category?.name}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <span className="tabular-nums font-semibold text-brand-ink">
                                                        {formatMoney(prod.basePriceCents)}
                                                    </span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex justify-end">
                        <Button type="submit" size="lg" disabled={saving}>
                            {saving ? 'Publishing Slide...' : 'Publish Hero Banner Slide'}
                        </Button>
                    </div>
                </Card>
            </form>

            {/* Active & Scheduled Slides List */}
            <Card className="overflow-hidden">
                <div className="border-b border-brand-border bg-white px-6 py-4">
                    <h2 className="text-base font-bold text-brand-ink">
                        Configured Hero Slides ({banners.length})
                    </h2>
                </div>

                {loading ? (
                    <div className="p-6 text-sm text-brand-muted">Loading banners...</div>
                ) : banners.length === 0 ? (
                    <div className="p-8 text-center text-sm text-brand-muted">
                        No hero slider banners yet. Use the form above to add your first Flipkart-style slide.
                    </div>
                ) : (
                    <div className="divide-y divide-slate-100">
                        {banners.map((b) => (
                            <div
                                key={b.id}
                                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
                            >
                                <div className="flex items-center gap-4 min-w-0">
                                    <div className="h-16 w-32 shrink-0 overflow-hidden rounded-lg border border-brand-border bg-slate-100">
                                        {/* eslint-disable-next-line @next/next/no-img-element */}
                                        <img
                                            src={b.imageUrl}
                                            alt={b.title}
                                            className="h-full w-full object-cover"
                                        />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-bold text-brand-ink">{b.title}</span>
                                            <Badge variant={b.isActive ? 'trust' : 'neutral'}>
                                                {b.isActive ? 'Active' : 'Hidden'}
                                            </Badge>
                                            <Badge variant="accent">{b.linkType}</Badge>
                                        </div>
                                        {b.subtitle && (
                                            <p className="mt-0.5 truncate text-xs text-brand-muted">{b.subtitle}</p>
                                        )}
                                        <p className="mt-1 font-mono text-[11px] text-brand-primary">
                                            Target: {b.targetUrl}
                                            {b.linkType === 'PRODUCTS' && b.linkedProducts?.length
                                                ? ` (${b.linkedProducts.length} product(s))`
                                                : ''}
                                        </p>
                                    </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                    <Button size="sm" variant="outline" onClick={() => toggleActive(b)}>
                                        {b.isActive ? 'Hide' : 'Activate'}
                                    </Button>
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(b.id)}
                                        aria-label={`Delete banner ${b.title}`}
                                        className="rounded-lg border border-brand-border p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </Card>
        </div>
    );
}
