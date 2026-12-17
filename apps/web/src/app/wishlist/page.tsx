'use client';

import React from 'react';
import Link from 'next/link';
import { Heart, ShoppingBag } from 'lucide-react';
import { useWishlist } from '@/context/WishlistContext';
import { ProductCard } from '@/components/storefront/ProductCard';
import { Button } from '@/components/ui/button';
import { Card, Skeleton } from '@/components/ui/primitives';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';

function WishlistContent() {
  const { items, loading } = useWishlist();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-brand-border pb-6">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-extrabold tracking-tight text-brand-ink sm:text-3xl">
            <Heart className="h-6 w-6 fill-rose-600 text-rose-600" aria-hidden="true" />
            Your Wishlist ({items.length})
          </h1>
          <p className="mt-1 text-sm text-brand-muted">
            Save products you love and move them to your bag whenever you&apos;re ready.
          </p>
        </div>
        <Link href="/products">
          <Button variant="outline" size="sm">
            <ShoppingBag className="h-4 w-4" />
            Explore Catalog
          </Button>
        </Link>
      </div>

      {loading ? (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-80 rounded-2xl" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="mt-8 p-12 text-center">
          <Heart className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-brand-ink">Your wishlist is empty</h2>
          <p className="mt-1 text-sm text-brand-muted">
            Tap the heart icon on any product card or product detail page to save it here.
          </p>
          <Link href="/products" className="mt-5 inline-block">
            <Button>Browse Products</Button>
          </Link>
        </Card>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function WishlistPage() {
  return (
    <ProtectedRoute>
      <WishlistContent />
    </ProtectedRoute>
  );
}
