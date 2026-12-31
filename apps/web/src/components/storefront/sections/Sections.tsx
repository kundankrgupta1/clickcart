import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Megaphone } from 'lucide-react';
import { HeroBanner, StorefrontBanner, StorefrontSectionData } from '@/lib/types';
import { HeroSlider } from '@/components/storefront/HeroSlider';
import { ProductCard } from '@/components/storefront/ProductCard';

/**
 * FR-STF-001 storefront sections. The API sends only sections with eligible content; each
 * component checks again and renders nothing when empty, so later sections simply move up.
 */

function SectionHeader({ section, viewAll }: { section: StorefrontSectionData; viewAll?: string | null }) {
  if (!section.title && !section.subtitle && !section.sponsor && !viewAll) return null;
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        {section.sponsor && (
          <p className="mb-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
            <Megaphone className="h-3 w-3" aria-hidden="true" />
            {section.sponsor.label}
          </p>
        )}
        {section.title && <h2 className="text-xl font-bold tracking-tight text-brand-ink sm:text-2xl">{section.title}</h2>}
        {section.subtitle && <p className="mt-1 text-sm text-brand-muted">{section.subtitle}</p>}
      </div>
      {viewAll && (
        <Link href={viewAll} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-primary hover:underline">
          View all <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
}

function Shell({ children, tinted = false }: { children: React.ReactNode; tinted?: boolean }) {
  return (
    <section className={tinted ? 'bg-brand-subtle/60' : undefined}>
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">{children}</div>
    </section>
  );
}

/** A banner image that links only when it has a checked destination. */
function BannerTile({ banner, aspect, sizes, priority = false }: { banner: StorefrontBanner; aspect: string; sizes: string; priority?: boolean }) {
  const label = banner.title || banner.subtitle || 'Promotion';
  const body = (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-brand-border bg-brand-subtle ${aspect}`}>
      <Image src={banner.imageUrl} alt={banner.title ?? ''} fill sizes={sizes} priority={priority} className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
      {(banner.title || banner.subtitle || banner.badge) && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-4 sm:p-6">
          {banner.badge && (
            <span className="mb-2 inline-block rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-brand-ink">
              {banner.badge}
            </span>
          )}
          {banner.title && <p className="text-lg font-bold leading-tight text-white sm:text-2xl">{banner.title}</p>}
          {banner.subtitle && <p className="mt-1 text-sm text-white/90">{banner.subtitle}</p>}
        </div>
      )}
    </div>
  );
  return banner.href ? (
    <Link href={banner.href} className="group block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary rounded-2xl" aria-label={label}>
      {body}
    </Link>
  ) : (
    body
  );
}

function HeroSliderSection({ section }: { section: StorefrontSectionData }) {
  const banners = section.banners ?? [];
  if (!banners.length) return null;
  const slides = banners.map(
    (b, i) =>
      ({
        id: `${section.id}-${i}`,
        title: b.title ?? '',
        subtitle: b.subtitle,
        badgeText: b.badge,
        imageUrl: b.imageUrl,
        targetUrl: b.href ?? '',
      }) as unknown as HeroBanner,
  );
  return (
    <>
      {section.sponsor && (
        <p className="mx-auto max-w-7xl px-4 pt-3 text-right text-[11px] font-semibold text-amber-900 sm:px-6">{section.sponsor.label}</p>
      )}
      <HeroSlider banners={slides} />
    </>
  );
}

function FullBannerSection({ section }: { section: StorefrontSectionData }) {
  const [banner] = section.banners ?? [];
  if (!banner) return null;
  return (
    <Shell>
      <SectionHeader section={section} />
      <BannerTile banner={banner} aspect="aspect-[16/7] sm:aspect-[16/5]" sizes="(max-width: 1280px) 100vw, 1280px" />
    </Shell>
  );
}

function PromoCardsSection({ section, columns }: { section: StorefrontSectionData; columns: 2 | 3 }) {
  const banners = section.banners ?? [];
  if (!banners.length) return null;
  return (
    <Shell>
      <SectionHeader section={section} />
      <div className={`grid grid-cols-1 gap-4 sm:gap-5 ${columns === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'}`}>
        {banners.map((b, i) => (
          <BannerTile key={i} banner={b} aspect={columns === 2 ? 'aspect-[16/9]' : 'aspect-[4/3]'} sizes={columns === 2 ? '(max-width: 640px) 100vw, 50vw' : '(max-width: 640px) 100vw, 33vw'} />
        ))}
      </div>
    </Shell>
  );
}

function CategoryTilesSection({ section }: { section: StorefrontSectionData }) {
  const tiles = section.tiles ?? [];
  if (!tiles.length) return null;
  return (
    <Shell>
      <SectionHeader section={section} />
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link
              href={t.href}
              className="group flex h-full flex-col overflow-hidden rounded-2xl border border-brand-border bg-white transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              <div className="relative aspect-square w-full bg-brand-subtle">
                {t.imageUrl && (
                  <Image src={t.imageUrl} alt="" fill sizes="(max-width: 640px) 50vw, 20vw" className="object-cover transition-transform duration-500 group-hover:scale-105" />
                )}
              </div>
              <div className="flex flex-1 items-center justify-between gap-2 p-3">
                <span className="text-sm font-semibold text-brand-ink">{t.name}</span>
                <span className="text-xs text-brand-muted">{t.productCount}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function CollectionCardsSection({ section }: { section: StorefrontSectionData }) {
  const cards = section.collections ?? [];
  if (!cards.length) return null;
  return (
    <Shell>
      <SectionHeader section={section} />
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <li key={c.id}>
            <Link
              href={c.href}
              className="group relative block aspect-[4/3] overflow-hidden rounded-2xl border border-brand-border bg-brand-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              {c.imageUrl && (
                <Image src={c.imageUrl} alt="" fill sizes="(max-width: 640px) 100vw, 33vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              )}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-5">
                <p className="text-lg font-bold text-white">{c.name}</p>
                {c.description && <p className="mt-0.5 line-clamp-2 text-sm text-white/90">{c.description}</p>}
                <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-white">
                  Shop the collection <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </p>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function ProductGridSection({ section }: { section: StorefrontSectionData }) {
  const products = section.products ?? [];
  if (!products.length) return null;
  return (
    <Shell tinted>
      <SectionHeader section={section} viewAll={section.viewAllHref} />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </Shell>
  );
}

function ProductCarouselSection({ section }: { section: StorefrontSectionData }) {
  const products = section.products ?? [];
  if (!products.length) return null;
  return (
    <Shell>
      <SectionHeader section={section} viewAll={section.viewAllHref} />
      <ul
        className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-3 sm:-mx-6 sm:px-6"
        aria-label={section.title ?? 'Products'}
      >
        {products.map((p) => (
          <li key={p.id} className="w-64 shrink-0 snap-start sm:w-72">
            <ProductCard product={p} />
          </li>
        ))}
      </ul>
    </Shell>
  );
}

function BrandSpotlightSection({ section }: { section: StorefrontSectionData }) {
  const products = section.products ?? [];
  if (!section.brand || !products.length) return null;
  return (
    <Shell tinted>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[18rem_1fr]">
        <div className="relative flex min-h-48 flex-col justify-end overflow-hidden rounded-2xl border border-brand-border bg-brand-ink p-6">
          {section.brand.imageUrl && (
            <Image src={section.brand.imageUrl} alt="" fill sizes="18rem" className="object-cover opacity-60" />
          )}
          <div className="relative">
            {section.sponsor && (
              <p className="mb-2 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">{section.sponsor.label}</p>
            )}
            <p className="text-xs font-semibold uppercase tracking-wider text-white/80">Brand spotlight</p>
            <p className="mt-1 text-2xl font-bold text-white">{section.title || section.brand.name}</p>
            {section.subtitle && <p className="mt-1 text-sm text-white/90">{section.subtitle}</p>}
            <Link href={section.brand.href} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-white underline-offset-4 hover:underline">
              Shop {section.brand.name} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
        <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0" aria-label={`${section.brand.name} products`}>
          {products.map((p) => (
            <li key={p.id} className="w-64 shrink-0 snap-start">
              <ProductCard product={p} />
            </li>
          ))}
        </ul>
      </div>
    </Shell>
  );
}

function CampaignShowcaseSection({ section }: { section: StorefrontSectionData }) {
  const campaigns = section.campaigns ?? [];
  if (!campaigns.length) return null;
  return (
    <Shell>
      <SectionHeader section={section} />
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {campaigns.map((c) => (
          <li key={c.href}>
            <Link
              href={c.href}
              className="group relative flex aspect-[16/7] items-end overflow-hidden rounded-2xl border border-brand-border bg-gradient-to-br from-brand-primary to-brand-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              {c.imageUrl && (
                <Image src={c.imageUrl} alt="" fill sizes="(max-width: 640px) 100vw, 50vw" className="object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
              )}
              <div className="relative w-full bg-gradient-to-t from-black/75 to-transparent p-5">
                <p className="text-xl font-bold text-white">{c.title}</p>
                {c.summary && <p className="mt-1 line-clamp-2 text-sm text-white/90">{c.summary}</p>}
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </Shell>
  );
}

/** Renders sections in order; an unknown or empty one renders nothing. */
export function SectionList({ sections }: { sections: StorefrontSectionData[] }) {
  return (
    <>
      {sections.map((s) => {
        switch (s.layout) {
          case 'HERO_SLIDER':
            return <HeroSliderSection key={s.id} section={s} />;
          case 'FULL_BANNER':
            return <FullBannerSection key={s.id} section={s} />;
          case 'PROMO_CARDS_2':
            return <PromoCardsSection key={s.id} section={s} columns={2} />;
          case 'PROMO_CARDS_3':
            return <PromoCardsSection key={s.id} section={s} columns={3} />;
          case 'CATEGORY_TILES':
            return <CategoryTilesSection key={s.id} section={s} />;
          case 'COLLECTION_CARDS':
            return <CollectionCardsSection key={s.id} section={s} />;
          case 'PRODUCT_GRID':
            return <ProductGridSection key={s.id} section={s} />;
          case 'PRODUCT_CAROUSEL':
            return <ProductCarouselSection key={s.id} section={s} />;
          case 'BRAND_SPOTLIGHT':
            return <BrandSpotlightSection key={s.id} section={s} />;
          case 'CAMPAIGN_SHOWCASE':
            return <CampaignShowcaseSection key={s.id} section={s} />;
          default:
            return null;
        }
      })}
    </>
  );
}

/** Shown only on preview links: the page may not be visible to shoppers yet. */
export function PreviewBar({ what }: { what: string }) {
  return (
    <div role="status" className="sticky top-0 z-40 bg-amber-400 px-4 py-2 text-center text-sm font-semibold text-amber-950">
      Preview of {what}: drafts and scheduled content are shown. Shoppers see only what is published and live.
    </div>
  );
}
