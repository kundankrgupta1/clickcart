/**
 * FR-TAX-001 (master §18): the GST engine, as pure functions. All amounts are integer paise and all
 * rates integer basis points (1800 = 18%), so no floating-point value is ever stored.
 *
 * It never invents a rate. A line gets a rate only from a VERIFIED tax rule for its HSN code; when
 * there is none, the caller's provisional rate is used and the line is marked PROVISIONAL with the
 * reason, so the gap is visible in the order and in the admin coverage report.
 */
import { stateCodeFor, usesUtgst } from './gst-states';

export type Classification = 'TAXABLE' | 'NIL_RATED' | 'EXEMPT' | 'NON_GST';
export type ThresholdBasis = 'UNIT_SELLING_PRICE' | 'UNIT_TAXABLE_VALUE';

export interface RuleLike {
  id: string;
  hsnCode: string;
  classification: Classification;
  rateBps: number;
  cessBps: number;
  minValueExclusiveCents: number | null;
  maxValueInclusiveCents: number | null;
  thresholdBasis: ThresholdBasis;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo: string | null;
  priority: number;
  status: 'DRAFT' | 'VERIFIED' | 'RETIRED';
}

export type ProvisionalReason =
  | 'NO_HSN'
  | 'HSN_INACTIVE'
  | 'NO_VERIFIED_RULE'
  | 'AMBIGUOUS_RULES'
  /** The product has no GST slab chosen yet. */
  | 'NO_GST_SLAB';

export type SupplyGap = 'NO_GST_REGISTRATION' | 'REGISTRATION_NOT_USABLE' | 'UNKNOWN_PLACE_OF_SUPPLY';

export interface TaxComponents {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  utgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  /** GST plus cess. */
  taxPaise: number;
  /** What the customer pays for the line (taxable + tax). */
  totalPaise: number;
}

// ---------------------------------------------------------------- GSTIN

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Format and check digit of a GSTIN. Says nothing about whether it is registered or active. */
export function checkGstin(raw: string): { ok: true; gstin: string; stateCode: string; pan: string } | { ok: false; problem: string } {
  const g = raw.trim().toUpperCase();
  if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g)) {
    return { ok: false, problem: 'A GSTIN has 15 characters: state code, PAN, entity number, Z and a check character.' };
  }
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = GSTIN_CHARS.indexOf(g[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  const check = GSTIN_CHARS[(36 - (sum % 36)) % 36];
  if (check !== g[14]) return { ok: false, problem: 'The GSTIN check character does not match. Check it for typing mistakes.' };
  const stateCode = g.slice(0, 2);
  if (!stateCodeFor(stateCode)) return { ok: false, problem: `${stateCode} is not a GST state code.` };
  return { ok: true, gstin: g, stateCode, pan: g.slice(2, 12) };
}

// ---------------------------------------------------------------- amounts

const assertPaise = (n: number, what: string) => {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${what} must be a non-negative integer amount in paise`);
};
const assertBps = (n: number, what: string) => {
  if (!Number.isInteger(n) || n < 0) throw new RangeError(`${what} must be a non-negative integer in basis points`);
};

/**
 * Tax on one line.
 *
 * Inclusive (`amountPaise` is what the customer pays):
 *   taxable = round(amount × 10000 / (10000 + rate + cess)),  tax = amount − taxable,
 *   cess = round(taxable × cess / 10000),  GST = tax − cess.
 * Exclusive (`amountPaise` is the taxable value):
 *   GST = round(taxable × rate / 10000),  cess = round(taxable × cess / 10000),  total = taxable + GST + cess.
 *
 * Intra-state GST is split in two halves; an odd paisa goes to CGST. Inter-state is all IGST.
 * `split` null means the supply type is unknown: the total is right, the components are left at 0
 * and the caller stores them as unknown.
 */
export function lineTax(
  amountPaise: number,
  rule: { classification: Classification; rateBps: number; cessBps: number },
  opts: { inclusive: boolean; split: { intraState: boolean; utgst: boolean } | null },
): TaxComponents {
  assertPaise(amountPaise, 'Amount');
  assertBps(rule.rateBps, 'GST rate');
  assertBps(rule.cessBps, 'Cess rate');
  const zero = { cgstPaise: 0, sgstPaise: 0, utgstPaise: 0, igstPaise: 0, cessPaise: 0, taxPaise: 0 };
  if (rule.classification !== 'TAXABLE') return { ...zero, taxablePaise: amountPaise, totalPaise: amountPaise };

  let taxable: number, gst: number, cess: number;
  if (opts.inclusive) {
    taxable = Math.round((amountPaise * 10000) / (10000 + rule.rateBps + rule.cessBps));
    const tax = amountPaise - taxable;
    cess = rule.cessBps ? Math.min(tax, Math.round((taxable * rule.cessBps) / 10000)) : 0;
    gst = tax - cess;
  } else {
    taxable = amountPaise;
    gst = Math.round((taxable * rule.rateBps) / 10000);
    cess = Math.round((taxable * rule.cessBps) / 10000);
  }

  const out: TaxComponents = { ...zero, taxablePaise: taxable, cessPaise: cess, taxPaise: gst + cess, totalPaise: taxable + gst + cess };
  if (opts.split) {
    if (opts.split.intraState) {
      const central = Math.ceil(gst / 2);
      out.cgstPaise = central;
      if (opts.split.utgst) out.utgstPaise = gst - central;
      else out.sgstPaise = gst - central;
    } else {
      out.igstPaise = gst;
    }
  }
  return out;
}

// ---------------------------------------------------------------- rules

/** Today's date in India, YYYY-MM-DD: tax rules are effective by Indian calendar date. */
export function indiaDate(at: Date): string {
  return new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

const inBand = (value: number, qty: number, r: RuleLike) =>
  (r.minValueExclusiveCents == null || value > r.minValueExclusiveCents * qty) &&
  (r.maxValueInclusiveCents == null || value <= r.maxValueInclusiveCents * qty);

/**
 * The rule for one line: verified, effective on `date`, and whose price band contains the line's
 * per-unit value (compared on the whole line as value ≤ max × qty, so no division). Lowest priority
 * number wins; two winners on the same priority is ambiguous and gives no rule.
 */
export function selectRule(
  rules: RuleLike[],
  line: { hsnCode: string; amountPaise: number; quantity: number; inclusive: boolean },
  date: string,
): { rule: RuleLike } | { rule: null; reason: 'NO_VERIFIED_RULE' | 'AMBIGUOUS_RULES' } {
  const matching = rules.filter((r) => {
    if (r.status !== 'VERIFIED' || r.hsnCode !== line.hsnCode) return false;
    if (r.effectiveFrom > date || (r.effectiveTo != null && r.effectiveTo < date)) return false;
    const t = lineTax(line.amountPaise, r, { inclusive: line.inclusive, split: null });
    const value = r.thresholdBasis === 'UNIT_TAXABLE_VALUE' ? t.taxablePaise : t.totalPaise;
    return inBand(value, line.quantity, r);
  });
  if (!matching.length) return { rule: null, reason: 'NO_VERIFIED_RULE' };
  const best = Math.min(...matching.map((r) => r.priority));
  const top = matching.filter((r) => r.priority === best);
  return top.length === 1 ? { rule: top[0] } : { rule: null, reason: 'AMBIGUOUS_RULES' };
}

const bandsOverlap = (a: RuleLike, b: RuleLike) => {
  const lo = Math.max(a.minValueExclusiveCents ?? -1, b.minValueExclusiveCents ?? -1);
  const hi = Math.min(a.maxValueInclusiveCents ?? Number.MAX_SAFE_INTEGER, b.maxValueInclusiveCents ?? Number.MAX_SAFE_INTEGER);
  return lo < hi;
};
const datesOverlap = (a: RuleLike, b: RuleLike) =>
  a.effectiveFrom <= (b.effectiveTo ?? '9999-12-31') && b.effectiveFrom <= (a.effectiveTo ?? '9999-12-31');

/**
 * Verified rules for the same HSN and priority that could both apply to one sale. Different
 * threshold bases are treated as overlapping whenever their dates overlap: they cannot be
 * compared, so they would be ambiguous.
 */
export function conflictingRules(candidate: RuleLike, others: RuleLike[]): RuleLike[] {
  return others.filter(
    (o) =>
      o.id !== candidate.id &&
      o.status === 'VERIFIED' &&
      o.hsnCode === candidate.hsnCode &&
      o.priority === candidate.priority &&
      datesOverlap(o, candidate) &&
      (o.thresholdBasis !== candidate.thresholdBasis || bandsOverlap(o, candidate)),
  );
}

/** Problems with a rule's own fields (before it is saved or verified). */
export function ruleProblems(r: Omit<RuleLike, 'id' | 'status'>): string[] {
  const p: string[] = [];
  if (!/^(\d{4}|\d{6}|\d{8})$/.test(r.hsnCode)) p.push('The HSN code must have 4, 6 or 8 digits.');
  if (!Number.isInteger(r.rateBps) || r.rateBps < 0 || r.rateBps > 10000) p.push('The GST rate must be between 0% and 100%.');
  if (!Number.isInteger(r.cessBps) || r.cessBps < 0 || r.cessBps > 100000) p.push('The cess rate must be between 0% and 1000%.');
  if (r.classification !== 'TAXABLE' && (r.rateBps !== 0 || r.cessBps !== 0)) p.push('Nil-rated, exempt and non-GST rules have no GST rate or cess.');
  if (r.classification === 'TAXABLE' && r.rateBps === 0 && r.cessBps === 0) p.push('A taxable rule needs a rate. Use nil-rated for 0%.');
  for (const [v, name] of [[r.minValueExclusiveCents, 'lower'], [r.maxValueInclusiveCents, 'upper']] as const) {
    if (v != null && (!Number.isInteger(v) || v < 0)) p.push(`The ${name} price limit must be a positive amount.`);
  }
  if (r.minValueExclusiveCents != null && r.maxValueInclusiveCents != null && r.maxValueInclusiveCents <= r.minValueExclusiveCents) {
    p.push('The upper price limit must be above the lower one.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.effectiveFrom)) p.push('Choose the date the rule starts.');
  if (r.effectiveTo != null && r.effectiveTo < r.effectiveFrom) p.push('The end date cannot be before the start date.');
  if (!Number.isInteger(r.priority) || r.priority < 0) p.push('Priority must be a whole number, 0 or more.');
  return p;
}

// ---------------------------------------------------------------- one line, end to end

export interface SupplyContext {
  /** State code of the GST registration the goods are supplied under; null when none is usable. */
  supplierStateCode: string | null;
  supplierGap: 'NO_GST_REGISTRATION' | 'REGISTRATION_NOT_USABLE' | null;
  /** Where the supply ends: for goods delivered to a customer, the delivery state (IGST Act s.10(1)(a)). */
  placeOfSupplyCode: string | null;
}

/**
 * Place of supply for domestic goods delivered to the buyer: the state where delivery ends. The
 * resolver is explicit so other supply types (bill-to-ship-to, services, exports) can be added
 * with their own rules rather than guessed.
 */
export function placeOfSupplyForDelivery(deliveryState: string | null | undefined): string | null {
  return stateCodeFor(deliveryState);
}

export interface LineTaxResult extends TaxComponents {
  /** PRODUCT_SLAB: the admin's slab on the product (current). VERIFIED_RULE: HSN rules (before 2026-12-31). */
  basis: 'PRODUCT_SLAB' | 'VERIFIED_RULE' | 'PROVISIONAL';
  /** Why the basis is provisional or the components are unknown; null when nothing is missing. */
  reason: ProvisionalReason | SupplyGap | null;
  ruleId: string | null;
  classification: Classification;
  rateBps: number;
  cessBps: number;
  /** False when the supply type could not be told: only the total tax is known. */
  componentsKnown: boolean;
}

/** GST slabs an admin can choose, in basis points. */
export const GST_SLABS_BPS = [0, 500, 1200, 1800, 2800] as const;

/**
 * GST for one line from the product's own slab (owner decision 2026-12-31). The price includes
 * GST, so taxable = paid × 10000 / (10000 + rate), after discounts. A 0% slab records the line as
 * NIL_RATED (nil-rated or exempt: the returns distinguish them). With no slab chosen the line is
 * taxed at the provisional rate and flagged NO_GST_SLAB. Components (CGST + SGST / UTGST, or IGST)
 * need the supplying registration's state and the place of supply.
 */
export function slabLineTax(
  line: { gstRateBps: number | null; amountPaise: number },
  supply: SupplyContext,
  opts: { inclusive: boolean; provisionalRateBps: number },
): LineTaxResult {
  const known = line.gstRateBps != null && (GST_SLABS_BPS as readonly number[]).includes(line.gstRateBps);
  const rateBps = known ? line.gstRateBps! : opts.provisionalRateBps;
  const classification: Classification = rateBps === 0 ? 'NIL_RATED' : 'TAXABLE';
  let reason: LineTaxResult['reason'] = known ? null : 'NO_GST_SLAB';
  let split: { intraState: boolean; utgst: boolean } | null = null;
  if (supply.supplierStateCode && supply.placeOfSupplyCode) {
    const intraState = supply.supplierStateCode === supply.placeOfSupplyCode;
    split = { intraState, utgst: intraState && usesUtgst(supply.placeOfSupplyCode) };
  } else if (!reason) {
    reason = supply.supplierGap ?? 'UNKNOWN_PLACE_OF_SUPPLY';
  }
  return {
    ...lineTax(line.amountPaise, { classification, rateBps, cessBps: 0 }, { inclusive: opts.inclusive, split }),
    basis: known ? 'PRODUCT_SLAB' : 'PROVISIONAL',
    reason,
    ruleId: null,
    classification,
    rateBps,
    cessBps: 0,
    componentsKnown: split !== null,
  };
}

/** HSN-rule based line tax (used before 2026-12-31; kept for the rule tests and history). */
export function taxLine(
  line: { hsnCode: string | null; hsnActive: boolean; amountPaise: number; quantity: number },
  rules: RuleLike[],
  supply: SupplyContext,
  opts: { inclusive: boolean; date: string; provisionalRateBps: number },
): LineTaxResult {
  let rule: RuleLike | null = null;
  let reason: LineTaxResult['reason'] = null;
  if (!line.hsnCode) reason = 'NO_HSN';
  else if (!line.hsnActive) reason = 'HSN_INACTIVE';
  else {
    const pick = selectRule(rules, { hsnCode: line.hsnCode, amountPaise: line.amountPaise, quantity: line.quantity, inclusive: opts.inclusive }, opts.date);
    if (pick.rule) rule = pick.rule;
    else reason = pick.reason;
  }

  const applied = rule ?? { classification: 'TAXABLE' as Classification, rateBps: opts.provisionalRateBps, cessBps: 0 };
  let split: { intraState: boolean; utgst: boolean } | null = null;
  if (supply.supplierStateCode && supply.placeOfSupplyCode) {
    const intraState = supply.supplierStateCode === supply.placeOfSupplyCode;
    split = { intraState, utgst: intraState && usesUtgst(supply.placeOfSupplyCode) };
  } else if (!reason) {
    reason = supply.supplierGap ?? 'UNKNOWN_PLACE_OF_SUPPLY';
  }

  return {
    ...lineTax(line.amountPaise, applied, { inclusive: opts.inclusive, split }),
    basis: rule ? 'VERIFIED_RULE' : 'PROVISIONAL',
    reason,
    ruleId: rule?.id ?? null,
    classification: applied.classification,
    rateBps: applied.rateBps,
    cessBps: applied.cessBps,
    componentsKnown: split !== null,
  };
}
