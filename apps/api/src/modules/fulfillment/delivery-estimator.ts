import { addDays, dispatchReadyDate, indiaClock, WarehouseCalendar, weekdayOf } from './warehouse-calendar';

/**
 * FR-DEL-001 (brief §17): estimated delivery dates from the business calendar, not by adding
 * calendar days. Pure functions; every date is an Indian calendar date (YYYY-MM-DD).
 *
 *   dispatch       = first processing day (cut-off, working days, holidays) + preparation
 *   pickup         = first courier pickup day on or after dispatch that the warehouse is open
 *   delivery start = pickup + minimum transit, counted in courier delivery days
 *   delivery end   = pickup + maximum transit + buffer, counted in courier delivery days
 *
 * Preparation is the longer of the warehouse's and the products' preparation times, not their
 * sum, because both describe the same packing work (no double counting).
 * These are estimates, never delivery commitments.
 */

export type EstimateSource = 'INTERNAL_RULES' | 'PROVIDER' | 'FALLBACK';

export interface EstimateInput {
  /** When the order is (or would be) placed. */
  at: Date;
  /** Warehouse working days, cut-off and holidays. Its prepDays is the warehouse's own. */
  calendar: WarehouseCalendar;
  /** Longest preparation time among the products in the parcel, in working days. */
  productPrepDays: number;
  /** ISO weekdays on which the courier collects from the warehouse. */
  pickupDays: number[];
  /** ISO weekdays on which the courier delivers. */
  courierDays: number[];
  transitDaysMin: number;
  transitDaysMax: number;
  /** Extra courier days added to the end of the window. */
  bufferDays: number;
}

export interface DeliveryWindow {
  /** Day the parcel is ready for the courier. */
  dispatchDate: string;
  /** Day the courier collects it. */
  pickupDate: string;
  deliveryStartDate: string;
  deliveryEndDate: string;
  /** Preparation used, in working days (the longer of warehouse and products). */
  prepDays: number;
  /** Calendar days from today (Indian date) to the start and end of the window. */
  minDays: number;
  maxDays: number;
}

/** Stop looking for a pickup or delivery day after this many calendar days. */
const SEARCH_DAYS = 60;

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The day `n` courier days after `from` (n = 0 is `from` itself, if a courier day). */
export function addCourierDays(from: string, n: number, courierDays: number[]): string | null {
  if (!courierDays.length) return null;
  let d = from;
  let counted = 0;
  if (n <= 0) {
    for (let i = 0; i <= SEARCH_DAYS; i++, d = addDays(d, 1)) if (courierDays.includes(weekdayOf(d))) return d;
    return null;
  }
  for (let i = 0; i < SEARCH_DAYS * 2; i++) {
    d = addDays(d, 1);
    if (courierDays.includes(weekdayOf(d)) && ++counted === n) return d;
  }
  return null;
}

/** The delivery window, or null when no working, pickup or delivery day is found in time. */
export function estimateDeliveryWindow(input: EstimateInput): DeliveryWindow | null {
  const prepDays = Math.max(0, Math.trunc(Math.max(input.calendar.prepDays ?? 0, input.productPrepDays ?? 0)));
  const dispatchDate = dispatchReadyDate({ ...input.calendar, prepDays }, input.at);
  if (!dispatchDate) return null;

  const holidays = new Set(input.calendar.holidays);
  let pickupDate: string | null = null;
  for (let i = 0, d = dispatchDate; i <= SEARCH_DAYS; i++, d = addDays(d, 1)) {
    const wd = weekdayOf(d);
    if (input.pickupDays.includes(wd) && input.calendar.workingDays.includes(wd) && !holidays.has(d)) {
      pickupDate = d;
      break;
    }
  }
  if (!pickupDate) return null;

  const min = Math.max(0, Math.trunc(input.transitDaysMin));
  const max = Math.max(min, Math.trunc(input.transitDaysMax));
  const deliveryStartDate = addCourierDays(pickupDate, Math.max(1, min), input.courierDays);
  const deliveryEndDate = addCourierDays(pickupDate, Math.max(1, max) + Math.max(0, Math.trunc(input.bufferDays)), input.courierDays);
  if (!deliveryStartDate || !deliveryEndDate) return null;

  const today = indiaClock(input.at).date;
  return {
    dispatchDate,
    pickupDate,
    deliveryStartDate,
    deliveryEndDate,
    prepDays,
    minDays: daysBetween(today, deliveryStartDate),
    maxDays: daysBetween(today, deliveryEndDate),
  };
}

/** "3-5 days" or "4 days", counted from today. */
export const windowLabel = (w: Pick<DeliveryWindow, 'minDays' | 'maxDays'>) =>
  w.minDays === w.maxDays ? `${w.minDays} day${w.minDays === 1 ? '' : 's'}` : `${w.minDays}-${w.maxDays} days`;
