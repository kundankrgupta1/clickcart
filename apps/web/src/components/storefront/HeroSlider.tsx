'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ArrowRight, Images } from 'lucide-react';
import { HeroBanner } from '@/lib/types';

export function HeroSlider({ banners }: { banners: HeroBanner[] }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = banners.length;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, 5000);
    return () => clearInterval(timer);
  }, [count, paused]);

  if (count === 0) {
    return (
      <section className="border-b border-brand-border bg-brand-subtle">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-brand-border bg-white px-6 py-14 text-center">
            <Images className="h-8 w-8 text-slate-300" aria-hidden="true" />
            <p className="mt-3 text-sm font-bold text-brand-ink">
              No Hero Slider Banners Published Yet
            </p>
            <p className="mt-1 text-xs text-brand-muted">
              Add promotional slider images in the Admin Console under Hero Slider Banners to showcase featured categories, brands, or products.
            </p>
          </div>
        </div>
      </section>
    );
  }

  const prevSlide = () => setActiveIndex((prev) => (prev - 1 + count) % count);
  const nextSlide = () => setActiveIndex((prev) => (prev + 1) % count);

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured Storefront Promotions"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="border-b border-brand-border bg-brand-subtle"
    >
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6">
        <div className="relative overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm">
          {/* Slides Track */}
          <div
            className="flex transition-transform duration-500 ease-out"
            style={{ transform: `translateX(-${activeIndex * 100}%)` }}
          >
            {banners.map((banner) => (
              <Link
                key={banner.id}
                href={banner.targetUrl || '/products'}
                className="group relative block w-full shrink-0 aspect-[16/7] sm:aspect-[16/5] overflow-hidden bg-slate-900"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={banner.imageUrl}
                  alt={banner.title}
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/75 via-slate-950/35 to-transparent" />
                <div className="absolute inset-y-0 left-0 flex max-w-xl flex-col justify-center px-6 sm:px-12">
                  {banner.badgeText && (
                    <span className="mb-2 inline-flex w-fit rounded-full bg-brand-primary px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                      {banner.badgeText}
                    </span>
                  )}
                  <h2 className="text-xl font-extrabold tracking-tight text-white sm:text-3xl lg:text-4xl">
                    {banner.title}
                  </h2>
                  {banner.subtitle && (
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-200 sm:text-sm">
                      {banner.subtitle}
                    </p>
                  )}
                  <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-brand-ink shadow-sm transition-colors group-hover:bg-brand-primary group-hover:text-white">
                    Shop Now
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {/* Left / Right Flipkart-Style Controls */}
          {count > 1 && (
            <>
              <button
                type="button"
                onClick={prevSlide}
                aria-label="Previous hero slide"
                className="absolute left-3 top-1/2 -translate-y-1/2 flex h-11 w-9 items-center justify-center rounded-lg bg-white/90 text-brand-ink shadow-md transition-colors hover:bg-white"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={nextSlide}
                aria-label="Next hero slide"
                className="absolute right-3 top-1/2 -translate-y-1/2 flex h-11 w-9 items-center justify-center rounded-lg bg-white/90 text-brand-ink shadow-md transition-colors hover:bg-white"
              >
                <ChevronRight className="h-5 w-5" />
              </button>

              {/* Indicator Dots */}
              <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-slate-900/50 px-2.5 py-1">
                {banners.map((b, idx) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Go to slide ${idx + 1}: ${b.title}`}
                    aria-current={idx === activeIndex ? 'true' : undefined}
                    className={`h-2 rounded-full transition-all ${
                      idx === activeIndex ? 'w-6 bg-white' : 'w-2 bg-white/50 hover:bg-white/80'
                    }`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
