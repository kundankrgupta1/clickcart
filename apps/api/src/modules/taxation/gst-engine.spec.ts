import { checkGstin, conflictingRules, indiaDate, lineTax, placeOfSupplyForDelivery, ruleProblems, RuleLike, selectRule, slabLineTax, taxLine } from './gst-engine';
import { stateCodeFor, usesUtgst } from './gst-states';

/** Independent check-character calculation, so the test does not reuse the code it tests. */
function withCheck(first14: string) {
  const cs = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let total = 0;
  [...first14].forEach((ch, i) => {
    const v = cs.indexOf(ch) * (i % 2 ? 2 : 1);
    total += Math.floor(v / 36) + (v % 36);
  });
  return first14 + cs[(36 - (total % 36)) % 36];
}

const rule = (over: Partial<RuleLike> = {}): RuleLike => ({
  id: 'r1',
  hsnCode: '6109',
  classification: 'TAXABLE',
  rateBps: 500,
  cessBps: 0,
  minValueExclusiveCents: null,
  maxValueInclusiveCents: null,
  thresholdBasis: 'UNIT_SELLING_PRICE',
  effectiveFrom: '2026-01-01',
  effectiveTo: null,
  priority: 100,
  status: 'VERIFIED',
  ...over,
});

describe('GSTIN and states', () => {
  it('accepts a well-formed GSTIN and reads its state and PAN', () => {
    const g = withCheck('27AAPFU0939F1Z');
    expect(checkGstin(g.toLowerCase())).toEqual({ ok: true, gstin: g, stateCode: '27', pan: 'AAPFU0939F' });
  });

  it('rejects a wrong check character, a bad shape and an unknown state', () => {
    const g = withCheck('27AAPFU0939F1Z');
    const wrong = g.slice(0, 14) + (g[14] === 'A' ? 'B' : 'A');
    expect(checkGstin(wrong).ok).toBe(false);
    expect(checkGstin('27AAPFU0939F').ok).toBe(false);
    expect(checkGstin(withCheck('99AAPFU0939F1Z')).ok).toBe(false);
  });

  it('reads state names as people type them', () => {
    expect(stateCodeFor('Maharashtra')).toBe('27');
    expect(stateCodeFor('  tamil nadu ')).toBe('33');
    expect(stateCodeFor('Orissa')).toBe('21');
    expect(stateCodeFor('New Delhi')).toBe('07');
    expect(stateCodeFor('Jammu & Kashmir')).toBe('01');
    expect(stateCodeFor('7')).toBe('07');
    expect(stateCodeFor('Atlantis')).toBeNull();
    expect(placeOfSupplyForDelivery('Karnataka')).toBe('29');
  });

  it('uses UTGST only in union territories without a legislature', () => {
    expect(usesUtgst('04')).toBe(true); // Chandigarh
    expect(usesUtgst('38')).toBe(true); // Ladakh
    expect(usesUtgst('07')).toBe(false); // Delhi has a legislature
    expect(usesUtgst('27')).toBe(false);
  });
});

describe('GST amounts', () => {
  it('works backwards from an inclusive price, with no paisa lost', () => {
    const t = lineTax(118000, { classification: 'TAXABLE', rateBps: 1800, cessBps: 0 }, { inclusive: true, split: { intraState: true, utgst: false } });
    expect(t).toMatchObject({ taxablePaise: 100000, cgstPaise: 9000, sgstPaise: 9000, igstPaise: 0, taxPaise: 18000, totalPaise: 118000 });
  });

  it('adds GST on an exclusive price', () => {
    const t = lineTax(100000, { classification: 'TAXABLE', rateBps: 1200, cessBps: 0 }, { inclusive: false, split: { intraState: false, utgst: false } });
    expect(t).toMatchObject({ taxablePaise: 100000, igstPaise: 12000, taxPaise: 12000, totalPaise: 112000 });
  });

  it('gives an odd paisa to CGST and splits UTGST in union territories', () => {
    const t = lineTax(10501, { classification: 'TAXABLE', rateBps: 500, cessBps: 0 }, { inclusive: true, split: { intraState: true, utgst: true } });
    expect(t.cgstPaise + t.utgstPaise).toBe(t.taxPaise);
    expect(t.cgstPaise - t.utgstPaise).toBeGreaterThanOrEqual(0);
    expect(t.cgstPaise - t.utgstPaise).toBeLessThanOrEqual(1);
    expect(t.sgstPaise).toBe(0);
    expect(t.taxablePaise + t.taxPaise).toBe(10501);
  });

  it('separates cess from GST', () => {
    const t = lineTax(150000, { classification: 'TAXABLE', rateBps: 2800, cessBps: 2200 }, { inclusive: true, split: { intraState: false, utgst: false } });
    expect(t.taxablePaise).toBe(100000);
    expect(t.cessPaise).toBe(22000);
    expect(t.igstPaise).toBe(28000);
    expect(t.totalPaise).toBe(150000);
  });

  it('charges nothing on nil-rated, exempt and non-GST supplies', () => {
    for (const c of ['NIL_RATED', 'EXEMPT', 'NON_GST'] as const) {
      expect(lineTax(5000, { classification: c, rateBps: 0, cessBps: 0 }, { inclusive: true, split: null })).toMatchObject({ taxablePaise: 5000, taxPaise: 0 });
    }
  });
});

describe('Tax rule selection', () => {
  const low = rule({ id: 'low', rateBps: 500, maxValueInclusiveCents: 100000 });
  const high = rule({ id: 'high', rateBps: 1200, minValueExclusiveCents: 100000 });

  it('picks the price band from the unit selling price, on the boundary too', () => {
    const at = (amountPaise: number, quantity = 1) => selectRule([low, high], { hsnCode: '6109', amountPaise, quantity, inclusive: true }, '2026-12-31');
    expect(at(100000)).toEqual({ rule: low });
    expect(at(100001)).toEqual({ rule: high });
    expect(at(200000, 2)).toEqual({ rule: low }); // ₹1,000 a unit
  });

  it('compares taxable value when the rule says so', () => {
    const lowT = rule({ id: 'lowT', rateBps: 500, maxValueInclusiveCents: 100000, thresholdBasis: 'UNIT_TAXABLE_VALUE' });
    // ₹1,050 paid at 5% is ₹1,000 taxable: inside the band.
    expect(selectRule([lowT], { hsnCode: '6109', amountPaise: 105000, quantity: 1, inclusive: true }, '2026-12-31')).toEqual({ rule: lowT });
  });

  it('uses only verified rules on dates they are in force', () => {
    const line = { hsnCode: '6109', amountPaise: 50000, quantity: 1, inclusive: true };
    expect(selectRule([rule({ status: 'DRAFT' })], line, '2026-12-31')).toEqual({ rule: null, reason: 'NO_VERIFIED_RULE' });
    expect(selectRule([rule({ effectiveTo: '2026-06-30' })], line, '2026-12-31').rule).toBeNull();
    expect(selectRule([rule({ effectiveFrom: '2027-01-01' })], line, '2026-12-31').rule).toBeNull();
    const next = rule({ id: 'next', effectiveFrom: '2027-01-01', rateBps: 1800 });
    expect(selectRule([rule({ effectiveTo: '2026-12-31' }), next], line, '2027-01-01')).toEqual({ rule: next });
  });

  it('lets a lower priority number win, and refuses a tie', () => {
    const line = { hsnCode: '6109', amountPaise: 50000, quantity: 1, inclusive: true };
    const special = rule({ id: 'special', priority: 10, rateBps: 0, classification: 'EXEMPT' });
    expect(selectRule([rule(), special], line, '2026-12-31')).toEqual({ rule: special });
    expect(selectRule([rule(), rule({ id: 'twin' })], line, '2026-12-31')).toEqual({ rule: null, reason: 'AMBIGUOUS_RULES' });
  });

  it('finds conflicts before a rule is verified', () => {
    expect(conflictingRules(rule({ id: 'new' }), [rule()])).toHaveLength(1);
    expect(conflictingRules(high, [low])).toHaveLength(0);
    expect(conflictingRules(rule({ id: 'new', priority: 50 }), [rule()])).toHaveLength(0);
    expect(conflictingRules(rule({ id: 'new', effectiveFrom: '2027-01-01' }), [rule({ effectiveTo: '2026-12-31' })])).toHaveLength(0);
    expect(conflictingRules(rule({ id: 'new', thresholdBasis: 'UNIT_TAXABLE_VALUE', minValueExclusiveCents: 500000 }), [low])).toHaveLength(1);
  });

  it('checks a rule before saving', () => {
    const { id, status, ...base } = rule();
    expect(ruleProblems(base)).toEqual([]);
    expect(ruleProblems({ ...base, hsnCode: '61' })).toHaveLength(1);
    expect(ruleProblems({ ...base, classification: 'EXEMPT' })).toHaveLength(1);
    expect(ruleProblems({ ...base, rateBps: 0 })).toHaveLength(1);
    expect(ruleProblems({ ...base, minValueExclusiveCents: 500, maxValueInclusiveCents: 500 })).toHaveLength(1);
    expect(ruleProblems({ ...base, effectiveTo: '2025-01-01' })).toHaveLength(1);
  });
});

describe('Tax on an order line', () => {
  const supplyIntra = { supplierStateCode: '27', supplierGap: null, placeOfSupplyCode: '27' };
  const opts = { inclusive: true, date: '2026-12-31', provisionalRateBps: 1800 };

  it('uses the verified rule and splits CGST and SGST within a state', () => {
    const r = taxLine({ hsnCode: '6109', hsnActive: true, amountPaise: 105000, quantity: 1 }, [rule()], supplyIntra, opts);
    expect(r).toMatchObject({ basis: 'VERIFIED_RULE', reason: null, ruleId: 'r1', rateBps: 500, taxablePaise: 100000, cgstPaise: 2500, sgstPaise: 2500, componentsKnown: true });
  });

  it('charges IGST between states', () => {
    const r = taxLine({ hsnCode: '6109', hsnActive: true, amountPaise: 105000, quantity: 1 }, [rule()], { ...supplyIntra, placeOfSupplyCode: '29' }, opts);
    expect(r).toMatchObject({ igstPaise: 5000, cgstPaise: 0, sgstPaise: 0 });
  });

  it('marks the line provisional, with the reason, when no verified rule or HSN exists', () => {
    expect(taxLine({ hsnCode: null, hsnActive: false, amountPaise: 118000, quantity: 1 }, [], supplyIntra, opts)).toMatchObject({ basis: 'PROVISIONAL', reason: 'NO_HSN', rateBps: 1800, taxPaise: 18000 });
    expect(taxLine({ hsnCode: '6109', hsnActive: false, amountPaise: 118000, quantity: 1 }, [rule()], supplyIntra, opts)).toMatchObject({ basis: 'PROVISIONAL', reason: 'HSN_INACTIVE' });
    expect(taxLine({ hsnCode: '9999', hsnActive: true, amountPaise: 118000, quantity: 1 }, [rule()], supplyIntra, opts)).toMatchObject({ basis: 'PROVISIONAL', reason: 'NO_VERIFIED_RULE' });
  });

  it('keeps the total but leaves the components unknown without a registration or delivery state', () => {
    const r = taxLine({ hsnCode: '6109', hsnActive: true, amountPaise: 105000, quantity: 1 }, [rule()], { supplierStateCode: null, supplierGap: 'NO_GST_REGISTRATION', placeOfSupplyCode: '27' }, opts);
    expect(r).toMatchObject({ basis: 'VERIFIED_RULE', reason: 'NO_GST_REGISTRATION', taxPaise: 5000, componentsKnown: false, cgstPaise: 0, igstPaise: 0 });
    expect(taxLine({ hsnCode: '6109', hsnActive: true, amountPaise: 105000, quantity: 1 }, [rule()], { ...supplyIntra, placeOfSupplyCode: null }, opts).reason).toBe('UNKNOWN_PLACE_OF_SUPPLY');
  });

  it('dates rules by the Indian calendar', () => {
    expect(indiaDate(new Date('2026-12-31T19:00:00Z'))).toBe('2027-01-01');
    expect(indiaDate(new Date('2026-12-31T18:00:00Z'))).toBe('2026-12-31');
  });
});

describe('Tax from the product GST slab (owner decision 2026-12-31)', () => {
  const bihar = { supplierStateCode: '10', supplierGap: null, placeOfSupplyCode: '10' };
  const opts = { inclusive: true, provisionalRateBps: 1800 };

  it('works GST backwards from the inclusive price and splits CGST + SGST within Bihar', () => {
    expect(slabLineTax({ gstRateBps: 1800, amountPaise: 118000 }, bihar, opts)).toMatchObject({
      basis: 'PRODUCT_SLAB', reason: null, ruleId: null, rateBps: 1800, taxablePaise: 100000, taxPaise: 18000, cgstPaise: 9000, sgstPaise: 9000, igstPaise: 0, componentsKnown: true,
    });
  });

  it('charges IGST when the delivery is outside Bihar', () => {
    expect(slabLineTax({ gstRateBps: 500, amountPaise: 105000 }, { ...bihar, placeOfSupplyCode: '29' }, opts)).toMatchObject({ igstPaise: 5000, cgstPaise: 0, sgstPaise: 0 });
  });

  it('uses every slab, including 12% and 28%, and records 0% as nil-rated', () => {
    expect(slabLineTax({ gstRateBps: 1200, amountPaise: 112000 }, bihar, opts).taxablePaise).toBe(100000);
    expect(slabLineTax({ gstRateBps: 2800, amountPaise: 128000 }, bihar, opts).taxablePaise).toBe(100000);
    expect(slabLineTax({ gstRateBps: 0, amountPaise: 50000 }, bihar, opts)).toMatchObject({ classification: 'NIL_RATED', taxPaise: 0, taxablePaise: 50000, reason: null });
  });

  it('is provisional, flagged NO_GST_SLAB, when the product has no slab', () => {
    expect(slabLineTax({ gstRateBps: null, amountPaise: 118000 }, bihar, opts)).toMatchObject({ basis: 'PROVISIONAL', reason: 'NO_GST_SLAB', rateBps: 1800 });
    expect(slabLineTax({ gstRateBps: 700, amountPaise: 118000 }, bihar, opts).reason).toBe('NO_GST_SLAB');
  });

  it('has no price-band dead zone: the same slab applies at any price', () => {
    for (const price of [99900, 289900, 279900, 2500000]) {
      expect(slabLineTax({ gstRateBps: 500, amountPaise: price }, bihar, opts).basis).toBe('PRODUCT_SLAB');
    }
  });

  it('keeps the total but not the components without a supplying registration', () => {
    expect(slabLineTax({ gstRateBps: 1800, amountPaise: 118000 }, { supplierStateCode: null, supplierGap: 'NO_GST_REGISTRATION', placeOfSupplyCode: '10' }, opts)).toMatchObject({ basis: 'PRODUCT_SLAB', reason: 'NO_GST_REGISTRATION', taxPaise: 18000, componentsKnown: false });
  });
});
