import React from 'react';
import Link from 'next/link';
import { fetchHeroBanners, fetchProducts, fetchStorefrontPage } from '@/lib/api-client';
import { LandingPageView } from '@/components/storefront/LandingPage';
import { ProductCard } from '@/components/storefront/ProductCard';
import { HeroSlider } from '@/components/storefront/HeroSlider';

export const dynamic = 'force-dynamic';

/**
 * FR-STF-001: once an admin publishes the homepage in Storefront Pages, it is built from its
 * sections. Until then (or if it cannot be loaded) this is the original homepage.
 */
export default async function HomePage({ searchParams }: { searchParams: Promise<{ preview?: string }> }) {
    const { preview } = await searchParams;
    const configured = await fetchStorefrontPage('home', preview);
    if (configured.status === 'found') return <LandingPageView data={configured.data} intro={false} />;

    const [banners, { items: products, total }] = await Promise.all([
        fetchHeroBanners(),
        fetchProducts({ sort: 'featured', limit: 12 }),
    ]);

    return (
        <div className="bg-white">
            {/* Flipkart-Style Dynamic Hero Slider */}
            <HeroSlider banners={banners} />

            {/* Featured Products */}
            <section className="border-t border-brand-border bg-brand-subtle/60">
                <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
                    <div className="flex items-end justify-between gap-4">
                        <div>
                            <h2 className="text-2xl font-bold tracking-tight text-brand-ink">
                                Curated Arrivals &amp; Top Rated
                            </h2>
                            <p className="mt-1 text-sm text-brand-muted">
                                Every listing includes verified specs, box contents, and live stock availability.
                            </p>
                        </div>
                        <Link
                            href="/products"
                            className="text-sm font-semibold text-brand-primary hover:underline"
                        >
                            Browse all ({total}) →
                        </Link>
                    </div>

                    <div className="mt-7 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                        {products.length === 0 ? (
                            <div className="col-span-full rounded-2xl border border-brand-border bg-white p-10 text-center">
                                <p className="text-base font-bold text-brand-ink">No products published yet</p>
                                <p className="mt-1 text-sm text-brand-muted">
                                    Products created in the Admin Console will appear here.
                                </p>
                            </div>
                        ) : (
                            products.map((product) => (
                                <ProductCard key={product.id} product={product} />
                            ))
                        )}
                    </div>
                </div>
            </section>
        </div>
    );
}
