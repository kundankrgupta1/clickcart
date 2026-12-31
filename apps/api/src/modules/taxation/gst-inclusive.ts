/**
 * GST-inclusive pricing (owner decision B2, 2026-12-30): every listed price already includes GST.
 * The customer pays exactly the listed price, minus any discount; GST is worked out backwards
 * from what is actually paid.
 *
 * All amounts are integer paise. Rates are basis points (1800 = 18%).
 *
 *   net      = gross - discount               (what the customer pays for the line)
 *   taxable  = round(net × 10000 / (10000 + rate))
 *   gst      = net - taxable                  (so taxable + gst = net exactly, no rounding drift)
 *
 * Shipping is charged as quoted and is NOT part of this breakdown: its tax treatment needs the
 * verified rules of Phase 3 (master §18: do not assume a flat rate for shipping).
 */

/**
 * Rate used until per-HSN rates are loaded (Phase 3, decision B4). It is the rate the platform
 * used before; it is NOT verified per product and must be replaced by the tax engine.
 */
export const PROVISIONAL_GST_RATE_BPS = 1800;

export interface InclusiveLineInput {
  grossPaise: number;
  rateBps: number;
}

export interface InclusiveLine extends InclusiveLineInput {
  discountPaise: number;
  netPaise: number;
  taxablePaise: number;
  taxPaise: number;
}

export interface InclusiveBreakdown {
  lines: InclusiveLine[];
  grossPaise: number;
  discountPaise: number;
  netPaise: number;
  taxablePaise: number;
  taxPaise: number;
}

const assertPaise = (n: number, what: string) => {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${what} must be a non-negative integer amount in paise`);
};

/**
 * Splits an order-level discount across lines in proportion to their gross amounts (largest
 * remainder, ties to the earlier line), so the parts always add up to the discount exactly.
 */
export function allocateDiscount(grossPaise: number[], discountPaise: number): number[] {
  grossPaise.forEach((g) => assertPaise(g, 'Line amount'));
  assertPaise(discountPaise, 'Discount');
  const total = grossPaise.reduce((a, b) => a + b, 0);
  if (discountPaise > total) throw new RangeError('Discount cannot exceed the order amount');
  if (discountPaise === 0 || total === 0) return grossPaise.map(() => 0);

  const exact = grossPaise.map((g) => (g * discountPaise) / total);
  const parts = exact.map(Math.floor);
  let left = discountPaise - parts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - Math.floor(x) }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (const { i } of order) {
    if (left === 0) break;
    parts[i] += 1;
    left -= 1;
  }
  return parts;
}

/** GST included in one amount the customer pays. */
export function inclusiveTax(netPaise: number, rateBps: number): { taxablePaise: number; taxPaise: number } {
  assertPaise(netPaise, 'Amount');
  if (!Number.isInteger(rateBps) || rateBps < 0) throw new RangeError('GST rate must be a non-negative integer in basis points');
  const taxablePaise = Math.round((netPaise * 10000) / (10000 + rateBps));
  return { taxablePaise, taxPaise: netPaise - taxablePaise };
}

/**
 * Discount first, then GST backwards, line by line.
 * `lineDiscounts` (item-level) and `orderDiscountPaise` (order-level, spread across lines) are both
 * optional; a line's total discount can never exceed its amount.
 */
export function inclusiveBreakdown(
  lines: InclusiveLineInput[],
  opts: { orderDiscountPaise?: number; lineDiscountsPaise?: number[] } = {},
): InclusiveBreakdown {
  const itemDisc = lines.map((l, i) => opts.lineDiscountsPaise?.[i] ?? 0);
  itemDisc.forEach((d, i) => {
    assertPaise(d, 'Item discount');
    if (d > lines[i].grossPaise) throw new RangeError('An item discount cannot exceed the item amount');
  });
  const afterItem = lines.map((l, i) => l.grossPaise - itemDisc[i]);
  const orderDisc = allocateDiscount(afterItem, opts.orderDiscountPaise ?? 0);

  const out = lines.map((l, i) => {
    const discountPaise = itemDisc[i] + orderDisc[i];
    const netPaise = l.grossPaise - discountPaise;
    return { ...l, discountPaise, netPaise, ...inclusiveTax(netPaise, l.rateBps) };
  });
  const sum = (k: keyof InclusiveLine) => out.reduce((a, l) => a + (l[k] as number), 0);
  return {
    lines: out,
    grossPaise: sum('grossPaise'),
    discountPaise: sum('discountPaise'),
    netPaise: sum('netPaise'),
    taxablePaise: sum('taxablePaise'),
    taxPaise: sum('taxPaise'),
  };
}
