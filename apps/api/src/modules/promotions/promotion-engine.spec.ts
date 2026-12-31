import { applyPromotions, discountPercent, PromoLike, PromoLine, promotionProblems } from './promotion-engine';

const NOW = new Date('2026-12-31T10:00:00Z');
let n = 0;
const promo = (over: Partial<PromoLike> = {}): PromoLike => ({
  id: `p${++n}`,
  name: 'Promo',
  label: 'Offer',
  kind: 'AUTOMATIC',
  code: null,
  benefit: 'PERCENT',
  percentBps: 1000,
  amountCents: null,
  maxDiscountCents: null,
  minOrderCents: null,
  appliesTo: 'ALL',
  productIds: [],
  categoryIds: [],
  brands: [],
  startsAt: null,
  endsAt: null,
  usageLimit: null,
  perCustomerLimit: null,
  combinableWithAutomatic: false,
  priority: 100,
  status: 'ACTIVE',
  createdAt: new Date('2026-12-01'),
  ...over,
});
const line = (key: string, unitPriceCents: number, quantity = 1, over: Partial<PromoLine> = {}): PromoLine => ({
  key,
  productId: `prod-${key}`,
  categoryId: 'books',
  subcategoryId: null,
  brand: 'Penguin',
  unitPriceCents,
  quantity,
  ...over,
});
const run = (lines: PromoLine[], promos: PromoLike[], couponCode?: string, extra: { usage?: Map<string, { total: number; byCustomer: number }>; shippingCents?: number } = {}) =>
  applyPromotions(lines, promos, { now: NOW, couponCode, usage: extra.usage ?? new Map(), shippingCents: extra.shippingCents ?? 0 });

describe('Automatic promotions', () => {
  it('gives each line only its best offer, never two', () => {
    const ten = promo({ percentBps: 1000 });
    const fifteen = promo({ percentBps: 1500, appliesTo: 'BRANDS', brands: ['penguin'] });
    const r = run([line('a', 100000), line('b', 100000, 1, { brand: 'Other' })], [ten, fifteen]);
    expect(r.lines[0].automatic).toMatchObject({ promotionId: fifteen.id, discountCents: 15000 });
    expect(r.lines[1].automatic).toMatchObject({ promotionId: ten.id, discountCents: 10000 });
    expect(r.applied.map((a) => a.id).sort()).toEqual([ten.id, fifteen.id].sort());
  });

  it('breaks a tie by priority', () => {
    const a = promo({ priority: 50 });
    const b = promo({ priority: 10 });
    expect(run([line('a', 10000)], [a, b]).lines[0].automatic?.promotionId).toBe(b.id);
  });

  it('ignores drafts, paused, future and expired offers and those used up', () => {
    const offers = [
      promo({ status: 'DRAFT' }),
      promo({ status: 'PAUSED' }),
      promo({ startsAt: new Date('2027-01-01') }),
      promo({ endsAt: new Date('2026-12-31T09:00:00Z') }),
    ];
    const used = promo({ usageLimit: 5 });
    const r = run([line('a', 10000)], [...offers, used], undefined, { usage: new Map([[used.id, { total: 5, byCustomer: 0 }]]) });
    expect(r.lines[0].automatic).toBeNull();
    expect(r.lines[0].netCents).toBe(10000);
  });

  it('takes a fixed amount off each unit and shares a maximum discount across lines', () => {
    expect(run([line('a', 50000, 3)], [promo({ benefit: 'FIXED', percentBps: null, amountCents: 5000 })]).lines[0].automatic?.discountCents).toBe(15000);
    const capped = run([line('a', 100000), line('b', 300000)], [promo({ maxDiscountCents: 20000 })]);
    expect(capped.lines.map((l) => l.automatic?.discountCents)).toEqual([5000, 15000]);
  });

  it('keeps every unit at ₹1 or more', () => {
    const r = run([line('a', 150, 2)], [promo({ benefit: 'FIXED', percentBps: null, amountCents: 500 })]);
    expect(r.lines[0].netCents).toBe(200);
  });

  it('scopes by product, category or subcategory', () => {
    const byProduct = promo({ appliesTo: 'PRODUCTS', productIds: ['prod-b'] });
    const bySub = promo({ appliesTo: 'CATEGORIES', categoryIds: ['fiction'], percentBps: 2000 });
    const r = run([line('a', 10000), line('b', 10000), line('c', 10000, 1, { subcategoryId: 'fiction' })], [byProduct, bySub]);
    expect(r.lines.map((l) => l.automatic?.promotionId ?? null)).toEqual([null, byProduct.id, bySub.id]);
  });
});

describe('Coupons', () => {
  const coupon = (over: Partial<PromoLike> = {}) => promo({ kind: 'COUPON', code: 'SAVE10', ...over });

  it('applies a coupon by code, in any letter case, across eligible items', () => {
    const c = coupon({ benefit: 'FIXED', percentBps: null, amountCents: 30000 });
    const r = run([line('a', 100000), line('b', 200000)], [c], ' save10 ');
    expect(r.coupon).toMatchObject({ status: 'APPLIED', code: 'SAVE10', discountCents: 30000 });
    expect(r.lines.map((l) => l.couponDiscountCents)).toEqual([10000, 20000]);
  });

  it('does not stack on automatic discounts unless the coupon allows it', () => {
    const auto = promo({ appliesTo: 'PRODUCTS', productIds: ['prod-a'] });
    const r = run([line('a', 100000), line('b', 100000)], [auto, coupon()], 'SAVE10');
    expect(r.lines.map((l) => l.couponDiscountCents)).toEqual([0, 10000]);
    const all = run([line('a', 100000)], [auto, coupon({ combinableWithAutomatic: true })], 'SAVE10');
    // 10% of the price after the automatic 10%.
    expect(all.lines[0]).toMatchObject({ couponDiscountCents: 9000, netCents: 81000 });
    expect(run([line('a', 100000)], [auto, coupon()], 'SAVE10').coupon).toMatchObject({ status: 'REJECTED', message: expect.stringContaining('combined') });
  });

  it('explains why a coupon cannot be used', () => {
    const msg = (c: PromoLike, usage?: Map<string, { total: number; byCustomer: number }>) => {
      const r = run([line('a', 50000)], [c], 'SAVE10', { usage });
      return r.coupon.status === 'REJECTED' ? r.coupon.message : r.coupon.status;
    };
    expect(msg(coupon({ code: 'OTHER' }))).toMatch(/not valid/);
    expect(msg(coupon({ endsAt: new Date('2026-12-30') }))).toMatch(/expired/);
    expect(msg(coupon({ startsAt: new Date('2027-01-01') }))).toMatch(/not active yet/);
    expect(msg(coupon({ minOrderCents: 99900 }))).toMatch(/₹499 more/);
    const limited = coupon({ perCustomerLimit: 1 });
    expect(msg(limited, new Map([[limited.id, { total: 3, byCustomer: 1 }]]))).toMatch(/already used/);
    expect(msg(coupon({ appliesTo: 'BRANDS', brands: ['Nobody'] }))).toMatch(/does not apply/);
  });

  it('moves what a cheap item cannot take to the other items', () => {
    const c = coupon({ benefit: 'FIXED', percentBps: null, amountCents: 50000 });
    const r = run([line('a', 150), line('b', 100000)], [c], 'SAVE10');
    expect(r.lines.map((l) => l.netCents)).toEqual([100, 50050]);
    expect(r.lines[0].netCents).toBeGreaterThanOrEqual(100);
    expect(r.coupon).toMatchObject({ discountCents: 50000 });
  });

  it('caps a percentage coupon at its maximum discount', () => {
    const r = run([line('a', 500000)], [coupon({ percentBps: 2000, maxDiscountCents: 25000 })], 'SAVE10');
    expect(r.coupon).toMatchObject({ status: 'APPLIED', discountCents: 25000 });
  });
});

describe('Free shipping', () => {
  it('waives shipping once, from an automatic offer or a coupon', () => {
    const auto = promo({ benefit: 'FREE_SHIPPING', percentBps: null, minOrderCents: 50000 });
    expect(run([line('a', 60000)], [auto], undefined, { shippingCents: 4900 }).shippingDiscountCents).toBe(4900);
    expect(run([line('a', 40000)], [auto], undefined, { shippingCents: 4900 }).shippingDiscountCents).toBe(0);
    const shipCoupon = promo({ kind: 'COUPON', code: 'SHIPFREE', benefit: 'FREE_SHIPPING', percentBps: null });
    expect(run([line('a', 40000)], [shipCoupon], 'SHIPFREE', { shippingCents: 4900 }).coupon).toMatchObject({ status: 'APPLIED', shippingDiscountCents: 4900 });
    const both = run([line('a', 60000)], [auto, shipCoupon], 'SHIPFREE', { shippingCents: 4900 });
    expect(both.shippingDiscountCents).toBe(4900);
    expect(both.coupon).toMatchObject({ status: 'REJECTED', message: expect.stringContaining('already free') });
  });
});

describe('Promotion checks and discount display', () => {
  it('rounds the discount percentage down', () => {
    expect(discountPercent(100000, 90400)).toBe(9); // 9.6% shows as 9%, never 10%
    expect(discountPercent(100000, 100000)).toBeNull();
    expect(discountPercent(null, 500)).toBeNull();
  });

  it('refuses incomplete or impossible settings', () => {
    const { id, createdAt, ...base } = promo();
    expect(promotionProblems(base)).toEqual([]);
    expect(promotionProblems({ ...base, percentBps: 9500 })).toHaveLength(1);
    expect(promotionProblems({ ...base, kind: 'COUPON', code: 'x' })).toHaveLength(1);
    expect(promotionProblems({ ...base, appliesTo: 'PRODUCTS' })).toHaveLength(1);
    expect(promotionProblems({ ...base, startsAt: NOW, endsAt: NOW })).toHaveLength(1);
  });
});
