'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import { useAdminAuth } from '@/context/AuthContext';
import { fetchAdminCategories, updateAttributeDefinitions } from '@/lib/api-client';
import { Category, CategoryAttributeField } from '@/lib/types';
import { Badge, Card } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';

/**
 * FR-CAT-001/003: the attributes each category or subcategory asks for when a product is added,
 * which of them define variants (SKUs), and which are storefront filters. Existing product values
 * are never changed here; an attribute in use is retired (Active off) rather than removed.
 */

type FieldType = CategoryAttributeField['type'];
const TYPES: Array<{ value: FieldType; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'number', label: 'Number' },
  { value: 'measurement', label: 'Measurement (with unit)' },
  { value: 'boolean', label: 'Yes / No' },
  { value: 'select', label: 'One choice from a list' },
  { value: 'multiselect', label: 'Several choices from a list' },
];
const hasList = (t: FieldType) => t === 'select' || t === 'multiselect';
const defaultFilterable = (t: FieldType) => hasList(t) || t === 'boolean';

interface Row extends CategoryAttributeField {
  /** Options as typed, one per line. */
  optionsText: string;
  saved: boolean;
}

const toRows = (fields: CategoryAttributeField[]): Row[] =>
  (fields ?? []).map((f) => ({ ...f, optionsText: (f.options ?? []).join('\n'), saved: true }));

const keyFromLabel = (label: string) => {
  const words = label.replace(/[^a-zA-Z0-9 ]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  const key = words.map((w, i) => (i ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('');
  return /^[a-z]/.test(key) ? key.slice(0, 40) : '';
};

export default function CategoryAttributesPage() {
  const { token } = useAdminAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [target, setTarget] = useState<{ kind: 'category' | 'subcategory'; id: string } | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const load = (keep?: { kind: 'category' | 'subcategory'; id: string }) =>
    fetchAdminCategories(token)
      .then((cats) => {
        setCategories(cats);
        const t = keep ?? (cats[0] ? { kind: 'category' as const, id: cats[0].id } : null);
        if (t) select(t, cats, true);
      })
      .catch((err) => setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Could not load categories' }));

  useEffect(() => {
    if (token) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const find = (t: { kind: 'category' | 'subcategory'; id: string }, cats = categories) => {
    for (const c of cats) {
      if (t.kind === 'category' && c.id === t.id) return { category: c, sub: null };
      const sub = c.subcategories?.find((s) => s.id === t.id);
      if (t.kind === 'subcategory' && sub) return { category: c, sub };
    }
    return null;
  };

  const select = (t: { kind: 'category' | 'subcategory'; id: string }, cats = categories, force = false) => {
    if (!force && dirty && !window.confirm('Discard unsaved attribute changes?')) return;
    const found = find(t, cats);
    if (!found) return;
    setTarget(t);
    setRows(toRows(found.sub ? found.sub.attributeSchema : found.category.attributeSchema));
    setDirty(false);
    setFeedback(null);
  };

  const current = useMemo(() => (target ? find(target) : null), [target, categories]); // eslint-disable-line react-hooks/exhaustive-deps
  const usesCategoryList = Boolean(current?.sub && !(current.sub.attributeSchema?.length));

  const update = (i: number, patch: Partial<Row>) => {
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setDirty(true);
  };
  const move = (i: number, by: number) => {
    setRows((prev) => {
      const next = [...prev];
      const [r] = next.splice(i, 1);
      next.splice(i + by, 0, r);
      return next;
    });
    setDirty(true);
  };
  const addRow = () => {
    setRows((prev) => [...prev, { key: '', label: '', type: 'text', optionsText: '', saved: false }]);
    setDirty(true);
  };

  const save = async () => {
    if (!target) return;
    setSaving(true);
    setFeedback(null);
    const attributes: CategoryAttributeField[] = rows.map(({ optionsText, saved: _saved, ...f }) => {
      const out: CategoryAttributeField = { ...f, key: f.key.trim(), label: f.label.trim() };
      if (hasList(f.type)) out.options = optionsText.split('\n').map((o) => o.trim()).filter(Boolean);
      else delete out.options;
      if (f.type !== 'measurement' && f.type !== 'number') delete out.unit;
      if (f.type !== 'select') delete out.variantAxis;
      return out;
    });
    try {
      const cats = await updateAttributeDefinitions(target.id, attributes, target.kind === 'subcategory', token);
      setCategories(cats);
      setDirty(false);
      const found = find(target, cats);
      if (found) setRows(toRows(found.sub ? found.sub.attributeSchema : found.category.attributeSchema));
      setFeedback({ type: 'ok', msg: 'Saved. New and edited products use these attributes from now on.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Could not save' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-brand-ink">
          <SlidersHorizontal className="h-6 w-6 text-brand-primary" aria-hidden="true" />
          Category Attributes
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-brand-muted">
          Choose what each category asks for when a product is added. Mark a list attribute as a
          variant option (such as size or colour) to sell each choice as its own SKU, and as a filter
          to let shoppers narrow the listing by it. Saved products keep their values.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[16rem_1fr]">
        <Card className="h-fit p-3">
          <nav aria-label="Categories" className="space-y-1 text-sm">
            {categories.map((c) => (
              <div key={c.id}>
                <button
                  type="button"
                  onClick={() => select({ kind: 'category', id: c.id })}
                  className={`w-full rounded px-2 py-1.5 text-left font-semibold ${target?.id === c.id ? 'bg-brand-primary/10 text-brand-ink' : 'text-brand-ink hover:bg-brand-subtle'}`}
                >
                  {c.name}
                </button>
                {(c.subcategories ?? []).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => select({ kind: 'subcategory', id: s.id })}
                    className={`ml-3 block w-[calc(100%-0.75rem)] rounded px-2 py-1 text-left text-xs ${target?.id === s.id ? 'bg-brand-primary/10 text-brand-ink' : 'text-brand-muted hover:bg-brand-subtle'}`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            ))}
          </nav>
        </Card>

        <Card className="p-6">
          {!current ? (
            <p className="text-sm text-brand-muted">Loading…</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-base font-bold text-brand-ink">
                  {current.sub ? `${current.category.name} → ${current.sub.name}` : current.category.name}
                </h2>
                <Badge variant="accent">{rows.filter((r) => r.active !== false).length} active</Badge>
              </div>
              {usesCategoryList && (
                <p className="mt-2 text-xs text-brand-muted">
                  This subcategory has no list of its own and uses {current.category.name}&apos;s. Adding attributes here gives it its own list.
                </p>
              )}
              {!current.sub && (
                <p className="mt-2 text-xs text-brand-muted">
                  Subcategories with their own list use that list instead of this one.
                </p>
              )}

              <div className="mt-4 space-y-3">
                {rows.map((r, i) => (
                  <div
                    key={i}
                    className={`rounded-lg border p-3 ${r.active === false ? 'border-dashed border-brand-border bg-brand-subtle/60 opacity-75' : 'border-brand-border'}`}
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-[1fr_10rem_14rem]">
                      <label className="text-xs font-semibold text-brand-muted">
                        Name shown to staff and shoppers
                        <input
                          value={r.label}
                          onChange={(e) =>
                            update(i, { label: e.target.value, ...(r.saved ? {} : { key: keyFromLabel(e.target.value) }) })
                          }
                          className="mt-1 block h-9 w-full rounded border border-brand-border bg-white px-2 text-sm text-brand-ink"
                        />
                      </label>
                      <label className="text-xs font-semibold text-brand-muted">
                        Code
                        <input
                          value={r.key}
                          readOnly={r.saved}
                          title={r.saved ? 'Saved codes cannot change: products store their values under this code' : undefined}
                          onChange={(e) => update(i, { key: e.target.value })}
                          className={`mt-1 block h-9 w-full rounded border border-brand-border px-2 font-mono text-xs ${r.saved ? 'bg-brand-subtle text-brand-muted' : 'bg-white'}`}
                        />
                      </label>
                      <label className="text-xs font-semibold text-brand-muted">
                        Kind of value
                        <select
                          value={r.type}
                          disabled={r.saved}
                          title={r.saved ? 'Saved attributes keep their kind so existing values stay valid' : undefined}
                          onChange={(e) => update(i, { type: e.target.value as FieldType })}
                          className="mt-1 block h-9 w-full rounded border border-brand-border bg-white px-2 text-sm"
                        >
                          {TYPES.map((t) => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {hasList(r.type) && (
                      <label className="mt-3 block text-xs font-semibold text-brand-muted">
                        Choices, one per line (shown in this order)
                        <textarea
                          rows={3}
                          value={r.optionsText}
                          onChange={(e) => update(i, { optionsText: e.target.value })}
                          className="mt-1 block w-full rounded border border-brand-border bg-white p-2 text-sm"
                        />
                      </label>
                    )}
                    {(r.type === 'measurement' || r.type === 'number') && (
                      <label className="mt-3 block text-xs font-semibold text-brand-muted">
                        Unit {r.type === 'measurement' ? '(required)' : '(optional)'}
                        <input
                          value={r.unit ?? ''}
                          placeholder="cm, inch, ml, GB…"
                          onChange={(e) => update(i, { unit: e.target.value })}
                          className="mt-1 block h-9 w-40 rounded border border-brand-border bg-white px-2 text-sm"
                        />
                      </label>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-brand-ink">
                      <label className="flex items-center gap-1.5">
                        <input type="checkbox" className="accent-brand-primary" checked={Boolean(r.required)} onChange={(e) => update(i, { required: e.target.checked })} />
                        Required
                      </label>
                      {r.type === 'select' && (
                        <label className="flex items-center gap-1.5" title="Each choice becomes a separate SKU with its own price and stock">
                          <input type="checkbox" className="accent-brand-primary" checked={Boolean(r.variantAxis)} onChange={(e) => update(i, { variantAxis: e.target.checked })} />
                          Variant option (separate SKU per choice)
                        </label>
                      )}
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          className="accent-brand-primary"
                          checked={r.filterable ?? defaultFilterable(r.type)}
                          onChange={(e) => update(i, { filterable: e.target.checked })}
                        />
                        Storefront filter
                      </label>
                      <label className="flex items-center gap-1.5" title="Untick to retire: hidden from new products and filters, kept on existing ones">
                        <input type="checkbox" className="accent-brand-primary" checked={r.active !== false} onChange={(e) => update(i, { active: e.target.checked ? undefined : false })} />
                        Active
                      </label>
                      <span className="ml-auto flex items-center gap-1">
                        <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1 text-brand-muted hover:bg-brand-subtle disabled:opacity-30">
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button type="button" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="rounded p-1 text-brand-muted hover:bg-brand-subtle disabled:opacity-30">
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${r.label || 'attribute'}`}
                          onClick={() => {
                            setRows((prev) => prev.filter((_, j) => j !== i));
                            setDirty(true);
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Products that use it block removal; retire it instead"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {feedback && (
                <p
                  role={feedback.type === 'err' ? 'alert' : 'status'}
                  className={`mt-4 whitespace-pre-line rounded-lg p-3 text-sm ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}
                >
                  {feedback.type === 'err' ? feedback.msg.split(', Attribute').join('\nAttribute') : feedback.msg}
                </p>
              )}

              <div className="mt-5 flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={addRow}>
                  <Plus className="h-4 w-4" />
                  Add attribute
                </Button>
                <Button type="button" size="sm" onClick={save} disabled={saving || !dirty}>
                  {saving ? 'Saving…' : 'Save attributes'}
                </Button>
                {dirty && (
                  <Button type="button" variant="outline" size="sm" onClick={() => select(target!, categories, true)}>
                    Discard changes
                  </Button>
                )}
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
