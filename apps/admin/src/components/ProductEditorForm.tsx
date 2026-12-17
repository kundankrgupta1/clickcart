'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Layers, Plus, Sparkles, Trash2, UploadCloud } from 'lucide-react';
import {
  createAdminProduct,
  fetchCategories,
  updateAdminProduct,
  uploadImageToApi,
} from '@/lib/api-client';
import { useAdminAuth } from '@/context/AuthContext';
import { Category, Product, Subcategory } from '@/lib/types';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

interface DraftVariant {
  id?: string;
  sku: string;
  attributes: Record<string, string>;
  priceDollars: string;
  stockQuantity: number;
  lowStockThreshold: number;
}

export function ProductEditorForm({ initialProduct }: { initialProduct?: Product }) {
  const router = useRouter();
  const { token } = useAdminAuth();
  const isEdit = Boolean(initialProduct);

  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState(
    initialProduct?.categoryId || '',
  );
  const [selectedSubcategoryId, setSelectedSubcategoryId] = useState(
    initialProduct?.subcategoryId || '',
  );

  const [title, setTitle] = useState(initialProduct?.title || '');
  const [brand, setBrand] = useState(initialProduct?.brand || '');
  const [shortDescription, setShortDescription] = useState(
    initialProduct?.shortDescription || '',
  );
  const [description, setDescription] = useState(initialProduct?.description || '');
  const [basePriceDollars, setBasePriceDollars] = useState(
    initialProduct ? (initialProduct.basePriceCents / 100).toFixed(2) : '2499.00',
  );
  const [compareAtDollars, setCompareAtDollars] = useState(
    initialProduct?.compareAtCents ? (initialProduct.compareAtCents / 100).toFixed(2) : '',
  );
  const [returnPolicyDays, setReturnPolicyDays] = useState(
    initialProduct?.returnPolicyDays ?? 30,
  );
  const [warrantySummary, setWarrantySummary] = useState(
    initialProduct?.warrantySummary || '1 Year Manufacturer Warranty',
  );

  const [specs, setSpecs] = useState<Record<string, string | number | boolean>>(
    (initialProduct?.specifications as Record<string, string | number | boolean>) || {},
  );
  const [highlightsText, setHighlightsText] = useState(
    initialProduct?.highlights?.length
      ? initialProduct.highlights.join('\n')
      : 'Precision engineered build quality\nVerified quality inspection before dispatch',
  );
  const [boxText, setBoxText] = useState(
    initialProduct?.whatsInTheBox?.length
      ? initialProduct.whatsInTheBox.join('\n')
      : 'Main Product\nCare & Authenticity Card',
  );

  const [variants, setVariants] = useState<DraftVariant[]>(
    initialProduct?.variants?.length
      ? initialProduct.variants.map((v) => ({
          id: v.id,
          sku: v.sku,
          attributes: v.attributes || {},
          priceDollars: (v.priceCents / 100).toFixed(2),
          stockQuantity: v.stockQuantity,
          lowStockThreshold: v.lowStockThreshold,
        }))
      : [
          {
            sku: 'SKU-NEW-001',
            attributes: {},
            priceDollars: '2499.00',
            stockQuantity: 25,
            lowStockThreshold: 10,
          },
        ],
  );

  const [images, setImages] = useState<
    Array<{ r2Key: string; url: string; altText: string; isPrimary: boolean }>
  >(
    initialProduct?.images?.map((img) => ({
      r2Key: img.r2Key,
      url: img.url,
      altText: img.altText,
      isPrimary: img.isPrimary,
    })) || [],
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const resetVariantsForSchema = (
    slugPrefix: string,
    schema: Category['attributeSchema'],
    priceVal: string,
  ) => {
    const axes = schema.filter((f) => f.variantAxis);
    const defaultAttrs: Record<string, string> = {};
    for (const ax of axes) {
      if (ax.options && ax.options.length > 0) {
        defaultAttrs[ax.key] = ax.options[0];
      }
    }
    const prefix = slugPrefix.slice(0, 4).toUpperCase() || 'GEN';
    setVariants([
      {
        sku: `${prefix}-${Math.floor(100 + Math.random() * 900)}-01`,
        attributes: defaultAttrs,
        priceDollars: priceVal || '2499.00',
        stockQuantity: 25,
        lowStockThreshold: 10,
      },
    ]);
  };

  useEffect(() => {
    fetchCategories()
      .then((cats) => {
        setCategories(cats);
        if (!initialProduct && cats.length > 0 && !selectedCategoryId) {
          const firstCat = cats[0];
          const firstSub = firstCat.subcategories?.[0] || null;
          setSelectedCategoryId(firstCat.id);
          setSelectedSubcategoryId(firstSub?.id || '');
          const schema = firstSub?.attributeSchema || firstCat.attributeSchema;
          resetVariantsForSchema(firstSub?.slug || firstCat.slug, schema, basePriceDollars);
        }
      })
      .catch((err) => {
        setFeedback({
          type: 'err',
          msg: err instanceof Error ? err.message : 'Unable to load categories from API (:4000)',
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) || null,
    [categories, selectedCategoryId],
  );

  const subcategories: Subcategory[] = useMemo(
    () => activeCategory?.subcategories || [],
    [activeCategory],
  );

  const activeSubcategory = useMemo(
    () => subcategories.find((s) => s.id === selectedSubcategoryId) || null,
    [subcategories, selectedSubcategoryId],
  );

  const activeSchema = useMemo(
    () => activeSubcategory?.attributeSchema || activeCategory?.attributeSchema || [],
    [activeSubcategory, activeCategory],
  );

  const specFields = useMemo(
    () => activeSchema.filter((f) => !f.variantAxis),
    [activeSchema],
  );
  const variantAxes = useMemo(
    () => activeSchema.filter((f) => f.variantAxis),
    [activeSchema],
  );

  const handleCategoryChange = (catId: string) => {
    setSelectedCategoryId(catId);
    setSpecs({});
    const nextCat = categories.find((c) => c.id === catId);
    const nextSub = nextCat?.subcategories?.[0] || null;
    setSelectedSubcategoryId(nextSub?.id || '');
    const schema = nextSub?.attributeSchema || nextCat?.attributeSchema || [];
    resetVariantsForSchema(nextSub?.slug || nextCat?.slug || 'GEN', schema, basePriceDollars);
  };

  const handleSubcategoryChange = (subId: string) => {
    setSelectedSubcategoryId(subId);
    setSpecs({});
    const nextSub = subcategories.find((s) => s.id === subId);
    const schema = nextSub?.attributeSchema || activeCategory?.attributeSchema || [];
    resetVariantsForSchema(nextSub?.slug || activeCategory?.slug || 'GEN', schema, basePriceDollars);
  };

  const addVariantRow = () => {
    const defaultAttrs: Record<string, string> = {};
    for (const ax of variantAxes) {
      if (ax.options && ax.options.length > 0) {
        defaultAttrs[ax.key] = ax.options[0];
      }
    }
    const prefix = (activeSubcategory?.slug || activeCategory?.slug || 'GEN')
      .slice(0, 4)
      .toUpperCase();
    setVariants((prev) => [
      ...prev,
      {
        sku: `${prefix}-${Math.floor(100 + Math.random() * 900)}-0${prev.length + 1}`,
        attributes: defaultAttrs,
        priceDollars: basePriceDollars || '2499.00',
        stockQuantity: 15,
        lowStockThreshold: 10,
      },
    ]);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const uploaded = await uploadImageToApi(file, 'products', token);
      setImages((prev) => [
        ...prev,
        {
          r2Key: uploaded.r2Key,
          url: uploaded.publicUrl,
          altText: title || file.name,
          isPrimary: prev.length === 0,
        },
      ]);
      setFeedback({
        type: 'ok',
        msg: `Uploaded ${file.name} to Cloudflare R2.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Product image upload failed',
      });
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCategory) return;
    setSaving(true);
    setFeedback(null);

    const payload = {
      categoryId: activeCategory.id,
      subcategoryId: activeSubcategory?.id || undefined,
      title,
      brand,
      shortDescription,
      description,
      basePriceCents: Math.round(Number(basePriceDollars) * 100),
      compareAtCents: compareAtDollars ? Math.round(Number(compareAtDollars) * 100) : null,
      currency: 'INR',
      specifications: specs,
      highlights: highlightsText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      whatsInTheBox: boxText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
      returnPolicyDays,
      warrantySummary,
      isFeatured: true,
      images: images.map((img, idx) => ({ ...img, sortOrder: idx, isPrimary: idx === 0 })),
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        attributes: v.attributes,
        priceCents: Math.round(Number(v.priceDollars) * 100),
        stockQuantity: Number(v.stockQuantity),
        lowStockThreshold: Number(v.lowStockThreshold),
        isActive: true,
      })),
    };

    try {
      const saved = initialProduct
        ? await updateAdminProduct(initialProduct.id, payload, token)
        : await createAdminProduct(payload, token);
      setFeedback({
        type: 'ok',
        msg: `${isEdit ? 'Updated' : 'Created'} "${saved.title}"! Redirecting to Inventory...`,
      });
      router.push('/products');
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to save product',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="accent">Flipkart / Amazon Subcategory Rules</Badge>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-brand-ink">
          {isEdit ? `Edit Product: ${initialProduct?.title}` : 'Create New Product & Bulk SKUs'}
        </h1>
        <p className="mt-1 text-sm text-brand-muted">
          Choose a Category and Subcategory to adapt variant axes and specification fields automatically.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card className="p-6">
          <h2 className="text-base font-bold text-brand-ink">
            1. Department, Subcategory &amp; Core Details
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="prod-cat" className="block text-xs font-semibold text-brand-muted">
                Category *
              </label>
              <select
                id="prod-cat"
                value={selectedCategoryId}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm font-semibold text-brand-ink"
              >
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-subcat" className="block text-xs font-semibold text-brand-muted">
                Subcategory (Drives Variant &amp; Spec Fields) *
              </label>
              <select
                id="prod-subcat"
                value={selectedSubcategoryId}
                onChange={(e) => handleSubcategoryChange(e.target.value)}
                disabled={subcategories.length === 0}
                className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm font-semibold text-brand-ink"
              >
                {subcategories.length === 0 ? (
                  <option value="">Standard {activeCategory?.name}</option>
                ) : (
                  subcategories.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="prod-title" className="block text-xs font-semibold text-brand-muted">
                Product Title *
              </label>
              <input
                id="prod-title"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Embellished Sequinned Saree with Unstitched Blouse"
                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prod-brand" className="block text-xs font-semibold text-brand-muted">
                Brand / Maker *
              </label>
              <input
                id="prod-brand"
                required
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="e.g., Sangria"
                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prod-price" className="block text-xs font-semibold text-brand-muted">
                Base Price (INR ₹) *
              </label>
              <input
                id="prod-price"
                type="number"
                step="0.01"
                min="0"
                required
                value={basePriceDollars}
                onChange={(e) => setBasePriceDollars(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="prod-compare" className="block text-xs font-semibold text-brand-muted">
                Compare-at MRP (INR ₹, Optional)
              </label>
              <input
                id="prod-compare"
                type="number"
                step="0.01"
                min="0"
                value={compareAtDollars}
                onChange={(e) => setCompareAtDollars(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm tabular-nums"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="prod-short" className="block text-xs font-semibold text-brand-muted">
                Short Summary *
              </label>
              <input
                id="prod-short"
                required
                value={shortDescription}
                onChange={(e) => setShortDescription(e.target.value)}
                placeholder="One-sentence value proposition shown on product cards"
                className="mt-1 h-11 w-full rounded-lg border border-brand-border px-3 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="prod-desc" className="block text-xs font-semibold text-brand-muted">
                Full Description *
              </label>
              <textarea
                id="prod-desc"
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-lg border border-brand-border p-3 text-sm"
              />
            </div>
          </div>
        </Card>

        {activeCategory && (
          <Card className="border-blue-200 bg-blue-50/20 p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
                <Sparkles className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                2. {activeSubcategory ? `${activeCategory.name} → ${activeSubcategory.name}` : activeCategory.name} Specifications
              </h2>
              <Badge variant="accent">{specFields.length} dynamic fields</Badge>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {specFields.map((field) => (
                <div
                  key={field.key}
                  className={field.type === 'textarea' ? 'sm:col-span-2' : undefined}
                >
                  {field.type === 'boolean' ? (
                    <label className="mt-2 flex cursor-pointer items-center gap-2.5 text-sm font-medium text-brand-ink">
                      <input
                        type="checkbox"
                        checked={Boolean(specs[field.key])}
                        onChange={(e) =>
                          setSpecs((prev) => ({ ...prev, [field.key]: e.target.checked }))
                        }
                        className="h-4 w-4 rounded accent-brand-primary"
                      />
                      {field.label}
                    </label>
                  ) : (
                    <>
                      <label
                        htmlFor={`spec-${field.key}`}
                        className="block text-xs font-semibold text-brand-muted"
                      >
                        {field.label} {field.required ? '*' : ''}
                      </label>
                      {field.type === 'select' ? (
                        <select
                          id={`spec-${field.key}`}
                          required={field.required}
                          value={String(specs[field.key] ?? '')}
                          onChange={(e) =>
                            setSpecs((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                        >
                          <option value="">Select {field.label}...</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : field.type === 'textarea' ? (
                        <textarea
                          id={`spec-${field.key}`}
                          required={field.required}
                          rows={2}
                          placeholder={field.placeholder}
                          value={String(specs[field.key] ?? '')}
                          onChange={(e) =>
                            setSpecs((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="mt-1 w-full rounded-lg border border-brand-border bg-white p-3 text-sm"
                        />
                      ) : (
                        <input
                          id={`spec-${field.key}`}
                          type={field.type === 'number' ? 'number' : 'text'}
                          required={field.required}
                          placeholder={field.placeholder}
                          value={String(specs[field.key] ?? '')}
                          onChange={(e) =>
                            setSpecs((prev) => ({
                              ...prev,
                              [field.key]:
                                field.type === 'number' ? Number(e.target.value) : e.target.value,
                            }))
                          }
                          className="mt-1 h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                        />
                      )}
                    </>
                  )}
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
                <Layers className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                3. Bulk SKU &amp; Variant Inventory
              </h2>
              <p className="text-xs text-brand-muted">
                Variant axes automatically match {activeSubcategory?.name || activeCategory?.name || 'category'} rules.
              </p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={addVariantRow}>
              <Plus className="h-4 w-4" />
              Add Variant Row
            </Button>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-brand-border bg-brand-subtle uppercase text-brand-muted">
                <tr>
                  <th className="px-3 py-2.5">SKU Code</th>
                  {variantAxes.map((ax) => (
                    <th key={ax.key} className="px-3 py-2.5">{ax.label}</th>
                  ))}
                  <th className="px-3 py-2.5">Price (₹)</th>
                  <th className="px-3 py-2.5">Stock Qty</th>
                  <th className="px-3 py-2.5">Alert Threshold</th>
                  <th className="px-3 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {variants.map((v, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2.5">
                      <input
                        required
                        value={v.sku}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx].sku = e.target.value;
                          setVariants(next);
                        }}
                        className="h-9 w-36 rounded border border-brand-border px-2 font-mono text-xs"
                      />
                    </td>
                    {variantAxes.map((ax) => (
                      <td key={ax.key} className="px-3 py-2.5">
                        <select
                          value={v.attributes[ax.key] || ''}
                          onChange={(e) => {
                            const next = [...variants];
                            next[idx].attributes = {
                              ...next[idx].attributes,
                              [ax.key]: e.target.value,
                            };
                            setVariants(next);
                          }}
                          className="h-9 rounded border border-brand-border bg-white px-2 text-xs"
                        >
                          <option value="">Select</option>
                          {(ax.options || []).map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      </td>
                    ))}
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        step="0.01"
                        required
                        value={v.priceDollars}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx].priceDollars = e.target.value;
                          setVariants(next);
                        }}
                        className="h-9 w-24 rounded border border-brand-border px-2 tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={0}
                        required
                        value={v.stockQuantity}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx].stockQuantity = Number(e.target.value);
                          setVariants(next);
                        }}
                        className="h-9 w-20 rounded border border-brand-border px-2 tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={0}
                        required
                        value={v.lowStockThreshold}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx].lowStockThreshold = Number(e.target.value);
                          setVariants(next);
                        }}
                        className="h-9 w-20 rounded border border-brand-border px-2 tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {variants.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setVariants(variants.filter((_, i) => i !== idx))}
                          aria-label="Remove variant"
                          className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
              <UploadCloud className="h-4 w-4 text-brand-primary" aria-hidden="true" />
              4. Cloudflare R2 Media Hosting
            </h2>
            <p className="mt-1 text-xs text-brand-muted">
              Uploads high-resolution product images directly to Cloudflare R2 (`personal-vault`).
            </p>
            <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-brand-border bg-brand-subtle p-5 text-center hover:border-brand-primary">
              <UploadCloud className="h-6 w-6 text-brand-primary" />
              <span className="mt-2 text-xs font-semibold text-brand-ink">
                {uploading ? 'Uploading to R2...' : 'Select product image to upload to R2'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif"
                onChange={handleFileUpload}
                className="visually-hidden"
              />
            </label>
            {images.length > 0 && (
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                {images.map((img, i) => (
                  <div key={i} className="relative overflow-hidden rounded-lg border border-brand-border bg-slate-50 p-1">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={img.url} alt={img.altText} className="h-20 w-full object-contain" />
                    <button
                      type="button"
                      onClick={() => setImages(images.filter((_, idx) => idx !== i))}
                      aria-label="Remove uploaded image"
                      className="absolute right-1 top-1 rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-red-600 shadow"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-base font-bold text-brand-ink">5. Rich A+ Content &amp; Policies</h2>
            <div>
              <label htmlFor="prod-hl" className="block text-xs font-semibold text-brand-muted">
                Key Highlights (one per line)
              </label>
              <textarea
                id="prod-hl"
                rows={3}
                value={highlightsText}
                onChange={(e) => setHighlightsText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-brand-border p-2.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="prod-box" className="block text-xs font-semibold text-brand-muted">
                What&apos;s in the Box (one per line)
              </label>
              <textarea
                id="prod-box"
                rows={2}
                value={boxText}
                onChange={(e) => setBoxText(e.target.value)}
                className="mt-1 w-full rounded-lg border border-brand-border p-2.5 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="prod-ret" className="block text-xs font-semibold text-brand-muted">
                  Return Window (days)
                </label>
                <input
                  id="prod-ret"
                  type="number"
                  value={returnPolicyDays}
                  onChange={(e) => setReturnPolicyDays(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prod-war" className="block text-xs font-semibold text-brand-muted">
                  Warranty / Care Summary
                </label>
                <input
                  id="prod-war"
                  value={warrantySummary}
                  onChange={(e) => setWarrantySummary(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
            </div>
          </Card>
        </div>

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={() => router.push('/products')}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={saving}>
            {saving
              ? isEdit
                ? 'Saving Changes...'
                : 'Publishing Product...'
              : isEdit
                ? 'Save Product Changes'
                : 'Publish Product to Storefront'}
          </Button>
        </div>
      </form>
    </div>
  );
}
