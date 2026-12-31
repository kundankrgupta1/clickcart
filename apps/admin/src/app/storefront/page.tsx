'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LayoutTemplate, Plus } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { AdminStorefrontPage, createCampaignPage, fetchStorefrontPages } from '@/lib/api-client';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { DateRangeFields, Feedback, inputCls, labelCls } from '@/components/merch/shared';

const KIND: Record<string, string> = { HOME: 'Homepage', VERTICAL: 'Business vertical', CAMPAIGN: 'Campaign' };

/** FR-STF-001: the homepage, one landing page per business vertical, and campaign pages. */
export default function StorefrontPagesPage() {
  const { token } = useAdminAuth();
  const router = useRouter();
  const [pages, setPages] = useState<AdminStorefrontPage[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [dates, setDates] = useState<{ startsAt: string | null; endsAt: string | null }>({ startsAt: null, endsAt: null });
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    if (token) fetchStorefrontPages(token).then(setPages).catch((e) => setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not load pages' }));
  }, [token]);

  const create = async () => {
    setFeedback(null);
    try {
      const page = await createCampaignPage({ title, ...dates }, token);
      router.push(`/storefront/${page.id}`);
    } catch (e) {
      setFeedback({ type: 'err', msg: e instanceof Error ? e.message : 'Could not create the campaign' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-brand-ink">
            <LayoutTemplate className="h-6 w-6 text-brand-primary" aria-hidden="true" />
            Storefront Pages
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-brand-muted">
            Build each page from ready-made sections: banners, category tiles, collections, product rows and more. A section
            with nothing to show is left out by itself, and ended campaigns disappear.
          </p>
        </div>
        <Button size="sm" onClick={() => setCreating((x) => !x)}>
          <Plus className="h-4 w-4" /> New campaign
        </Button>
      </div>

      {creating && (
        <Card className="space-y-4 p-5">
          <label className={`${labelCls} max-w-md`}>
            Campaign name *
            <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Makar Sankranti Specials" />
          </label>
          <DateRangeFields startsAt={dates.startsAt} endsAt={dates.endsAt} onChange={setDates} hint="When the campaign runs." />
          <Button size="sm" onClick={create} disabled={!title.trim()}>
            Create and add sections
          </Button>
        </Card>
      )}
      <Feedback value={feedback} />

      <Card className="overflow-x-auto p-0">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-brand-border bg-brand-subtle text-xs uppercase text-brand-muted">
            <tr>
              <th className="px-4 py-3">Page</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Sections</th>
              <th className="px-4 py-3">State</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(pages ?? []).map((p) => (
              <tr key={p.id} className="hover:bg-brand-subtle/50">
                <td className="px-4 py-3">
                  <Link href={`/storefront/${p.id}`} className="font-semibold text-brand-ink hover:text-brand-primary">{p.title}</Link>
                  <p className="text-xs text-brand-muted">{p.path}</p>
                </td>
                <td className="px-4 py-3 text-xs text-brand-muted">{KIND[p.kind]}</td>
                <td className="px-4 py-3 text-xs text-brand-muted">{p.sectionCount ?? 0}</td>
                <td className="px-4 py-3">
                  {p.live ? <Badge variant="trust">Published</Badge> : p.status === 'PUBLISHED' ? <Badge variant="warning">Scheduled or ended</Badge> : <Badge>Draft</Badge>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
