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
import { VariantGenerator } from '@/components/VariantGenerator';

interface DraftVariant {
  id?: string;
  sku: string;
  attributes: Record<string, string>;
  priceDollars: string;
  /** Per-SKU MRP (₹); empty = use the product MRP. */
  mrpDollars: string;
  barcode: string;
  weightGrams: string;
  isActive: boolean;
  stockQuantity: number;
  lowStockThreshold: number;
}

const newVariant = (sku: string, attributes: Record<string, string>, priceDollars: string): DraftVariant => ({
  sku,
  attributes,
  priceDollars,
  mrpDollars: '',
  barcode: '',
  weightGrams: '',
  isActive: true,
  stockQuantity: 0,
  lowStockThreshold: 10,
});

const toPaise = (rupees: string) => (rupees.trim() === '' ? null : Math.round(Number(rupees) * 100));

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
    initialProduct?.returnPolicyDays ?? 7,
  );
  // FR-RET-001 (owner decision 2027-01-01): returns and replacement on by default, set per product.
  const [returnable, setReturnable] = useState(initialProduct?.returnable ?? true);
  const [replaceable, setReplaceable] = useState(initialProduct?.replaceable ?? true);
  const [warrantySummary, setWarrantySummary] = useState(
    initialProduct?.warrantySummary || '1 Year Manufacturer Warranty',
  );
  // FR-TAX-001 (owner decision 2026-12-31): HSN/SAC is typed in; GST comes from the chosen slab.
  const [hsnCode, setHsnCode] = useState(initialProduct?.hsnCode ?? '');
  const [gstSlab, setGstSlab] = useState<string>(initialProduct?.gstRateBps == null ? '' : String(initialProduct.gstRateBps));
  const hsnValid = /^(|\d{4}|\d{6}|\d{8})$/.test(hsnCode.trim());

  const [shipping, setShipping] = useState({
    deadWeightGrams: initialProduct?.deadWeightGrams ?? 500,
    lengthCm: initialProduct?.lengthCm ?? 20,
    breadthCm: initialProduct?.breadthCm ?? 15,
    heightCm: initialProduct?.heightCm ?? 5,
    isFragile: initialProduct?.isFragile ?? false,
    codAllowed: initialProduct?.codAllowed ?? false,
    minPrepDays: initialProduct?.minPrepDays ?? 1,
  });
  const volumetricKg = (Number(shipping.lengthCm) * Number(shipping.breadthCm) * Number(shipping.heightCm)) / 5000;
  const chargeableKg = Math.max(Number(shipping.deadWeightGrams) / 1000, volumetricKg);
  const [specs, setSpecs] = useState<Record<string, string | number | boolean | string[]>>(
    (initialProduct?.specifications as Record<string, string | number | boolean | string[]>) || {},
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
          mrpDollars: v.mrpCents != null ? (v.mrpCents / 100).toFixed(2) : '',
          barcode: v.barcode ?? '',
          weightGrams: v.weightGrams != null ? String(v.weightGrams) : '',
          isActive: v.isActive !== false,
          stockQuantity: v.stockQuantity,
          lowStockThreshold: v.lowStockThreshold,
        }))
      : [newVariant('SKU-NEW-001', {}, '2499.00')],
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
  /** FR-BIZ-001: the product's category belongs to a vertical that is switched off. */
  const [verticalOff, setVerticalOff] = useState(false);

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
    setVariants([newVariant(`${prefix}-${Math.floor(100 + Math.random() * 900)}-01`, defaultAttrs, priceVal || '2499.00')]);
  };

  useEffect(() => {
    fetchCategories()
      .then((cats) => {
        // Only enabled verticals are listed. An existing product in a switched-off vertical keeps
        // its own category so it can still be edited or archived (the API allows that, not moves in).
        if (initialProduct && !cats.some((c) => c.id === initialProduct.categoryId) && initialProduct.category) {
          setVerticalOff(true);
          cats = [...cats, { ...initialProduct.category, subcategories: initialProduct.subcategory ? [initialProduct.subcategory] : [] }];
        }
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
    () => (activeSubcategory?.attributeSchema?.length ? activeSubcategory.attributeSchema : activeCategory?.attributeSchema) || [],
    [activeSubcategory, activeCategory],
  );

  const specFields = useMemo(
    () => activeSchema.filter((f) => !f.variantAxis && f.active !== false),
    [activeSchema],
  );
  const variantAxes = useMemo(
    () => activeSchema.filter((f) => f.variantAxis && f.active !== false),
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
      newVariant(`${prefix}-${Math.floor(100 + Math.random() * 900)}-0${prev.length + 1}`, defaultAttrs, basePriceDollars || '2499.00'),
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
      returnable,
      replaceable,
      warrantySummary,
      hsnCode: hsnCode.trim() || null,
      gstRateBps: gstSlab === '' ? null : Number(gstSlab),
      isFeatured: true,
      deadWeightGrams: Math.round(Number(shipping.deadWeightGrams)),
      lengthCm: Number(shipping.lengthCm),
      breadthCm: Number(shipping.breadthCm),
      heightCm: Number(shipping.heightCm),
      isFragile: shipping.isFragile,
      codAllowed: shipping.codAllowed,
      minPrepDays: Math.round(Number(shipping.minPrepDays)),
      images: images.map((img, idx) => ({ ...img, sortOrder: idx, isPrimary: idx === 0 })),
      variants: variants.map((v) => ({
        id: v.id,
        sku: v.sku,
        attributes: v.attributes,
        priceCents: Math.round(Number(v.priceDollars) * 100),
        mrpCents: toPaise(v.mrpDollars),
        barcode: v.barcode.trim() || null,
        weightGrams: v.weightGrams.trim() === '' ? null : Math.round(Number(v.weightGrams)),
        lowStockThreshold: Number(v.lowStockThreshold),
        isActive: v.isActive,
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
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-brand-ink">
          {isEdit ? `Edit Product: ${initialProduct?.title}` : 'Create New Product & Bulk SKUs'}
        </h1>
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

      {verticalOff && (
        <p className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
          This product's business vertical is switched off, so shoppers cannot see it. You can still edit or archive it
          here. To sell it again, switch the vertical on in Business Settings.
        </p>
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
                      {field.type === 'multiselect' ? (
                        <div className="mt-1 flex flex-wrap gap-2">
                          {(field.options || []).map((opt) => {
                            const cur = specs[field.key];
                            const list = Array.isArray(cur)
                              ? cur
                              : String(cur ?? '').split(',').map((x) => x.trim()).filter(Boolean);
                            const on = list.includes(opt);
                            return (
                              <label
                                key={opt}
                                className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${on ? 'border-brand-primary bg-brand-primary/10 text-brand-ink' : 'border-brand-border bg-white text-brand-muted'}`}
                              >
                                <input
                                  type="checkbox"
                                  className="h-3.5 w-3.5 accent-brand-primary"
                                  checked={on}
                                  onChange={() =>
                                    setSpecs((prev) => ({
                                      ...prev,
                                      [field.key]: on ? list.filter((x) => x !== opt) : [...list, opt],
                                    }))
                                  }
                                />
                                {opt}
                              </label>
                            );
                          })}
                        </div>
                      ) : field.type === 'select' ? (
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
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            id={`spec-${field.key}`}
                            type={field.type === 'number' || field.type === 'measurement' ? 'number' : 'text'}
                            step="any"
                            required={field.required}
                            placeholder={field.placeholder}
                            value={String(specs[field.key] ?? '')}
                            onChange={(e) =>
                              setSpecs((prev) => ({
                                ...prev,
                                [field.key]:
                                  (field.type === 'number' || field.type === 'measurement') && e.target.value !== ''
                                    ? Number(e.target.value)
                                    : e.target.value,
                              }))
                            }
                            className="h-11 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                          />
                          {field.unit && <span className="text-xs text-brand-muted">{field.unit}</span>}
                        </div>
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
                Variant axes automatically match {activeSubcategory?.name || activeCategory?.name || 'category'} rules. New SKUs start with 0 units; stock is received by each warehouse in the WMS. Prices are what the customer pays, GST included. A saved SKU cannot be removed here: untick Active to stop selling it.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={addVariantRow}>
                <Plus className="h-4 w-4" />
                Add Variant Row
              </Button>
              {activeCategory && (
                <VariantGenerator
                  key={activeSubcategory?.id || activeCategory.id}
                  axes={variantAxes}
                  categoryId={activeCategory.id}
                  subcategoryId={activeSubcategory?.id}
                  productId={initialProduct?.id}
                  defaultPrefix={(activeSubcategory?.slug || activeCategory.slug).replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase()}
                  existing={variants}
                  token={token}
                  onAdd={(rows) =>
                    setVariants((prev) => [
                      ...prev,
                      ...rows.map((c) => newVariant(c.sku, c.attributes, basePriceDollars || '2499.00')),
                    ])
                  }
                />
              )}
            </div>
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
                  <th className="px-3 py-2.5" title="Leave empty to use the product MRP">MRP (₹)</th>
                  <th className="px-3 py-2.5">Barcode</th>
                  <th className="px-3 py-2.5">Weight (g)</th>
                  <th className="px-3 py-2.5">Active</th>
                  <th className="px-3 py-2.5">Stock (all warehouses)</th>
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
                        step="0.01"
                        min={0}
                        placeholder={compareAtDollars || '—'}
                        value={v.mrpDollars}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...next[idx], mrpDollars: e.target.value };
                          setVariants(next);
                        }}
                        className="h-9 w-24 rounded border border-brand-border px-2 tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        placeholder="EAN / UPC"
                        value={v.barcode}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...next[idx], barcode: e.target.value };
                          setVariants(next);
                        }}
                        className="h-9 w-32 rounded border border-brand-border px-2 font-mono text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={1}
                        placeholder={String(shipping.deadWeightGrams)}
                        value={v.weightGrams}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...next[idx], weightGrams: e.target.value };
                          setVariants(next);
                        }}
                        className="h-9 w-20 rounded border border-brand-border px-2 tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label={`${v.sku} is on sale`}
                        checked={v.isActive}
                        onChange={(e) => {
                          const next = [...variants];
                          next[idx] = { ...next[idx], isActive: e.target.checked };
                          setVariants(next);
                        }}
                        className="h-4 w-4 accent-brand-primary"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className="inline-flex h-9 min-w-20 items-center rounded border border-dashed border-brand-border bg-brand-subtle px-2 tabular-nums text-brand-muted"
                        title="Managed by warehouses in the WMS"
                      >
                        {v.id ? v.stockQuantity : 0}
                      </span>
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
                      {variants.length > 1 && !v.id && (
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
              4. Upload Product Media's
            </h2>
            <p className="mt-1 text-xs text-brand-muted">
              Uploads high-resolution product images.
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
                  Return / replacement window (days after delivery)
                </label>
                <input
                  id="prod-ret"
                  type="number"
                  min={0}
                  max={90}
                  value={returnPolicyDays}
                  onChange={(e) => setReturnPolicyDays(Number(e.target.value))}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
                <div className="mt-2 flex flex-wrap gap-4 text-sm font-medium text-brand-ink">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={returnable} onChange={(e) => setReturnable(e.target.checked)} className="h-4 w-4 accent-brand-primary" />
                    Returnable (refund)
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={replaceable} onChange={(e) => setReplaceable(e.target.checked)} className="h-4 w-4 accent-brand-primary" />
                    Replaceable
                  </label>
                </div>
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
              <div>
                <label htmlFor="prod-hsn" className="block text-xs font-semibold text-brand-muted">
                  HSN/SAC code
                </label>
                <input
                  id="prod-hsn"
                  inputMode="numeric"
                  maxLength={8}
                  value={hsnCode}
                  onChange={(e) => setHsnCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="e.g. 6109"
                  aria-invalid={!hsnValid}
                  className={`mt-1 h-10 w-full rounded-lg border px-3 font-mono text-sm ${hsnValid ? 'border-brand-border' : 'border-red-400'}`}
                />
                <p className={`mt-1 text-xs ${hsnValid ? 'text-brand-muted' : 'text-red-600'}`}>
                  {hsnValid ? 'Printed on invoices. 4, 6 or 8 digits.' : 'Use 4, 6 or 8 digits.'}
                </p>
              </div>
              <div>
                <label htmlFor="prod-gst" className="block text-xs font-semibold text-brand-muted">
                  GST slab
                </label>
                <select
                  id="prod-gst"
                  value={gstSlab}
                  onChange={(e) => setGstSlab(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                >
                  <option value="">Not set (only allowed for drafts)</option>
                  <option value="0">0% (nil-rated / exempt)</option>
                  <option value="500">5%</option>
                  <option value="1200">12%</option>
                  <option value="1800">18%</option>
                  <option value="2800">28%</option>
                </select>
                <p className="mt-1 text-xs text-brand-muted">The selling price includes this GST; it is worked backwards after discounts.</p>
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-brand-ink">6. Shipping Profile</h2>
              <p className="mt-0.5 text-xs text-brand-muted">
                Packed size and weight drive courier charges (chargeable weight = max of dead and
                L×B×H/5000), COD eligibility and the delivery promise.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['deadWeightGrams', 'Dead weight (g)', 1],
                  ['lengthCm', 'Length (cm)', 0.1],
                  ['breadthCm', 'Breadth (cm)', 0.1],
                  ['heightCm', 'Height (cm)', 0.1],
                ] as const
              ).map(([key, label, step]) => (
                <div key={key}>
                  <label htmlFor={`ship-${key}`} className="block text-xs font-semibold text-brand-muted">
                    {label}
                  </label>
                  <input
                    id={`ship-${key}`}
                    type="number"
                    min={step}
                    step={step}
                    required
                    value={shipping[key]}
                    onChange={(e) => setShipping({ ...shipping, [key]: Number(e.target.value) })}
                    className="tabular-nums mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                  />
                </div>
              ))}
            </div>
            <p className="tabular-nums text-xs text-brand-muted">
              Volumetric {volumetricKg.toFixed(2)} kg · Chargeable{' '}
              <strong className="text-brand-ink">{chargeableKg.toFixed(2)} kg</strong>
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="ship-prep" className="block text-xs font-semibold text-brand-muted">
                  Warehouse prep (days)
                </label>
                <input
                  id="ship-prep"
                  type="number"
                  min={0}
                  max={30}
                  value={shipping.minPrepDays}
                  onChange={(e) => setShipping({ ...shipping, minPrepDays: Number(e.target.value) })}
                  className="tabular-nums mt-1 h-10 w-full rounded-lg border border-brand-border px-3 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-brand-ink">
                <input
                  type="checkbox"
                  checked={shipping.codAllowed}
                  onChange={(e) => setShipping({ ...shipping, codAllowed: e.target.checked })}
                  className="h-4 w-4 accent-brand-primary"
                />
                Allow Cash on Delivery
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-brand-ink">
                <input
                  type="checkbox"
                  checked={shipping.isFragile}
                  onChange={(e) => setShipping({ ...shipping, isFragile: e.target.checked })}
                  className="h-4 w-4 accent-brand-primary"
                />
                Fragile
              </label>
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
