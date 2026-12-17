import React from 'react';
import { fetchProductBySlug } from '@/lib/api-client';
import { ProductDetailClient } from '@/components/storefront/ProductDetailClient';
import { ProductDetailLoader } from '@/components/storefront/ProductDetailLoader';

export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await fetchProductBySlug(slug);
  if (!product) {
    return <ProductDetailLoader slug={slug} />;
  }
  return <ProductDetailClient initialProduct={product} />;
}
