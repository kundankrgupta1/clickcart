import React from 'react';
import Image from 'next/image';
import { notFound, redirect } from 'next/navigation';
import { fetchEnabledVerticals, fetchStorefrontPage } from '@/lib/api-client';
import { StorefrontPageData } from '@/lib/types';
import { PreviewBar, SectionList } from '@/components/storefront/sections/Sections';

/** Page intro for vertical and campaign pages: title, summary and an optional image. */
function PageIntro({ page }: { page: StorefrontPageData['page'] }) {
  return (
    <header className="relative overflow-hidden border-b border-brand-border bg-brand-subtle">
      {page.imageUrl && <Image src={page.imageUrl} alt="" fill priority sizes="100vw" className="object-cover" />}
      <div className={`relative ${page.imageUrl ? 'bg-gradient-to-r from-black/70 via-black/40 to-transparent' : ''}`}>
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14">
          <h1 className={`text-3xl font-extrabold tracking-tight sm:text-4xl ${page.imageUrl ? 'text-white' : 'text-brand-ink'}`}>{page.title}</h1>
          {page.summary && (
            <p className={`mt-2 max-w-2xl text-base ${page.imageUrl ? 'text-white/90' : 'text-brand-muted'}`}>{page.summary}</p>
          )}
        </div>
      </div>
    </header>
  );
}

export function LandingPageView({ data, intro = true }: { data: StorefrontPageData; intro?: boolean }) {
  return (
    <div className="bg-white">
      {data.preview && <PreviewBar what={`"${data.page.title}"`} />}
      {intro && <PageIntro page={data.page} />}
      {data.sections.length ? (
        <SectionList sections={data.sections} />
      ) : (
        <p className="mx-auto max-w-7xl px-4 py-16 text-center text-sm text-brand-muted sm:px-6">
          Nothing on this page has content yet. Add a section with products or images in the admin panel.
        </p>
      )}
    </div>
  );
}

function Unavailable() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center">
      <p className="text-lg font-bold text-brand-ink">This page could not be loaded</p>
      <p className="mt-1 text-sm text-brand-muted">Please try again in a moment.</p>
    </div>
  );
}

/**
 * A business vertical's landing page (FR-BIZ-001, FR-STF-001). A switched-off vertical is a
 * 404. An enabled vertical without a published page goes to its product listing instead.
 */
export async function VerticalLanding({ vertical, searchParams }: { vertical: string; searchParams: Promise<{ preview?: string }> }) {
  const { preview } = await searchParams;
  const res = await fetchStorefrontPage(vertical, preview);
  if (res.status === 'found') return <LandingPageView data={res.data} />;
  if (res.status === 'error') return <Unavailable />;
  const enabled = (await fetchEnabledVerticals()).find((v) => v.key === vertical);
  if (!enabled) notFound();
  redirect(`/products?category=${encodeURIComponent(enabled.categorySlug)}`);
}

export async function CampaignLanding({ slug, preview }: { slug: string; preview?: string }) {
  const res = await fetchStorefrontPage(slug, preview);
  if (res.status === 'error') return <Unavailable />;
  if (res.status === 'missing' || res.data.page.kind !== 'CAMPAIGN') notFound(); // ended or empty campaigns disappear
  return <LandingPageView data={res.data} />;
}
