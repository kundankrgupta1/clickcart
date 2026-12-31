'use client';

import React, { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import { usePincode } from '@/context/PincodeContext';
import { PincodeForm } from './PincodeForm';

/** Header "Deliver to 560001" badge with a popover to set / change the PIN code. */
export function PincodeBadge() {
  const { pincode, ready } = usePincode();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-left hover:bg-brand-subtle"
      >
        <MapPin className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
        <span className="leading-tight">
          <span className="block text-[10px] font-medium text-brand-muted">Deliver to</span>
          <span className="tabular-nums block text-xs font-bold text-brand-ink">
            {ready ? pincode ?? 'Enter PIN' : ' '}
          </span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Set delivery PIN code"
          className="absolute left-0 top-full z-50 mt-2 w-72 rounded-xl border border-brand-border bg-white p-4 shadow-lg"
        >
          <p className="text-sm font-bold text-brand-ink">Choose your delivery location</p>
          <p className="mt-0.5 text-xs text-brand-muted">
            Delivery dates, COD and stock are shown for this PIN code.
          </p>
          <div className="mt-3">
            <PincodeForm autoFocus compact idPrefix="header-pin" onSaved={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}
