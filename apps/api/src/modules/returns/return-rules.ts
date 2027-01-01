/**
 * Pure rules for returns, refunds and credit notes (FR-RET-001). No database access here.
 *
 * Owner decisions 2027-01-01:
 * - return or replacement within the product's window (7 days by default) after delivery;
 * - each product says whether it can be returned (refund) and/or replaced;
 * - the refund is sent only after the warehouse checks the goods;
 * - COD refunds go to the customer's bank account, whose holder name must match their account name.
 */
import type { ReturnReason, ReturnResolution, ReturnStatus } from '../../database/entities/return-request.entity';
import type { RefundStatus } from '../../database/entities/refund.entity';

export const RETURN_REASONS: Record<ReturnReason, string> = {
  DAMAGED: 'Arrived damaged',
  DEFECTIVE: 'Defective or not working',
  WRONG_ITEM: 'Wrong item sent',
  NOT_AS_DESCRIBED: 'Not as described',
  SIZE_FIT: 'Size or fit',
  CHANGED_MIND: 'No longer needed',
  OTHER: 'Other',
};

/** The seller's fault: the delivery charge is refunded too when the whole parcel comes back. */
export const SELLER_FAULT_REASONS: ReadonlySet<ReturnReason> = new Set(['DAMAGED', 'DEFECTIVE', 'WRONG_ITEM', 'NOT_AS_DESCRIBED']);

export const isReturnReason = (v: unknown): v is ReturnReason => typeof v === 'string' && v in RETURN_REASONS;

// ---------------------------------------------------------------- window and eligibility

const IST_OFFSET_MS = 5.5 * 3600_000;

/** The window closes at the end of the Nth day after delivery, Indian time. */
export function returnWindowEnd(deliveredAt: Date, days: number): Date {
  const ist = new Date(deliveredAt.getTime() + IST_OFFSET_MS);
  const endIst = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + days, 23, 59, 59, 999);
  return new Date(endIst - IST_OFFSET_MS);
}

export interface LineEligibilityInput {
  deliveredAt: Date | null;
  windowDays: number;
  returnable: boolean;
  replaceable: boolean;
  quantity: number;
  /** Units already in return requests that are still open or were completed. */
  alreadyRequested: number;
  /** A free replacement line: it can be replaced again, but not refunded (nothing was paid for it). */
  isReplacementLine: boolean;
  now: Date;
}

export interface LineEligibility {
  refund: boolean;
  replace: boolean;
  maxQuantity: number;
  windowEndsAt: string | null;
  /** Why nothing is possible (shown to the customer). */
  blocked: string | null;
}

export function lineEligibility(i: LineEligibilityInput): LineEligibility {
  const maxQuantity = Math.max(0, i.quantity - i.alreadyRequested);
  const none = (blocked: string, windowEndsAt: string | null = null): LineEligibility => ({ refund: false, replace: false, maxQuantity, windowEndsAt, blocked });
  if (!i.deliveredAt) return none('Returns open once the package is delivered.');
  const end = returnWindowEnd(i.deliveredAt, i.windowDays);
  if (i.windowDays <= 0 || (!i.returnable && !i.replaceable)) return none('This item cannot be returned or replaced.', end.toISOString());
  if (i.now > end) return none(`The return window closed on ${end.toISOString().slice(0, 10)}.`, end.toISOString());
  if (maxQuantity <= 0) return none('A return has already been requested for all units of this item.', end.toISOString());
  const refund = i.returnable && !i.isReplacementLine;
  const replace = i.replaceable;
  if (!refund && !replace) return none('This replacement item can only be replaced again, and this product cannot be replaced.', end.toISOString());
  return { refund, replace, maxQuantity, windowEndsAt: end.toISOString(), blocked: null };
}

export function resolutionAllowed(e: LineEligibility, r: ReturnResolution) {
  return r === 'REFUND' ? e.refund : e.replace;
}

// ---------------------------------------------------------------- statuses

const RETURN_NEXT: Record<ReturnStatus, readonly ReturnStatus[]> = {
  REQUESTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  APPROVED: ['PICKUP_SCHEDULED', 'INSPECTED', 'CANCELLED', 'REJECTED'],
  PICKUP_SCHEDULED: ['PICKUP_SCHEDULED', 'INSPECTED'],
  INSPECTED: ['COMPLETED', 'REPLACEMENT_UNAVAILABLE'],
  REPLACEMENT_UNAVAILABLE: ['INSPECTED', 'COMPLETED'],
  REJECTED: [],
  COMPLETED: [],
  CANCELLED: [],
};

export function canMoveReturn(from: ReturnStatus, to: ReturnStatus) {
  return RETURN_NEXT[from].includes(to);
}

/** Refunds an admin may still send (again). */
export const SENDABLE_REFUND: ReadonlySet<RefundStatus> = new Set(['READY', 'FAILED']);
/** Refunds that still owe the customer money (count against what can be refunded). */
export const LIVE_REFUND: ReadonlySet<RefundStatus> = new Set(['AWAITING_BANK_DETAILS', 'READY', 'SENDING', 'PROCESSING', 'PROCESSED', 'FAILED']);

// ---------------------------------------------------------------- bank details (COD refunds)

const TITLES = new Set(['MR', 'MRS', 'MS', 'MISS', 'DR', 'SHRI', 'SRI', 'SMT', 'KUMARI', 'KU', 'MX']);

/** "Dr. Ravi  Kumar" → ["KUMAR", "RAVI"]: letters only, titles dropped, order ignored. */
export function nameTokens(name: string): string[] {
  return name
    .toUpperCase()
    .replace(/[^A-Z\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !TITLES.has(t))
    .sort();
}

/** Owner decision: the bank account holder's name must match the customer's account name. */
export function namesMatch(a: string, b: string): boolean {
  const x = nameTokens(a);
  const y = nameTokens(b);
  return x.length > 0 && x.length === y.length && x.every((t, i) => t === y[i]);
}

export function checkIfsc(raw: string): string | null {
  const v = raw.trim().toUpperCase();
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(v) ? v : null;
}

export function checkAccountNumber(raw: string): string | null {
  const v = raw.replace(/\s/g, '');
  return /^\d{9,18}$/.test(v) ? v : null;
}

// ---------------------------------------------------------------- amounts

/**
 * Share of `total` for units [done, done + qty) out of `of` units, so that the shares of every
 * unit add up to `total` exactly however the returns are split.
 */
export function unitShare(total: number, done: number, qty: number, of: number): number {
  if (of <= 0 || qty <= 0) return 0;
  const upTo = (k: number) => Math.round((total * Math.min(k, of)) / of);
  return upTo(done + qty) - upTo(done);
}

export interface CreditableLine {
  id: string;
  kind: 'GOODS' | 'SHIPPING';
  orderItemId: string | null;
  description: string;
  sku: string | null;
  hsnCode: string | null;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  rateBps: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  cessCents: number;
  totalCents: number;
}

export interface CreditLineOut {
  lineNo: number;
  kind: 'GOODS' | 'SHIPPING';
  invoiceLineId: string;
  orderItemId: string | null;
  description: string;
  sku: string | null;
  hsnCode: string | null;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  taxableCents: number;
  rateBps: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  cessCents: number;
  totalCents: number;
}

function creditPart(l: CreditableLine, done: number, qty: number, lineNo: number): CreditLineOut {
  const s = (v: number) => unitShare(v, done, qty, l.quantity);
  const cgst = s(l.cgstCents);
  const sgst = s(l.sgstCents);
  const utgst = s(l.utgstCents);
  const igst = s(l.igstCents);
  const cess = s(l.cessCents);
  const total = s(l.totalCents);
  return {
    lineNo,
    kind: l.kind,
    invoiceLineId: l.id,
    orderItemId: l.orderItemId,
    description: l.description,
    sku: l.sku,
    hsnCode: l.hsnCode,
    quantity: qty,
    unitPriceCents: l.unitPriceCents,
    discountCents: s(l.discountCents),
    // Taxable is what is left after the taxes, so the line always adds up exactly.
    taxableCents: total - cgst - sgst - utgst - igst - cess,
    rateBps: l.rateBps,
    cgstCents: cgst,
    sgstCents: sgst,
    utgstCents: utgst,
    igstCents: igst,
    cessCents: cess,
    totalCents: total,
  };
}

export interface CreditNoteBuild {
  lines: CreditLineOut[];
  taxableCents: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  cessCents: number;
  totalCents: number;
  shippingCredited: boolean;
}

/**
 * Credit for returned units against one invoice.
 * - returned: per order item, units accepted now and units credited before;
 * - the delivery line is credited in full when the reason is the seller's fault and, after this
 *   return, every goods unit on the invoice has been credited (and it was not credited before).
 */
export function buildCreditNote(input: {
  invoiceLines: CreditableLine[];
  returned: Array<{ orderItemId: string; qty: number; creditedBefore: number }>;
  sellerFault: boolean;
  shippingCreditedBefore: boolean;
}): CreditNoteBuild {
  const lines: CreditLineOut[] = [];
  const goods = input.invoiceLines.filter((l) => l.kind === 'GOODS');
  for (const r of input.returned) {
    const line = goods.find((l) => l.orderItemId === r.orderItemId);
    if (!line) throw new Error(`Order item ${r.orderItemId} is not on this invoice`);
    if (r.qty <= 0) continue;
    if (r.creditedBefore + r.qty > line.quantity) throw new Error(`More units of ${line.sku ?? line.description} than invoiced would be credited`);
    lines.push(creditPart(line, r.creditedBefore, r.qty, lines.length + 1));
  }
  let shippingCredited = false;
  const ship = input.invoiceLines.find((l) => l.kind === 'SHIPPING');
  if (ship && input.sellerFault && !input.shippingCreditedBefore && ship.totalCents > 0) {
    const allBack = goods.every((g) => {
      const r = input.returned.find((x) => x.orderItemId === g.orderItemId);
      return (r?.creditedBefore ?? 0) + (r?.qty ?? 0) >= g.quantity;
    });
    if (allBack) {
      lines.push(creditPart(ship, 0, ship.quantity, lines.length + 1));
      shippingCredited = true;
    }
  }
  const sum = (k: keyof CreditLineOut) => lines.reduce((a, l) => a + (l[k] as number), 0);
  return {
    lines,
    taxableCents: sum('taxableCents'),
    cgstCents: sum('cgstCents'),
    sgstCents: sum('sgstCents'),
    utgstCents: sum('utgstCents'),
    igstCents: sum('igstCents'),
    cessCents: sum('cessCents'),
    totalCents: sum('totalCents'),
    shippingCredited,
  };
}

/** Parcels dispatched before invoices existed: the refund is the paid share of the order line. */
export function refundWithoutInvoice(item: { quantity: number; lineTotalCents: number; discountCents: number }, done: number, qty: number) {
  return unitShare(item.lineTotalCents - (item.discountCents ?? 0), done, qty, item.quantity);
}

/** RET-20270101-ABC2345 style numbers (not statutory; only credit notes use a gap-free series). */
export function documentNumber(prefix: 'RET' | 'RFD', at: Date, random: (n: number) => number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = '';
  for (let i = 0; i < 7; i++) r += alphabet[random(alphabet.length)];
  return `${prefix}-${at.toISOString().slice(0, 10).replace(/-/g, '')}-${r}`;
}

export const rupees = (paise: number) => `Rs. ${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
