'use client';

import React, { useEffect, useState } from 'react';
import { useAdminAuth } from '@/context/AuthContext';
import { BusinessSettingsView, fetchBusinessSettings, updateBusinessSettings } from '@/lib/api-client';
import { Button } from '@/components/ui/button';

/**
 * FR-BIZ-001: one checkbox per business vertical. Used in onboarding (Overview page) and in
 * Business Settings. Switching a vertical off hides it from the storefront and from new
 * products; its categories, products, SKUs, stock and orders are kept and come back when it
 * is switched on again.
 */
export function BusinessVerticalsForm({
  onboarding = false,
  onSaved,
}: {
  onboarding?: boolean;
  onSaved?: (view: BusinessSettingsView) => void;
}) {
  const { token } = useAdminAuth();
  const [view, setView] = useState<BusinessSettingsView | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  useEffect(() => {
    if (!token) return;
    fetchBusinessSettings(token)
      .then((v) => {
        setView(v);
        setChosen(new Set(v.verticals.filter((x) => x.enabled).map((x) => x.key)));
      })
      .catch((err) => setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Could not load business settings' }));
  }, [token]);

  if (!view) {
    return feedback ? <p className="text-sm text-red-700" role="alert">{feedback.msg}</p> : <p className="text-sm text-brand-muted">Loading…</p>;
  }

  const savedOn = new Set(view.verticals.filter((v) => v.enabled).map((v) => v.key));
  const turningOff = view.verticals.filter((v) => savedOn.has(v.key) && !chosen.has(v.key));
  const changed = onboarding || turningOff.length > 0 || [...chosen].some((k) => !savedOn.has(k));

  const toggle = (key: string) => {
    setFeedback(null);
    setChosen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const save = async () => {
    if (!chosen.size) {
      setFeedback({ type: 'err', msg: 'Keep at least one business vertical switched on.' });
      return;
    }
    if (
      turningOff.length &&
      !window.confirm(
        `Switch off ${turningOff.map((v) => v.name).join(', ')}?\n\nShoppers will no longer see these products. Nothing is deleted: products, stock and orders are kept and return when you switch the vertical on again.`,
      )
    ) {
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const next = await updateBusinessSettings(
        { enabledVerticals: [...chosen], completeOnboarding: onboarding || undefined },
        token,
      );
      setView(next);
      setChosen(new Set(next.verticals.filter((x) => x.enabled).map((x) => x.key)));
      setFeedback({ type: 'ok', msg: 'Saved. The storefront shows only the verticals that are switched on.' });
      onSaved?.(next);
    } catch (err) {
      setFeedback({ type: 'err', msg: err instanceof Error ? err.message : 'Could not save' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <fieldset>
        <legend className="visually-hidden">Business verticals</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {view.verticals.map((v) => {
            const on = chosen.has(v.key);
            return (
              <label
                key={v.key}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${on ? 'border-brand-primary bg-brand-primary/5' : 'border-brand-border bg-white'}`}
              >
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => toggle(v.key)}
                  className="mt-0.5 h-4 w-4 accent-brand-primary"
                />
                <span>
                  <span className="block text-sm font-semibold text-brand-ink">{v.name}</span>
                  <span className="block text-xs text-brand-muted">
                    {v.category
                      ? `${v.category.name} · ${v.activeProducts} live product${v.activeProducts === 1 ? '' : 's'}`
                      : 'No category linked yet'}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {turningOff.length > 0 && (
        <p className="mt-3 text-xs text-amber-800">
          Switching off hides {turningOff.map((v) => v.name).join(', ')} from the storefront. Nothing is deleted.
        </p>
      )}
      {feedback && (
        <p
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`mt-3 rounded-lg p-3 text-sm ${feedback.type === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}
        >
          {feedback.msg}
        </p>
      )}
      <div className="mt-4">
        <Button type="button" size="sm" onClick={save} disabled={saving || !changed}>
          {saving ? 'Saving…' : onboarding ? 'Confirm and continue' : 'Save business verticals'}
        </Button>
      </div>
    </div>
  );
}
