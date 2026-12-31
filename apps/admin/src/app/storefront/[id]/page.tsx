'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowLeft, ArrowUp, Eye, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import {
  addStorefrontSection,
  AdminSection,
  AdminStorefrontPage,
  deleteCampaignPage,
  deleteStorefrontSection,
  fetchStorefrontPage,
  pagePreviewLink,
  reorderStorefrontSections,
  SectionInput,
  SectionLayout,
  SectionState,
  STOREFRONT_URL,
  updateStorefrontPage,
  updateStorefrontSection,
} from '@/lib/api-client';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { DateRangeFields, Feedback, ImageField, inputCls, labelCls, useMerchData } from '@/components/merch/shared';
import { LAYOUTS, layoutName, SectionForm } from '@/components/merch/SectionForm';

const STATE: Record<SectionState, { label: string; variant: 'trust' | 'neutral' | 'warning' }> = {
  SHOWING: { label: 'Showing', variant: 'trust' },
  OFF: { label: 'Switched off', variant: 'neutral' },
  SCHEDULED: { label: 'Scheduled', variant: 'warning' },
  ENDED: { label: 'Ended', variant: 'neutral' },
  NO_CONTENT: { label: 'Hidden: nothing to show', variant: 'warning' },
};

/** FR-STF-001: page settings, its sections in order, preview and publish. */
export default function StorefrontPageEditor({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { token } = useAdminAuth();
  const { data, error: dataError } = useMerchData();
  const [page, setPage] = useState<AdminStorefrontPage | null>(null);
  const [settings, setSettings] = useState({ title: '', slug: '', summary: '', imageUrl: '', imageR2Key: '', startsAt: null as string | null, endsAt: null as string | null });
  const [editing, setEditing] = useState<{ layout: SectionLayout; section?: AdminSection } | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const apply = (p: AdminStorefrontPage) => {
    setPage(p);
    setSettings({ title: p.title, slug: p.slug, summary: p.summary ?? '', imageUrl: p.imageUrl ?? '', imageR2Key: p.imageR2Key ?? '', startsAt: p.startsAt, endsAt: p.endsAt });
  };

  useEffect(() => {
    if (token) fetchStorefrontPage(id, token).then(apply).catch((e) => setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not load the page' }));
  }, [id, token]);

  const run = async (fn: () => Promise<AdminStorefrontPage>, ok?: string) => {
    setFeedback(null);
    try {
      const p = await fn();
      setPage(p);
      if (ok) setFeedback({ type: 'ok', msg: ok });
      return true;
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Something went wrong' });
      return false;
    }
  };

  if (dataError) return <p className="text-sm text-red-700" role="alert">{dataError}</p>;
  if (!page || !data) return feedback ? <Feedback value={feedback} /> : <p className="text-sm text-brand-muted">Loading…</p>;

  const isCampaign = page.kind === 'CAMPAIGN';
  const sections = page.sections ?? [];
  const showing = sections.filter((s) => s.state === 'SHOWING').length;

  const saveSettings = (status: 'DRAFT' | 'PUBLISHED') =>
    run(async () => {
      const p = await updateStorefrontPage(page.id, { ...settings, slug: isCampaign ? settings.slug : undefined, status }, token);
      apply(p);
      return p;
    }, status === 'PUBLISHED' ? (page.kind === 'HOME' ? 'Published. The storefront homepage is now built from these sections.' : 'Published.') : 'Saved as a draft. Shoppers cannot see this page.');

  const saveSection = async (input: SectionInput) => {
    const ok = await run(
      () => (editing?.section ? updateStorefrontSection(editing.section.id, input, token) : addStorefrontSection(page.id, input, token)),
      'Section saved.',
    );
    if (ok) setEditing(null);
  };

  const move = (i: number, by: number) => {
    const ids = sections.map((s) => s.id);
    const [x] = ids.splice(i, 1);
    ids.splice(i + by, 0, x);
    run(() => reorderStorefrontSections(page.id, ids, token));
  };

  const preview = async () => {
    try {
      const { path } = await pagePreviewLink(page.id, token);
      window.open(`${STOREFRONT_URL}${path}`, '_blank', 'noopener');
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not create a preview link' });
    }
  };

  return (
    <div className="space-y-6">
      <Link href="/storefront" className="inline-flex items-center gap-1 text-sm text-brand-muted hover:text-brand-ink">
        <ArrowLeft className="h-4 w-4" /> All pages
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-brand-ink">{page.title}</h1>
          <p className="text-sm text-brand-muted">
            {STOREFRONT_URL}{page.path} · {page.live ? 'Published' : page.status === 'PUBLISHED' ? 'Published, outside its dates' : 'Draft'} · {showing} of {sections.length} sections showing
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={preview}>
          <Eye className="h-4 w-4" /> Preview in the store
        </Button>
      </div>
      {page.kind === 'HOME' && page.status !== 'PUBLISHED' && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          The storefront still shows the original homepage. Publish this page to replace it with these sections; unpublish to go back.
        </p>
      )}

      <Card className="space-y-4 p-6">
        <h2 className="text-base font-bold text-brand-ink">Page settings</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <label className={labelCls}>
            Title *
            <input className={inputCls} value={settings.title} onChange={(e) => setSettings({ ...settings, title: e.target.value })} />
          </label>
          {isCampaign && (
            <label className={labelCls}>
              Web address
              <div className="mt-1 flex items-center rounded-lg border border-brand-border bg-white pl-3 text-sm">
                <span className="text-brand-muted">/campaigns/</span>
                <input className="h-10 w-full rounded-r-lg px-1 outline-none" value={settings.slug} onChange={(e) => setSettings({ ...settings, slug: e.target.value })} />
              </div>
            </label>
          )}
          {page.kind !== 'HOME' && (
            <label className={`${labelCls} md:col-span-2`}>
              Introduction shown at the top{isCampaign ? ' and on campaign cards' : ''}
              <textarea rows={2} className="mt-1 block w-full rounded-lg border border-brand-border p-3 text-sm" value={settings.summary} onChange={(e) => setSettings({ ...settings, summary: e.target.value })} />
            </label>
          )}
        </div>
        {page.kind !== 'HOME' && (
          <ImageField label="Page banner (optional)" url={settings.imageUrl || null} onChange={(v) => setSettings({ ...settings, imageUrl: v?.imageUrl ?? '', imageR2Key: v?.imageR2Key ?? '' })} />
        )}
        {isCampaign && <DateRangeFields startsAt={settings.startsAt} endsAt={settings.endsAt} onChange={(v) => setSettings({ ...settings, ...v })} hint="When the campaign runs." />}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => saveSettings('PUBLISHED')}>{page.status === 'PUBLISHED' ? 'Save' : 'Publish page'}</Button>
          <Button size="sm" variant="outline" onClick={() => saveSettings('DRAFT')}>{page.status === 'PUBLISHED' ? 'Unpublish' : 'Save as draft'}</Button>
          {isCampaign && (
            <Button
              size="sm"
              variant="danger"
              className="ml-auto"
              onClick={async () => {
                if (!window.confirm(`Delete the campaign "${page.title}" and its sections? Products and collections are not affected.`)) return;
                await deleteCampaignPage(page.id, token);
                router.push('/storefront');
              }}
            >
              Delete campaign
            </Button>
          )}
        </div>
      </Card>

      <Feedback value={feedback} />

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-brand-ink">Sections, top to bottom</h2>
          {!editing && (
            <Button size="sm" variant="outline" onClick={() => setChoosing((x) => !x)}>
              <Plus className="h-4 w-4" /> Add a section
            </Button>
          )}
        </div>

        {choosing && !editing && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {LAYOUTS.map((l) => (
              <button
                key={l.value}
                type="button"
                onClick={() => {
                  setEditing({ layout: l.value });
                  setChoosing(false);
                }}
                className="rounded-lg border border-brand-border p-3 text-left hover:border-brand-primary hover:bg-brand-primary/5"
              >
                <span className="block text-sm font-semibold text-brand-ink">{l.name}</span>
                <span className="block text-xs text-brand-muted">{l.description}</span>
              </button>
            ))}
          </div>
        )}

        {editing && !editing.section && (
          <SectionForm data={data} layout={editing.layout} pageKind={page.kind} onSave={saveSection} onCancel={() => setEditing(null)} />
        )}

        <ol className="space-y-2">
          {sections.map((s, i) =>
            editing?.section?.id === s.id ? (
              <li key={s.id}>
                <SectionForm data={data} initial={s} layout={s.layout} pageKind={page.kind} onSave={saveSection} onCancel={() => setEditing(null)} />
              </li>
            ) : (
              <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-brand-border p-3">
                <span className="w-6 text-center text-xs font-bold text-brand-muted">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-brand-ink">
                    {s.title || layoutName(s.layout)}
                    {s.isSponsored && <span className="ml-2 text-xs font-normal text-amber-800">Sponsored · {s.sponsorName}</span>}
                  </p>
                  <p className="text-xs text-brand-muted">{layoutName(s.layout)}</p>
                </div>
                <Badge variant={STATE[s.state].variant}>{STATE[s.state].label}</Badge>
                <span className="flex items-center">
                  <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-brand-muted hover:bg-brand-subtle disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" aria-label="Move down" disabled={i === sections.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-brand-muted hover:bg-brand-subtle disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" aria-label={`Edit ${s.title || layoutName(s.layout)}`} onClick={() => setEditing({ layout: s.layout, section: s })} className="rounded p-1 text-brand-muted hover:bg-brand-subtle"><Pencil className="h-4 w-4" /></button>
                  <button
                    type="button"
                    aria-label={`Delete ${s.title || layoutName(s.layout)}`}
                    onClick={() => window.confirm('Delete this section?') && run(() => deleteStorefrontSection(s.id, token))}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              </li>
            ),
          )}
          {!sections.length && <li className="py-6 text-center text-sm text-brand-muted">No sections yet. Add one to start building the page.</li>}
        </ol>
      </Card>
    </div>
  );
}
