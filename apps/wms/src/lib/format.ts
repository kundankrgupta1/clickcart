import type { ShipmentStatus, StaffRole } from './types';

// Fixed locale + time zone so server and browser render identical text (no hydration mismatch).
const DATE = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const DATE_TIME = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
});
const NUMBER = new Intl.NumberFormat('en-IN');

export const fmtDate = (v: string | null | undefined) => (v ? DATE.format(new Date(v)) : '—');
export const fmtDateTime = (v: string | null | undefined) => (v ? DATE_TIME.format(new Date(v)) : '—');
export const fmtNum = (n: number) => NUMBER.format(n);

/** Today's date (YYYY-MM-DD) in India, for the dispatch manifest filter. */
export const todayIST = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    new Date(),
  );

/** "3h", "2d" — age of a parcel waiting in the queue. */
export function ageLabel(since: string, now = Date.now()) {
  const mins = Math.max(0, Math.round((now - new Date(since).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

export const STATUS_LABEL: Record<ShipmentStatus, string> = {
  PENDING: 'To pick',
  PICKING: 'Picking',
  PICKED: 'To pack',
  PACKED: 'To dispatch',
  PICKED_UP: 'Dispatched',
  IN_TRANSIT: 'In transit',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  RTO: 'Returned (RTO)',
  CANCELLED: 'Cancelled',
};

export const STATUS_VARIANT: Record<ShipmentStatus, 'neutral' | 'trust' | 'warning' | 'danger' | 'accent'> = {
  PENDING: 'warning',
  PICKING: 'accent',
  PICKED: 'accent',
  PACKED: 'accent',
  PICKED_UP: 'trust',
  IN_TRANSIT: 'trust',
  OUT_FOR_DELIVERY: 'trust',
  DELIVERED: 'trust',
  RTO: 'danger',
  CANCELLED: 'neutral',
};

export const ROLE_LABEL: Record<StaffRole, string> = {
  MANAGER: 'Manager',
  INVENTORY: 'Inventory',
  PICKER: 'Picker',
  PACKER: 'Packer',
  DISPATCHER: 'Dispatcher',
};

export const ROLE_DUTY: Record<StaffRole, string> = {
  MANAGER: 'Everything in this warehouse, including staff',
  INVENTORY: 'Receiving, put-away, adjustments, cycle counts',
  PICKER: 'Pick list and picking parcels',
  PACKER: 'Packing parcels and printing slips',
  DISPATCHER: 'Courier handover with AWB',
};

/** Same rule the API enforces: manager may do everything, others only their own step. */
export function can(role: StaffRole | undefined, ...allowed: StaffRole[]) {
  return !!role && (role === 'MANAGER' || allowed.includes(role));
}

export const attrText = (a: Record<string, string> | null | undefined) =>
  a && Object.keys(a).length ? Object.entries(a).map(([k, v]) => `${k}: ${v}`).join(' · ') : '';
