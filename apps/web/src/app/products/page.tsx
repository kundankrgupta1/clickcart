'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Filter, SlidersHorizontal, X } from 'lucide-react';
import { fetchCategories, fetchProducts } from '@/lib/api-client';
import { Category, Product } from '@/lib/types';
import { ProductCard } from '@/components/storefront/ProductCard';
import { Skeleton } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

function CatalogContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const q = searchParams.get('q') || '';
  const category = searchParams.get('category') || '';
  const subcategory = searchParams.get('subcategory') || '';
  const brand = searchParams.get('brand') || '';
  const ids = searchParams.get('ids') || '';
  const maxPriceDollars = searchParams.get('maxPrice') || '';
  const minRating = searchParams.get('minRating') || '';
  const inStock = searchParams.get('inStock') === 'true';
  const sort = searchParams.get('sort') || 'featured';
  const page = Math.max(1, Number(searchParams.get('page') || '1') || 1);

  useEffect(() => {
    fetchCategories().then(setCategories);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetchProducts({
      q: q || undefined,
      category: category || undefined,
      subcategory: subcategory || undefined,
      brand: brand || undefined,
      ids: ids || undefined,
      maxPrice: maxPriceDollars ? Number(maxPriceDollars) * 100 : undefined,
      minRating: minRating ? Number(minRating) : undefined,
      inStock,
      sort,
      page,
      limit: 24,
    })
      .then((res) => {
        if (active) {
          setProducts(res.items);
          setTotalCount(res.total);
          setTotalPages(res.totalPages);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [q, category, subcategory, brand, ids, maxPriceDollars, minRating, inStock, sort, page]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams.toString());
    if (!value) next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    router.push(`/products?${next.toString()}`);
  };

  const clearAll = () => {
    router.push('/products');
  };

  const FilterPanel = (
    <div className="space-y-6 rounded-2xl border border-brand-border bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-sm font-bold text-brand-ink">
          <Filter className="h-4 w-4 text-brand-primary" aria-hidden="true" />
          Filters
        </h2>
        {(category || subcategory || brand || ids || maxPriceDollars || minRating || inStock || q) && (
          <button
            type="button"
            onClick={clearAll}
            className="text-xs font-semibold text-brand-primary hover:underline"
          >
            Reset all
          </button>
        )}
      </div>

      {/* Category */}
      <fieldset>
        <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted">
          Category
        </legend>
        <div className="mt-2.5 space-y-1.5">
          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-brand-ink">
            <input
              type="radio"
              name="category"
              checked={category === ''}
              onChange={() => updateParam('category', null)}
              className="accent-brand-primary"
            />
            All Departments
          </label>
          {categories.map((cat) => (
            <div key={cat.slug}>
              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-brand-ink">
                <input
                  type="radio"
                  name="category"
                  checked={category === cat.slug}
                  onChange={() => {
                    const next = new URLSearchParams(searchParams.toString());
                    next.set('category', cat.slug);
                    next.delete('subcategory');
                    next.delete('page');
                    router.push(`/products?${next.toString()}`);
                  }}
                  className="accent-brand-primary"
                />
                {cat.name}
              </label>
              {category === cat.slug && (cat.subcategories?.length ?? 0) > 0 && (
                <div className="ml-6 mt-1.5 space-y-1 border-l border-brand-border pl-3">
                  {cat.subcategories!.map((sub) => (
                    <button
                      key={sub.slug}
                      type="button"
                      onClick={() => updateParam('subcategory', subcategory === sub.slug ? null : sub.slug)}
                      className={`block text-left text-xs ${
                        subcategory === sub.slug
                          ? 'font-bold text-brand-primary'
                          : 'text-brand-muted hover:text-brand-ink'
                      }`}
                    >
                      {sub.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </fieldset>

      {/* Price Range */}
      <div>
        <label
          htmlFor="max-price-filter"
          className="block text-xs font-bold uppercase tracking-wider text-brand-muted"
        >
          Max Price (INR ₹)
        </label>
        <select
          id="max-price-filter"
          value={maxPriceDollars}
          onChange={(e) => updateParam('maxPrice', e.target.value || null)}
          className="mt-2 h-10 w-full rounded-lg border border-brand-border bg-white px-3 text-sm text-brand-ink"
        >
          <option value="">Any price</option>
          <option value="1500">Under ₹1,500</option>
          <option value="3500">Under ₹3,500</option>
          <option value="7000">Under ₹7,000</option>
          <option value="15000">Under ₹15,000</option>
          <option value="150000">Under ₹1,50,000</option>
        </select>
      </div>

      {/* Ratings */}
      <fieldset>
        <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted">
          Customer Rating
        </legend>
        <div className="mt-2 space-y-1.5">
          {[
            { label: 'Any rating', value: '' },
            { label: '4.5★ & above', value: '4.5' },
            { label: '4.0★ & above', value: '4' },
          ].map((opt) => (
            <label
              key={opt.label}
              className="flex cursor-pointer items-center gap-2.5 text-sm text-brand-ink"
            >
              <input
                type="radio"
                name="rating"
                checked={minRating === opt.value}
                onChange={() => updateParam('minRating', opt.value || null)}
                className="accent-brand-primary"
              />
              {opt.label}
            </label>
          ))}
        </div>
      </fieldset>

      {/* Availability */}
      <div>
        <label className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-brand-ink">
          <input
            type="checkbox"
            checked={inStock}
            onChange={(e) => updateParam('inStock', e.target.checked ? 'true' : null)}
            className="h-4 w-4 rounded accent-brand-primary"
          />
          In-stock items only
        </label>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="flex flex-col justify-between gap-4 border-b border-brand-border pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-brand-ink">
            {category
              ? categories.find((c) => c.slug === category)?.name || 'Catalog'
              : brand
                ? `${brand} Collection`
                : ids
                  ? 'Featured Promotion Products'
                  : q
                    ? `Search results for "${q}"`
                    : 'All Products'}
          </h1>
          <p className="mt-1 text-sm text-brand-muted">
            {loading ? 'Loading catalog...' : `${totalCount} verified product(s) found`}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setMobileFiltersOpen(!mobileFiltersOpen)}
            className="lg:hidden"
          >
            <SlidersHorizontal className="h-4 w-4" />
            Filters
          </Button>
          <label htmlFor="sort-select" className="visually-hidden">
            Sort products
          </label>
          <select
            id="sort-select"
            value={sort}
            onChange={(e) => updateParam('sort', e.target.value)}
            className="h-10 rounded-lg border border-brand-border bg-white px-3 text-sm font-medium text-brand-ink"
          >
            <option value="featured">Sort: Featured</option>
            <option value="rating">Sort: Highest Rated</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
            <option value="newest">Sort: Newest</option>
          </select>
        </div>
      </div>

      {mobileFiltersOpen && (
        <div className="mt-4 lg:hidden">
          <div className="mb-2 flex justify-end">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-muted"
            >
              <X className="h-3.5 w-3.5" /> Close Filters
            </button>
          </div>
          {FilterPanel}
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="hidden lg:col-span-3 lg:block">{FilterPanel}</aside>

        <div className="lg:col-span-9">
          {loading ? (
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-80 w-full rounded-2xl" />
              ))}
            </div>
          ) : products.length === 0 ? (
            <div className="rounded-2xl border border-brand-border bg-brand-subtle p-12 text-center">
              <p className="text-base font-bold text-brand-ink">No matching products</p>
              <p className="mt-1 text-sm text-brand-muted">
                Try clearing one of your active filters or searching another term.
              </p>
              <Button className="mt-4" onClick={clearAll}>
                Clear all filters
              </Button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {totalPages > 1 && (
                <div className="mt-8 flex items-center justify-between border-t border-brand-border pt-6">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page <= 1}
                    onClick={() => updateParam('page', page > 2 ? String(page - 1) : null)}
                  >
                    Previous
                  </Button>
                  <span className="text-xs font-semibold text-brand-muted">
                    Page {page} of {totalPages} ({totalCount} items)
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={page >= totalPages}
                    onClick={() => updateParam('page', String(page + 1))}
                  >
                    Next
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <Skeleton className="h-12 w-64" />
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-3">
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
            <Skeleton className="h-80" />
          </div>
        </div>
      }
    >
      <CatalogContent />
    </Suspense>
  );
}
