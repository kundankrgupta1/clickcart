import React from 'react';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { fetchCollectionPage } from '@/lib/api-client';
import { ProductCard } from '@/components/storefront/ProductCard';
import { PreviewBar } from '@/components/storefront/sections/Sections';

export const dynamic = 'force-dynamic';

/** FR-MER-001: a collection page. Unpublished, out-of-date or empty collections are a 404. */
export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string }>;
}) {
  const [{ slug }, { preview }] = await Promise.all([params, searchParams]);
  const res = await fetchCollectionPage(slug, preview);
  if (res.status === 'missing') notFound();
  if (res.status === 'error') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <p className="text-lg font-bold text-brand-ink">This collection could not be loaded</p>
        <p className="mt-1 text-sm text-brand-muted">Please try again in a moment.</p>
      </div>
    );
  }
  const { collection, products, preview: previewing } = res.data;
  return (
    <div className="bg-white">
      {previewing && <PreviewBar what={`the collection "${collection.name}"`} />}
      <header className="relative overflow-hidden border-b border-brand-border bg-brand-subtle">
        {collection.imageUrl && <Image src={collection.imageUrl} alt="" fill priority sizes="100vw" className="object-cover" />}
        <div className={`relative ${collection.imageUrl ? 'bg-gradient-to-r from-black/70 via-black/40 to-transparent' : ''}`}>
          <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
            <p className={`text-xs font-semibold uppercase tracking-wider ${collection.imageUrl ? 'text-white/80' : 'text-brand-primary'}`}>Collection</p>
            <h1 className={`mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl ${collection.imageUrl ? 'text-white' : 'text-brand-ink'}`}>{collection.name}</h1>
            {collection.description && (
              <p className={`mt-2 max-w-2xl ${collection.imageUrl ? 'text-white/90' : 'text-brand-muted'}`}>{collection.description}</p>
            )}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <p className="mb-5 text-sm text-brand-muted">{products.length} product{products.length === 1 ? '' : 's'}</p>
        {products.length ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {products.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-brand-border bg-brand-subtle p-10 text-center text-sm text-brand-muted">
            No products match this collection right now. Shoppers will not see it until some do.
          </p>
        )}
      </div>
    </div>
  );
}
