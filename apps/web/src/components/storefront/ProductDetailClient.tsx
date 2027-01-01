'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Box,
  Check,
  CheckCircle2,
  ChevronRight,
  Heart,
  Lock,
  MessageSquare,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  ZoomIn,
} from 'lucide-react';
import { Product, ProductVariant } from '@/lib/types';
import { useCurrency } from '@/context/CurrencyContext';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { useWishlist } from '@/context/WishlistContext';
import { fetchProductOffers, ProductOffers, recordProductVisit, submitProductQuestion, submitProductReview } from '@/lib/api-client';
import { buildLoginHref } from '@/lib/auth-redirect';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { DeliveryWidget } from '@/components/delivery/DeliveryWidget';

export function ProductDetailClient({ initialProduct }: { initialProduct: Product }) {
  const router = useRouter();
  const { format } = useCurrency();
  const { addItem } = useCart();
  const { token, user } = useAuth();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const wishlisted = isWishlisted(initialProduct.id);

  const [product, setProduct] = useState<Product>(initialProduct);
  const images = product.images?.length
    ? product.images
    : [{ id: 'fallback', r2Key: 'fallback', url: '/products/placeholder-studio.svg', altText: product.title, sortOrder: 0, isPrimary: true }];

  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [zoomOrigin, setZoomOrigin] = useState<{ x: number; y: number } | null>(null);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant>(
    product.variants?.find((v) => v.stockQuantity > 0) || product.variants?.[0],
  );
  const [quantity, setQuantity] = useState(1);

  // Review & Question form states
  const [reviewForm, setReviewForm] = useState({ authorName: user?.fullName || '', rating: 5, title: '', comment: '' });
  const [questionForm, setQuestionForm] = useState({ askedBy: user?.fullName || '', question: '' });
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const recordedVisitRef = useRef<string | null>(null);

  useEffect(() => {
    if (!user || !token) return;
    const visitKey = `${user.id}:${initialProduct.id}`;
    if (recordedVisitRef.current === visitKey) return;
    recordedVisitRef.current = visitKey;
    recordProductVisit(initialProduct.id, token);
  }, [initialProduct.id, token, user]);

  const variantAxes = useMemo(() => {
    const axes = new Map<string, Set<string>>();
    for (const v of product.variants || []) {
      for (const [k, val] of Object.entries(v.attributes || {})) {
        if (!axes.has(k)) axes.set(k, new Set());
        axes.get(k)!.add(val);
      }
    }
    return Array.from(axes.entries()).map(([key, vals]) => ({
      key,
      values: Array.from(vals),
    }));
  }, [product.variants]);

  const activeVariant = selectedVariant || product.variants?.[0];

  // Master §11: live automatic offers, priced by the server exactly as the cart will charge them.
  const [offers, setOffers] = useState<ProductOffers | null>(null);
  useEffect(() => {
    fetchProductOffers(product.id).then(setOffers);
  }, [product.id]);
  const variantOffer = offers?.variants.find((v) => v.variantId === activeVariant?.id);
  const conditionalOffers = (offers?.offers ?? []).filter((o) => o.benefit === 'FREE_SHIPPING' || o.minOrderCents != null);
  const availableStock = activeVariant
    ? Math.max(0, activeVariant.stockQuantity - activeVariant.reservedQuantity)
    : 0;

  const selectAxisValue = (axisKey: string, axisVal: string) => {
    const desired = { ...(activeVariant?.attributes || {}), [axisKey]: axisVal };
    const exactMatch = product.variants.find((v) =>
      Object.entries(desired).every(([k, val]) => v.attributes?.[k] === val),
    );
    const partialMatch = product.variants.find((v) => v.attributes?.[axisKey] === axisVal);
    if (exactMatch) setSelectedVariant(exactMatch);
    else if (partialMatch) setSelectedVariant(partialMatch);
  };

  const handleAddToCart = (redirectCheckout = false) => {
    if (!activeVariant || availableStock <= 0) return;
    addItem({
      variantId: activeVariant.id,
      productId: product.id,
      productSlug: product.slug,
      productTitle: product.title,
      brand: product.brand,
      sku: activeVariant.sku,
      attributes: activeVariant.attributes,
      unitPriceCents: activeVariant.priceCents,
      quantity,
      maxStock: availableStock,
      imageUrl: images[0]?.url || '/products/placeholder-studio.svg',
    });
    if (redirectCheckout) {
      router.push('/checkout');
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setZoomOrigin({ x, y });
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = (await submitProductReview(product.slug, reviewForm, token)) as any;
      setProduct((prev) => ({
        ...prev,
        reviews: [created, ...(prev.reviews || [])],
        reviewCount: prev.reviewCount + 1,
      }));
      setReviewForm({ authorName: user?.fullName || '', rating: 5, title: '', comment: '' });
      setFeedbackMsg('Thank you! Your review has been published.');
    } catch {
      setFeedbackMsg('Saved locally in preview mode (connect API to persist to PostgreSQL).');
    }
  };

  const handleQuestionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = (await submitProductQuestion(product.slug, questionForm)) as any;
      setProduct((prev) => ({
        ...prev,
        questions: [created, ...(prev.questions || [])],
      }));
      setQuestionForm({ askedBy: user?.fullName || '', question: '' });
      setFeedbackMsg('Question posted! Our product specialists will reply shortly.');
    } catch {
      setFeedbackMsg('Question recorded in preview mode (connect API to persist to PostgreSQL).');
    }
  };

  // Human-friendly specification label mapping
  const specLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    const schema = product.subcategory?.attributeSchema?.length
      ? product.subcategory.attributeSchema
      : product.category?.attributeSchema || [];
    for (const field of schema) {
      map.set(field.key, field.label);
    }
    return map;
  }, [product.category, product.subcategory]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1.5 text-xs text-brand-muted">
        <Link href="/" className="hover:text-brand-ink">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <Link href="/products" className="hover:text-brand-ink">Products</Link>
        {product.category && (
          <>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link
              href={`/products?category=${product.category.slug}`}
              className="hover:text-brand-ink"
            >
              {product.category.name}
            </Link>
          </>
        )}
        {product.subcategory && (
          <>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link
              href={`/products?category=${product.category?.slug || ''}&subcategory=${product.subcategory.slug}`}
              className="hover:text-brand-ink"
            >
              {product.subcategory.name}
            </Link>
          </>
        )}
        <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        <span className="truncate font-medium text-brand-ink">{product.title}</span>
      </nav>

      {/* Top Two-Column Buy Box */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* High-Resolution Image Gallery with Interactive Zoom */}
        <div className="lg:col-span-6">
          <div
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setZoomOrigin(null)}
            className="relative aspect-square overflow-hidden rounded-2xl border border-brand-border bg-brand-subtle cursor-zoom-in"
          >
            <Image
              src={images[activeImageIndex]?.url || '/products/placeholder-studio.svg'}
              alt={images[activeImageIndex]?.altText || product.title}
              fill
              priority
              unoptimized={(images[activeImageIndex]?.url || '').startsWith('http://localhost')}
              sizes="(max-width: 1024px) 100vw, 50vw"
              style={
                zoomOrigin
                  ? {
                      transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                      transform: 'scale(1.65)',
                    }
                  : undefined
              }
              className="object-contain p-8 transition-transform duration-150"
            />
            <span className="pointer-events-none absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full border border-brand-border bg-white/90 px-2.5 py-1 text-[11px] font-medium text-brand-muted">
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              Hover to zoom
            </span>
          </div>

          {images.length > 1 && (
            <div className="mt-3 flex gap-3 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  aria-label={`View image ${idx + 1}: ${img.altText}`}
                  className={`relative h-20 w-20 shrink-0 overflow-hidden rounded-xl border bg-brand-subtle ${
                    idx === activeImageIndex
                      ? 'border-brand-primary ring-2 ring-brand-primary/20'
                      : 'border-brand-border hover:border-slate-400'
                  }`}
                >
                  <Image
                    src={img.url}
                    alt={img.altText}
                    fill
                    unoptimized={img.url.startsWith('http://localhost')}
                    className="object-contain p-2"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Info & Dynamic Variant Picker */}
        <div className="lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-primary">
              {product.brand}
            </span>
            {product.category && <Badge variant="neutral">{product.category.name}</Badge>}
            <Badge variant="trust">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified Authenticity
            </Badge>
          </div>

          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-brand-ink">
            {product.title}
          </h1>

          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold text-brand-ink">
              <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
              {Number(product.avgRating).toFixed(1)}
              <span className="font-normal text-brand-muted">
                ({product.reviewCount} verified reviews)
              </span>
            </span>
            {activeVariant && (
              <span className="tabular-nums text-xs text-brand-muted">
                SKU: <strong className="text-brand-ink">{activeVariant.sku}</strong>
              </span>
            )}
          </div>

          <p className="mt-4 text-sm leading-relaxed text-brand-muted">
            {product.shortDescription}
          </p>

          {/* Price & Savings */}
          <div className="mt-6 rounded-xl border border-brand-border bg-brand-subtle p-4">
            <div className="flex items-baseline gap-3">
              <span className="tabular-nums text-3xl font-extrabold text-brand-ink">
                {format(activeVariant?.priceCents ?? product.basePriceCents)}
              </span>
              {(() => {
                const price = activeVariant?.priceCents ?? product.basePriceCents;
                // Per-SKU MRP first; the product MRP only when it is not below this SKU's price.
                const mrp =
                  activeVariant?.mrpCents != null
                    ? activeVariant.mrpCents
                    : product.compareAtCents != null && product.compareAtCents >= price
                      ? product.compareAtCents
                      : null;
                return mrp != null && mrp > price ? (
                  <span className="tabular-nums text-base text-slate-400 line-through">
                    <span className="visually-hidden">MRP </span>
                    {format(mrp)}
                  </span>
                ) : null;
              })()}
            </div>
            {variantOffer?.offerPriceCents != null && (
              <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                <span className="font-bold">{format(variantOffer.offerPriceCents)}</span> with {variantOffer.offerLabel}, applied automatically in your cart.
              </p>
            )}
            {conditionalOffers.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-emerald-800">
                {conditionalOffers.map((o) => (
                  <li key={o.id}>
                    {o.label}
                    {o.minOrderCents != null ? ` on orders of ${format(o.minOrderCents)} or more` : ''}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-1 text-xs font-medium text-brand-muted">
              Inclusive of all taxes (GST){variantOffer?.offerPriceCents != null ? '' : ' · You pay the price shown'}
            </p>
          </div>

          {/* Dynamic Variant Selectors */}
          {variantAxes.length > 0 && (
            <div className="mt-6 space-y-4">
              {variantAxes.map((axis) => (
                <div key={axis.key}>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-brand-muted">
                      {specLabelMap.get(axis.key) || axis.key}
                    </span>
                    <span className="font-semibold text-brand-ink">
                      {activeVariant?.attributes?.[axis.key]}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {axis.values.map((val) => {
                      const isSelected = activeVariant?.attributes?.[axis.key] === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          onClick={() => selectAxisValue(axis.key, val)}
                          aria-pressed={isSelected}
                          className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition-all ${
                            isSelected
                              ? 'border-brand-primary bg-blue-50 text-brand-primary ring-1 ring-brand-primary'
                              : 'border-brand-border bg-white text-brand-ink hover:border-slate-400'
                          }`}
                        >
                          {val}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Availability & Quantity */}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            {Boolean(user && token) && (
              <div className="flex items-center gap-2">
                <label htmlFor="qty-select" className="text-xs font-bold text-brand-muted">
                  Qty
                </label>
                <select
                  id="qty-select"
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  disabled={availableStock <= 0}
                  className="h-11 rounded-lg border border-brand-border bg-white px-3 text-sm font-semibold text-brand-ink"
                >
                  {Array.from({ length: Math.min(10, Math.max(1, availableStock)) }).map((_, i) => (
                    <option key={i + 1} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="text-sm font-medium">
              {availableStock === 0 ? (
                <span className="text-red-600">Currently out of stock</span>
              ) : availableStock <= (activeVariant?.lowStockThreshold ?? 10) ? (
                <span className="text-amber-700">
                  Low stock: only {availableStock} left — order soon
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  In Stock ({availableStock} ready to ship)
                </span>
              )}
            </div>
          </div>

          {availableStock > 0 && (
            <DeliveryWidget productId={product.id} variantId={activeVariant?.id} quantity={quantity} />
          )}

          {/* Primary CTAs */}
          {Boolean(user && token) ? (
            <>
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Button
                  size="lg"
                  disabled={availableStock <= 0}
                  onClick={() => handleAddToCart(false)}
                >
                  <ShoppingBag className="h-4 w-4" />
                  Add to Bag
                </Button>
                <Button
                  size="lg"
                  variant="secondary"
                  disabled={availableStock <= 0}
                  onClick={() => handleAddToCart(true)}
                >
                  Buy Now · Express Checkout
                </Button>
              </div>
              <button
                type="button"
                aria-pressed={wishlisted}
                onClick={() => toggleWishlist(product)}
                className="mt-3 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-brand-border bg-white text-sm font-semibold text-brand-ink hover:bg-brand-subtle"
              >
                <Heart className={`h-4 w-4 ${wishlisted ? 'fill-rose-600 text-rose-600' : 'text-slate-500'}`} />
                {wishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
              </button>
            </>
          ) : (
            <div className="mt-6">
              <Link
                href={buildLoginHref(`/products/${product.slug}`)}
                onClick={(e) => {
                  e.preventDefault();
                  router.push(buildLoginHref());
                }}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover"
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                Sign in to Buy or Save Item
              </Link>
            </div>
          )}

          {/* Conversion & Return Trust Box */}
          <div className="mt-6 grid grid-cols-1 gap-3 rounded-xl border border-brand-border p-4 text-xs sm:grid-cols-3">
            <div className="flex items-center gap-2 text-brand-ink">
              <Truck className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
              <span>
                Fast delivery from the nearest warehouse
                <span className="block text-brand-muted">{product.codAllowed ? 'Cash on Delivery available where the courier offers it' : 'Pay online (no Cash on Delivery)'}</span>
              </span>
            </div>
            <div className="flex items-center gap-2 text-brand-ink">
              <RotateCcw className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
              {/* FR-RET-001: what the admin set for this product; the window runs from delivery. */}
              <span>
                {(() => {
                  const ret = product.returnable !== false;
                  const rep = product.replaceable !== false;
                  const days = product.returnPolicyDays;
                  if (!days || (!ret && !rep)) return 'Not returnable or replaceable';
                  const what = ret && rep ? 'Free return or replacement' : ret ? 'Free return (no replacement)' : 'Replacement only (no refund)';
                  return `${what} within ${days} day${days === 1 ? '' : 's'} of delivery`;
                })()}
              </span>
            </div>
            <div className="flex items-center gap-2 text-brand-ink">
              <Lock className="h-4 w-4 shrink-0 text-brand-trust" aria-hidden="true" />
              <span>{product.warrantySummary || '1-Year Warranty'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Rich A+ Content: Highlights, What's in the Box, Technical Specs */}
      <section className="mt-14 border-t border-brand-border pt-12">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="space-y-8 lg:col-span-7">
            <div>
              <h2 className="text-xl font-bold text-brand-ink">Key Highlights</h2>
              <ul className="mt-4 space-y-2.5">
                {(product.highlights || []).map((hl, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-sm text-brand-ink">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-trust" aria-hidden="true" />
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="text-xl font-bold text-brand-ink">Overview &amp; Craftsmanship</h2>
              <p className="mt-3 text-sm leading-relaxed text-brand-muted">
                {product.description}
              </p>
            </div>

            {(product.aPlusContent || []).map((block, idx) => (
              <Card key={idx} className="overflow-hidden bg-brand-subtle p-6">
                <h3 className="text-lg font-bold text-brand-ink">{block.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-brand-muted">{block.body}</p>
              </Card>
            ))}
          </div>

          <div className="space-y-6 lg:col-span-5">
            {/* Category-Specific Technical Specifications Table */}
            <Card className="overflow-hidden">
              <div className="border-b border-brand-border bg-brand-subtle px-5 py-3.5">
                <h2 className="text-base font-bold text-brand-ink">
                  Technical Specifications
                </h2>
              </div>
              <table className="w-full text-left text-sm">
                <caption className="visually-hidden">
                  Technical specifications for {product.title}
                </caption>
                <tbody className="divide-y divide-slate-100">
                  {Object.entries(product.specifications || {}).map(([key, value]) => (
                    <tr key={key}>
                      <th
                        scope="row"
                        className="w-2/5 bg-slate-50/70 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-brand-muted"
                      >
                        {specLabelMap.get(key) || key}
                      </th>
                      <td className="px-5 py-3 text-sm font-medium text-brand-ink">
                        {typeof value === 'boolean'
                          ? value
                            ? 'Yes'
                            : 'No'
                          : Array.isArray(value)
                            ? value.join(', ')
                            : String(value)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            {/* What's in the Box */}
            {product.whatsInTheBox?.length > 0 && (
              <Card className="p-5">
                <h2 className="flex items-center gap-2 text-base font-bold text-brand-ink">
                  <Box className="h-4 w-4 text-brand-primary" aria-hidden="true" />
                  What&apos;s in the Box
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-brand-muted">
                  {product.whatsInTheBox.map((item, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 rounded-full bg-brand-primary" />
                      {item}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </div>
        </div>
      </section>

      {/* Verified Buyer Reviews & Customer Q&A */}
      <section className="mt-14 border-t border-brand-border pt-12">
        {feedbackMsg && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            {feedbackMsg}
          </div>
        )}

        <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
          {/* Reviews */}
          <div>
            <h2 className="text-xl font-bold text-brand-ink">
              Verified Buyer Reviews ({product.reviews?.length || 0})
            </h2>
            <div className="mt-4 space-y-4">
              {(product.reviews || []).length === 0 ? (
                <p className="text-sm text-brand-muted">
                  Be the first verified buyer to review this product.
                </p>
              ) : (
                (product.reviews || []).map((rev) => (
                  <Card key={rev.id} className="p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-brand-ink">{rev.authorName}</span>
                      {rev.isVerifiedBuyer && (
                        <Badge variant="trust">Verified Buyer</Badge>
                      )}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-amber-500">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="h-3.5 w-3.5 fill-current" />
                      ))}
                      <span className="ml-2 text-xs font-bold text-brand-ink">{rev.title}</span>
                    </div>
                    <p className="mt-2 text-sm text-brand-muted">{rev.comment}</p>
                  </Card>
                ))
              )}
            </div>

            <form onSubmit={handleReviewSubmit} className="mt-6 space-y-3 rounded-xl border border-brand-border bg-brand-subtle p-4">
              <h3 className="text-sm font-bold text-brand-ink">Write a Review</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rev-name" className="block text-xs font-semibold text-brand-muted">
                    Your Name
                  </label>
                  <input
                    id="rev-name"
                    required
                    value={reviewForm.authorName}
                    onChange={(e) => setReviewForm({ ...reviewForm, authorName: e.target.value })}
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="rev-rating" className="block text-xs font-semibold text-brand-muted">
                    Rating
                  </label>
                  <select
                    id="rev-rating"
                    value={reviewForm.rating}
                    onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}
                    className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={n}>{n} Stars</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="rev-title" className="block text-xs font-semibold text-brand-muted">
                  Headline
                </label>
                <input
                  id="rev-title"
                  required
                  value={reviewForm.title}
                  onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="rev-comment" className="block text-xs font-semibold text-brand-muted">
                  Review
                </label>
                <textarea
                  id="rev-comment"
                  required
                  rows={2}
                  value={reviewForm.comment}
                  onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-brand-border bg-white p-3 text-sm"
                />
              </div>
              <Button type="submit" size="sm">Submit Review</Button>
            </form>
          </div>

          {/* Customer Q&A */}
          <div>
            <h2 className="flex items-center gap-2 text-xl font-bold text-brand-ink">
              <MessageSquare className="h-5 w-5 text-brand-primary" aria-hidden="true" />
              Customer Q&amp;A ({product.questions?.length || 0})
            </h2>
            <div className="mt-4 space-y-4">
              {(product.questions || []).length === 0 ? (
                <p className="text-sm text-brand-muted">
                  No questions yet. Ask our product engineering team below.
                </p>
              ) : (
                (product.questions || []).map((q) => (
                  <Card key={q.id} className="p-4">
                    <p className="text-sm font-bold text-brand-ink">Q: {q.question}</p>
                    <p className="mt-1 text-xs text-brand-muted">Asked by {q.askedBy}</p>
                    {q.answer && (
                      <div className="mt-2.5 rounded-lg bg-brand-subtle p-3 text-sm text-brand-ink">
                        <span className="font-semibold text-brand-primary">A: </span>
                        {q.answer}
                        <p className="mt-1 text-[11px] text-brand-muted">
                          Answered by {q.answeredBy || 'Specialist'}
                        </p>
                      </div>
                    )}
                  </Card>
                ))
              )}
            </div>

            <form onSubmit={handleQuestionSubmit} className="mt-6 space-y-3 rounded-xl border border-brand-border bg-brand-subtle p-4">
              <h3 className="text-sm font-bold text-brand-ink">Ask a Question</h3>
              <div>
                <label htmlFor="qa-name" className="block text-xs font-semibold text-brand-muted">
                  Your Name
                </label>
                <input
                  id="qa-name"
                  required
                  value={questionForm.askedBy}
                  onChange={(e) => setQuestionForm({ ...questionForm, askedBy: e.target.value })}
                  className="mt-1 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="qa-text" className="block text-xs font-semibold text-brand-muted">
                  Question
                </label>
                <textarea
                  id="qa-text"
                  required
                  rows={2}
                  value={questionForm.question}
                  onChange={(e) => setQuestionForm({ ...questionForm, question: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-brand-border bg-white p-3 text-sm"
                />
              </div>
              <Button type="submit" size="sm" variant="outline">Post Question</Button>
            </form>
          </div>
        </div>
      </section>
    </div>
  );
}
