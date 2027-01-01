'use client';

import React from 'react';
import { Check } from 'lucide-react';

export interface VerticalOption {
  key: string;
  name: string;
  /** Second line under the name, e.g. the linked category and live product count. */
  detail?: string;
}

/**
 * One checkbox card per business category (vertical). Shared by Business Settings and the
 * first-run business registration, so both pick categories the same way.
 */
export function VerticalCheckboxGrid({
  options,
  chosen,
  onToggle,
  legend = 'Business categories',
  disabled = false,
}: {
  options: VerticalOption[];
  chosen: ReadonlySet<string>;
  onToggle: (key: string) => void;
  legend?: string;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <legend className="visually-hidden">{legend}</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {options.map((v) => {
          const on = chosen.has(v.key);
          return (
            <label
              key={v.key}
              className={`relative flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-brand-primary/40 ${
                on ? 'border-brand-primary bg-brand-primary/5' : 'border-brand-border bg-white hover:border-slate-300'
              }`}
            >
              <input
                type="checkbox"
                checked={on}
                onChange={() => onToggle(v.key)}
                className="mt-0.5 h-4 w-4 accent-brand-primary"
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-brand-ink">{v.name}</span>
                {v.detail && <span className="block text-xs text-brand-muted">{v.detail}</span>}
              </span>
              {on && <Check className="absolute right-3 top-3 h-4 w-4 text-brand-primary" aria-hidden="true" />}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
