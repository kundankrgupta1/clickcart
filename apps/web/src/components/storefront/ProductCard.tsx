'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { CheckCircle2, Heart, ShoppingBag, Star } from 'lucide-react';
import { Product } from '@/lib/types';
import { useCurrency } from '@/context/CurrencyContext';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';
import { useAuth } from '@/context/AuthContext';
import { Badge } from '@/components/ui/primitives';

export function ProductCard({ product }: { product: Product }) {
  const { format } = useCurrency();
  const { addItem } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const { user, token } = useAuth();
  const isSignedIn = Boolean(user && token);
  const saved = isWishlisted(product.id);

  const primaryImage =
    product.images?.find((img) => img.isPrimary)?.url ||
    product.images?.[0]?.url ||
    '/products/placeholder-studio.svg';

  const defaultVariant =
    product.variants?.find((v) => v.isActive && v.stockQuantity > v.reservedQuantity) ||
    product.variants?.[0];

  const available = defaultVariant
    ? Math.max(0, defaultVariant.stockQuantity - defaultVariant.reservedQuantity)
    : 0;
  const totalStock =
    product.variants?.reduce(
      (sum, v) => sum + Math.max(0, v.stockQuantity - v.reservedQuantity),
      0,
    ) ?? 0;

  const discountPct =
    product.compareAtCents && product.compareAtCents > product.basePriceCents
      ? // Rounded down so the discount is never overstated (9.6% shows as 9%).
        Math.floor(((product.compareAtCents - product.basePriceCents) * 100) / product.compareAtCents)
      : null;

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!defaultVariant || available <= 0) return;
    addItem({
      variantId: defaultVariant.id,
      productId: product.id,
      productSlug: product.slug,
      productTitle: product.title,
      brand: product.brand,
      sku: defaultVariant.sku,
      attributes: defaultVariant.attributes,
      unitPriceCents: defaultVariant.priceCents,
      quantity: 1,
      maxStock: available,
      imageUrl: primaryImage,
    });
  };

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-brand-border bg-white transition-shadow hover:shadow-md">
      <Link
        href={`/products/${product.slug}`}
        className="relative aspect-[4/3] w-full overflow-hidden bg-brand-subtle"
      >
        <Image
          src={primaryImage}
          alt={product.title}
          fill
          unoptimized={primaryImage.startsWith('http://localhost')}
          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
          className="object-contain p-5 transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          {product.category && (
            <Badge variant="neutral" className="bg-white/95">
              {product.category.name}
            </Badge>
          )}
          {discountPct && (
            <Badge variant="accent">Save {discountPct}%</Badge>
          )}
        </div>
        {isSignedIn && (
          <button
            type="button"
            aria-pressed={saved}
            aria-label={saved ? `Remove ${product.title} from wishlist` : `Save ${product.title} to wishlist`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggleWishlist(product);
            }}
            className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full border border-brand-border bg-white/95 text-slate-600 shadow-sm transition-colors hover:border-rose-200 hover:text-rose-600"
          >
            <Heart className={`h-4 w-4 ${saved ? 'fill-rose-600 text-rose-600' : ''}`} />
          </button>
        )}
      </Link>

      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center justify-between gap-2 text-xs text-brand-muted">
          <span className="font-semibold uppercase tracking-wide">{product.brand}</span>
          <span className="inline-flex items-center gap-1 font-medium text-brand-ink">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
            {Number(product.avgRating).toFixed(1)}
            <span className="text-brand-muted">({product.reviewCount})</span>
          </span>
        </div>

        <Link
          href={`/products/${product.slug}`}
          className="mt-1.5 line-clamp-2 text-base font-bold text-brand-ink hover:text-brand-primary"
        >
          {product.title}
        </Link>

        <p className="mt-1 line-clamp-2 flex-1 text-xs leading-relaxed text-brand-muted">
          {product.shortDescription}
        </p>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="tabular-nums text-lg font-bold text-brand-ink">
                {format(product.basePriceCents)}
              </span>
              {product.compareAtCents && product.compareAtCents > product.basePriceCents && (
                <span className="tabular-nums text-xs text-slate-400 line-through">
                  {format(product.compareAtCents)}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] font-medium">
              {totalStock === 0 ? (
                <span className="text-red-600">Out of stock</span>
              ) : totalStock <= 8 ? (
                <span className="text-amber-700">Only {totalStock} left</span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  In stock · Ships today
                </span>
              )}
            </p>
          </div>

          {isSignedIn && (
            <button
              type="button"
              onClick={handleQuickAdd}
              disabled={available <= 0}
              aria-label={`Add ${product.title} to cart`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-brand-primary px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:bg-slate-200 disabled:text-slate-400"
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
