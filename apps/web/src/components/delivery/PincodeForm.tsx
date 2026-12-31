'use client';

import React, { useEffect, useState } from 'react';
import { PINCODE_REGEX, usePincode } from '@/context/PincodeContext';

/** Inline "enter PIN code" form shared by the header badge, product widget and cart. */
export function PincodeForm({
  onSaved,
  autoFocus = false,
  compact = false,
  idPrefix = 'pin',
}: {
  onSaved?: (pincode: string) => void;
  autoFocus?: boolean;
  compact?: boolean;
  idPrefix?: string;
}) {
  const { pincode, setPincode } = usePincode();
  const [value, setValue] = useState(pincode ?? '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(pincode ?? '');
  }, [pincode]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!PINCODE_REGEX.test(value.trim())) {
      setError('Enter a valid 6-digit PIN code');
      return;
    }
    setError(null);
    setPincode(value);
    onSaved?.(value.trim());
  };

  const inputId = `${idPrefix}-input`;
  const errorId = `${idPrefix}-error`;

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor={inputId} className={compact ? 'visually-hidden' : 'block text-xs font-semibold text-brand-muted'}>
        Delivery PIN code
      </label>
      <div className={`flex gap-2 ${compact ? '' : 'mt-1'}`}>
        <input
          id={inputId}
          inputMode="numeric"
          autoComplete="postal-code"
          maxLength={6}
          placeholder="e.g. 560001"
          autoFocus={autoFocus}
          value={value}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => {
            setValue(e.target.value.replace(/\D/g, '').slice(0, 6));
            setError(null);
          }}
          className="tabular-nums h-10 min-w-0 flex-1 rounded-lg border border-brand-border bg-white px-3 text-sm font-semibold tracking-widest text-brand-ink"
        />
        <button
          type="submit"
          className="h-10 shrink-0 rounded-lg bg-brand-primary px-4 text-sm font-semibold text-white hover:bg-brand-hover"
        >
          {pincode ? 'Change' : 'Check'}
        </button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </form>
  );
}
