'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchProductBySlug } from '@/lib/api-client';
import { Product } from '@/lib/types';
import { ProductDetailClient } from './ProductDetailClient';
import { Skeleton } from '@/components/ui/primitives';

export function ProductDetailLoader({ slug }: { slug: string }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchProductBySlug(slug)
      .then(setProduct)
      .finally(() => setLoading(false));
  }, [slug]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-brand-ink">Product Not Found</h1>
        <Link
          href="/products"
          className="mt-4 inline-flex h-10 items-center rounded-lg bg-brand-primary px-4 text-sm font-semibold text-white"
        >
          Back to Catalog
        </Link>
      </div>
    );
  }

  return <ProductDetailClient initialProduct={product} />;
}
