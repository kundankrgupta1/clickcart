'use client';

import React, { useState } from 'react';
import { Wand2 } from 'lucide-react';
import { previewVariantCombinations, VariantCombination } from '@/lib/api-client';
import { CategoryAttributeField } from '@/lib/types';
import { Button } from '@/components/ui/button';

/**
 * FR-SKU-001: pick option values (for example sizes S, M and colours Red, Blue), preview every
 * combination with a suggested SKU code, then add the chosen ones as new rows. Nothing is saved
 * until the product form itself is saved.
 */
export function VariantGenerator({
  axes,
  categoryId,
  subcategoryId,
  productId,
  defaultPrefix,
  existing,
  token,
  onAdd,
}: {
  axes: CategoryAttributeField[];
  categoryId: string;
  subcategoryId?: string;
  productId?: string;
  defaultPrefix: string;
  /** Combinations already in the form (saved or not), so they are not offered twice. */
  existing: Array<{ sku: string; attributes: Record<string, string> }>;
  token?: string | null;
  onAdd: (rows: VariantCombination[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [prefix, setPrefix] = useState('');
  const [preview, setPreview] = useState<VariantCombination[] | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!axes.length) return null;

  const key = (a: Record<string, string>) =>
    JSON.stringify(Object.keys(a).sort().map((k) => [k, a[k]]));
  const inForm = new Set(existing.map((e) => key(e.attributes)));
  const skusInForm = new Set(existing.map((e) => e.sku.trim().toUpperCase()));

  const toggle = (axis: string, value: string) => {
    setPreview(null);
    setChosen((prev) => {
      const cur = prev[axis] ?? [];
      return { ...prev, [axis]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] };
    });
  };

  const runPreview = async () => {
    setBusy(true);
    setError(null);
    try {
      const { combinations } = await previewVariantCombinations(
        { categoryId, subcategoryId, productId, values: chosen, skuPrefix: prefix || defaultPrefix },
        token,
      );
      const rows = combinations.map((c) => ({
        ...c,
        exists: c.exists || inForm.has(key(c.attributes)),
      }));
      // A suggested code may already be typed into an unsaved row.
      for (const c of rows) {
        if (c.exists) continue;
        let sku = c.sku;
        for (let n = 2; skusInForm.has(sku); n++) sku = `${c.sku}-${n}`;
        skusInForm.add(sku);
        c.sku = sku;
      }
      setPreview(rows);
      setPicked(new Set(rows.map((c, i) => (c.exists ? -1 : i)).filter((i) => i >= 0)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not build combinations');
    } finally {
      setBusy(false);
    }
  };

  const add = () => {
    if (!preview) return;
    onAdd(preview.filter((_, i) => picked.has(i)));
    setPreview(null);
    setChosen({});
    setOpen(false);
  };

  if (!open) {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Wand2 className="h-4 w-4" />
        Generate variants
      </Button>
    );
  }

  const newCount = preview?.filter((c) => !c.exists).length ?? 0;

  return (
    <div className="mt-4 w-full rounded-lg border border-brand-border bg-brand-subtle/50 p-4">
      <p className="text-sm font-semibold text-brand-ink">Generate variants</p>
      <p className="text-xs text-brand-muted">
        Tick the values to sell. Every combination is listed; combinations the product already has are marked and skipped.
      </p>
      <div className="mt-3 space-y-3">
        {axes.map((ax) => (
          <fieldset key={ax.key}>
            <legend className="text-xs font-semibold text-brand-muted">{ax.label}</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {(ax.options ?? []).map((opt) => {
                const on = (chosen[ax.key] ?? []).includes(opt);
                return (
                  <label
                    key={opt}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${on ? 'border-brand-primary bg-brand-primary/10 text-brand-ink' : 'border-brand-border bg-white text-brand-muted'}`}
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-brand-primary"
                      checked={on}
                      onChange={() => toggle(ax.key, opt)}
                    />
                    {opt}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
        <label className="block text-xs font-semibold text-brand-muted">
          SKU code prefix
          <input
            value={prefix}
            onChange={(e) => {
              setPrefix(e.target.value);
              setPreview(null);
            }}
            placeholder={defaultPrefix}
            className="mt-1 block h-9 w-48 rounded border border-brand-border bg-white px-2 font-mono text-xs uppercase"
          />
        </label>
      </div>

      {error && <p className="mt-3 text-xs text-red-600" role="alert">{error}</p>}

      {preview && (
        <div className="mt-4 max-h-72 overflow-auto rounded border border-brand-border bg-white">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-brand-subtle text-brand-muted">
              <tr>
                <th className="px-3 py-2">Add</th>
                {axes.map((ax) => (
                  <th key={ax.key} className="px-3 py-2">{ax.label}</th>
                ))}
                <th className="px-3 py-2">SKU code</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {preview.map((c, i) => (
                <tr key={i} className={c.exists ? 'text-brand-muted' : undefined}>
                  <td className="px-3 py-1.5">
                    {c.exists ? (
                      <span>Already added</span>
                    ) : (
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-primary"
                        aria-label={`Add ${c.sku}`}
                        checked={picked.has(i)}
                        onChange={() =>
                          setPicked((prev) => {
                            const next = new Set(prev);
                            if (next.has(i)) next.delete(i);
                            else next.add(i);
                            return next;
                          })
                        }
                      />
                    )}
                  </td>
                  {axes.map((ax) => (
                    <td key={ax.key} className="px-3 py-1.5">{c.attributes[ax.key]}</td>
                  ))}
                  <td className="px-3 py-1.5 font-mono">{c.sku}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={runPreview} disabled={busy}>
          {busy ? 'Building…' : 'Show combinations'}
        </Button>
        {preview && (
          <Button type="button" size="sm" onClick={add} disabled={!picked.size}>
            Add {picked.size} of {newCount} new
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={() => { setOpen(false); setPreview(null); }}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
