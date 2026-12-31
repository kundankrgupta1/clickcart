/**
 * Master §11: promotions as pure functions, in integer paise. The order of work and the stacking
 * rules are fixed so the same cart always gets the same price:
 *
 *   1. Automatic item promotions. Each line gets AT MOST ONE: the one with the largest discount on
 *      that line; ties go to the lower priority number, then the older promotion. A promotion's
 *      maximum discount is shared across the lines it won (largest remainder).
 *   2. One coupon per order. By default it skips lines that already have an automatic discount;
 *      a coupon marked "combinable" also applies to them, on the price after that discount.
 *      Minimum order value is checked on the item total after step 1.
 *   3. Free shipping: from an automatic free-shipping promotion or a free-shipping coupon, never
 *      counted twice.
 *
 * Every unit keeps at least ₹1 after discounts, so no price reaches zero or below.
 * Percentages round down: a customer is never promised more than they get.
 */
import { allocateDiscount } from '../taxation/gst-inclusive';

export const MIN_UNIT_PRICE_PAISE = 100;

export interface PromoLike {
  id: string;
  name: string;
  label: string;
  kind: 'AUTOMATIC' | 'COUPON';
  code: string | null;
  benefit: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  percentBps: number | null;
  amountCents: number | null;
  maxDiscountCents: number | null;
  minOrderCents: number | null;
  appliesTo: 'ALL' | 'PRODUCTS' | 'CATEGORIES' | 'BRANDS';
  productIds: string[];
  categoryIds: string[];
  brands: string[];
  startsAt: Date | null;
  endsAt: Date | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  combinableWithAutomatic: boolean;
  priority: number;
  status: 'DRAFT' | 'ACTIVE' | 'PAUSED';
  createdAt: Date;
}

export interface PromoLine {
  key: string;
  productId: string;
  categoryId: string;
  subcategoryId: string | null;
  brand: string;
  unitPriceCents: number;
  quantity: number;
}

/** Uses so far, counting only orders that are not cancelled. */
export interface PromoUsage {
  total: number;
  byCustomer: number;
}

export interface LineResult {
  key: string;
  grossCents: number;
  automatic: { promotionId: string; label: string; discountCents: number } | null;
  couponDiscountCents: number;
  netCents: number;
}

export type CouponOutcome =
  | { status: 'NONE' }
  | { status: 'APPLIED'; code: string; promotionId: string; label: string; discountCents: number; shippingDiscountCents: number }
  | { status: 'REJECTED'; code: string; message: string };

export interface PromotionResult {
  lines: LineResult[];
  coupon: CouponOutcome;
  shippingDiscountCents: number;
  /** Free shipping from an automatic promotion (the coupon's is in `coupon`). */
  freeShipping: { promotionId: string; label: string } | null;
  /** Every promotion that changed the price, for the order snapshot and redemption count. */
  applied: Array<{ id: string; name: string; label: string; kind: string; code: string | null; discountCents: number }>;
}

export const isLive = (p: PromoLike, now: Date) =>
  p.status === 'ACTIVE' && (!p.startsAt || p.startsAt <= now) && (!p.endsAt || p.endsAt > now);

const withinLimits = (p: PromoLike, usage: PromoUsage | undefined) =>
  (p.usageLimit == null || (usage?.total ?? 0) < p.usageLimit) &&
  (p.perCustomerLimit == null || (usage?.byCustomer ?? 0) < p.perCustomerLimit);

export const inScope = (p: PromoLike, l: Pick<PromoLine, 'productId' | 'categoryId' | 'subcategoryId' | 'brand'>) => {
  switch (p.appliesTo) {
    case 'ALL':
      return true;
    case 'PRODUCTS':
      return p.productIds.includes(l.productId);
    case 'CATEGORIES':
      return p.categoryIds.includes(l.categoryId) || (l.subcategoryId != null && p.categoryIds.includes(l.subcategoryId));
    case 'BRANDS':
      return p.brands.some((b) => b.toLowerCase() === l.brand.toLowerCase());
  }
};

/** The most that can come off a line and still leave ₹1 a unit. */
const room = (netCents: number, qty: number) => Math.max(0, netCents - MIN_UNIT_PRICE_PAISE * qty);

/** Uncapped discount a PERCENT or FIXED promotion gives one line. FIXED automatic = off each unit. */
export function lineDiscount(p: PromoLike, unitPriceCents: number, quantity: number): number {
  const gross = unitPriceCents * quantity;
  const raw =
    p.benefit === 'PERCENT'
      ? Math.floor((gross * (p.percentBps ?? 0)) / 10000)
      : p.benefit === 'FIXED'
        ? Math.min(p.amountCents ?? 0, unitPriceCents) * quantity
        : 0;
  return Math.min(raw, room(gross, quantity));
}

/** Share `cap` across lines in proportion to what each would get, never exceeding any line's share. */
function capAcross(amounts: number[], cap: number | null): number[] {
  const total = amounts.reduce((a, b) => a + b, 0);
  if (cap == null || total <= cap) return amounts;
  return allocateDiscount(amounts, cap);
}

export function applyPromotions(
  lines: PromoLine[],
  promotions: PromoLike[],
  opts: { now: Date; couponCode?: string | null; usage: Map<string, PromoUsage>; shippingCents: number },
): PromotionResult {
  const live = promotions.filter((p) => isLive(p, opts.now));
  const usable = (p: PromoLike) => withinLimits(p, opts.usage.get(p.id));
  const gross = lines.map((l) => l.unitPriceCents * l.quantity);
  const grossTotal = gross.reduce((a, b) => a + b, 0);
  const applied: PromotionResult['applied'] = [];

  // ---- 1. automatic item promotions
  const autos = live
    .filter((p) => p.kind === 'AUTOMATIC' && p.benefit !== 'FREE_SHIPPING' && usable(p))
    .filter((p) => p.minOrderCents == null || grossTotal >= p.minOrderCents)
    .sort((a, b) => a.priority - b.priority || a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  const winner: (PromoLike | null)[] = lines.map((l) => {
    let best: PromoLike | null = null;
    let bestAmount = 0;
    for (const p of autos) {
      if (!inScope(p, l)) continue;
      const d = lineDiscount(p, l.unitPriceCents, l.quantity);
      if (d > bestAmount) {
        best = p;
        bestAmount = d;
      }
    }
    return best;
  });
  const autoDiscount = lines.map(() => 0);
  for (const p of autos) {
    const idx = lines.map((_, i) => i).filter((i) => winner[i]?.id === p.id);
    if (!idx.length) continue;
    const shares = capAcross(idx.map((i) => lineDiscount(p, lines[i].unitPriceCents, lines[i].quantity)), p.maxDiscountCents);
    idx.forEach((i, k) => (autoDiscount[i] = shares[k]));
    const sum = shares.reduce((a, b) => a + b, 0);
    if (sum > 0) applied.push({ id: p.id, name: p.name, label: p.label, kind: p.kind, code: null, discountCents: sum });
  }
  const afterAuto = lines.map((l, i) => gross[i] - autoDiscount[i]);
  const afterAutoTotal = afterAuto.reduce((a, b) => a + b, 0);

  // ---- 3a. automatic free shipping (needed before the coupon, so a free-shipping coupon is not counted twice)
  const freeShipPromo =
    opts.shippingCents > 0
      ? live
          .filter((p) => p.kind === 'AUTOMATIC' && p.benefit === 'FREE_SHIPPING' && usable(p))
          .filter((p) => (p.minOrderCents == null || afterAutoTotal >= p.minOrderCents) && lines.some((l) => inScope(p, l)))
          .sort((a, b) => a.priority - b.priority || a.createdAt.getTime() - b.createdAt.getTime())[0] ?? null
      : null;
  let shippingDiscountCents = freeShipPromo ? opts.shippingCents : 0;
  if (freeShipPromo) applied.push({ id: freeShipPromo.id, name: freeShipPromo.name, label: freeShipPromo.label, kind: freeShipPromo.kind, code: null, discountCents: shippingDiscountCents });

  // ---- 2. coupon
  const couponDiscount = lines.map(() => 0);
  let coupon: CouponOutcome = { status: 'NONE' };
  const code = opts.couponCode?.trim().toUpperCase();
  if (code) {
    const reject = (message: string): CouponOutcome => ({ status: 'REJECTED', code, message });
    const p = promotions.find((x) => x.kind === 'COUPON' && x.code === code);
    if (!p || p.status !== 'ACTIVE') coupon = reject('This coupon code is not valid.');
    else if (p.startsAt && p.startsAt > opts.now) coupon = reject('This coupon is not active yet.');
    else if (p.endsAt && p.endsAt <= opts.now) coupon = reject('This coupon has expired.');
    else if (p.usageLimit != null && (opts.usage.get(p.id)?.total ?? 0) >= p.usageLimit) coupon = reject('This coupon has been fully used.');
    else if (p.perCustomerLimit != null && (opts.usage.get(p.id)?.byCustomer ?? 0) >= p.perCustomerLimit) coupon = reject('You have already used this coupon.');
    else if (p.minOrderCents != null && afterAutoTotal < p.minOrderCents) coupon = reject(`Add items worth ${rupees(p.minOrderCents - afterAutoTotal)} more to use this coupon.`);
    else {
      const eligible = lines.map((_, i) => i).filter((i) => inScope(p, lines[i]) && (p.combinableWithAutomatic || autoDiscount[i] === 0));
      if (p.benefit === 'FREE_SHIPPING') {
        if (!eligible.length) coupon = reject('This coupon does not apply to the items in your cart.');
        else if (opts.shippingCents === 0 || freeShipPromo) coupon = reject('Shipping is already free on this order.');
        else {
          shippingDiscountCents = opts.shippingCents;
          coupon = { status: 'APPLIED', code, promotionId: p.id, label: p.label, discountCents: 0, shippingDiscountCents };
          applied.push({ id: p.id, name: p.name, label: p.label, kind: p.kind, code, discountCents: shippingDiscountCents });
        }
      } else {
        const rooms = eligible.map((i) => room(afterAuto[i], lines[i].quantity));
        let shares: number[];
        if (p.benefit === 'PERCENT') {
          shares = eligible.map((i, k) => Math.min(rooms[k], Math.floor((afterAuto[i] * (p.percentBps ?? 0)) / 10000)));
          shares = capAcross(shares, p.maxDiscountCents);
        } else {
          const roomTotal = rooms.reduce((a, b) => a + b, 0);
          const amount = Math.min(p.amountCents ?? 0, roomTotal, p.maxDiscountCents ?? Number.MAX_SAFE_INTEGER);
          shares = allocateWithin(eligible.map((i) => afterAuto[i]), amount, rooms);
        }
        const sum = shares.reduce((a, b) => a + b, 0);
        if (!eligible.length) {
          coupon = reject(
            lines.some((l) => inScope(p, l))
              ? 'This coupon cannot be combined with the offers already on your items.'
              : 'This coupon does not apply to the items in your cart.',
          );
        } else if (sum === 0) coupon = reject('This coupon gives no further discount on these items.');
        else {
          eligible.forEach((i, k) => (couponDiscount[i] = shares[k]));
          coupon = { status: 'APPLIED', code, promotionId: p.id, label: p.label, discountCents: sum, shippingDiscountCents: 0 };
          applied.push({ id: p.id, name: p.name, label: p.label, kind: p.kind, code, discountCents: sum });
        }
      }
    }
  }

  return {
    lines: lines.map((l, i) => ({
      key: l.key,
      grossCents: gross[i],
      automatic: winner[i] && autoDiscount[i] > 0 ? { promotionId: winner[i]!.id, label: winner[i]!.label, discountCents: autoDiscount[i] } : null,
      couponDiscountCents: couponDiscount[i],
      netCents: gross[i] - autoDiscount[i] - couponDiscount[i],
    })),
    coupon,
    shippingDiscountCents,
    freeShipping: freeShipPromo ? { promotionId: freeShipPromo.id, label: freeShipPromo.label } : null,
    applied,
  };
}

/**
 * Split `amount` in proportion to `weights` (the item prices), keeping each share within its
 * room. What a full line cannot take moves to the others. `amount` must not exceed the total room.
 */
function allocateWithin(weights: number[], amount: number, rooms: number[]): number[] {
  const shares = weights.map(() => 0);
  let left = amount;
  let open = weights.map((_, i) => i).filter((i) => rooms[i] > 0);
  while (left > 0 && open.length) {
    const part = allocateDiscount(open.map((i) => weights[i] || 1), Math.min(left, open.reduce((a, i) => a + (weights[i] || 1), 0)));
    open.forEach((i, k) => {
      const take = Math.min(part[k], rooms[i] - shares[i]);
      shares[i] += take;
      left -= take;
    });
    open = open.filter((i) => shares[i] < rooms[i]);
  }
  return shares;
}

const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

/** Discount shown against MRP, rounded down so it is never overstated. */
export function discountPercent(mrpCents: number | null, payCents: number): number | null {
  if (!mrpCents || mrpCents <= payCents) return null;
  return Math.floor(((mrpCents - payCents) * 100) / mrpCents);
}

/** Problems with a promotion's settings before it is saved. */
export function promotionProblems(p: Omit<PromoLike, 'id' | 'createdAt'>): string[] {
  const out: string[] = [];
  if (!p.name.trim()) out.push('Give the promotion a name.');
  if (!p.label.trim()) out.push('Write the text customers see.');
  if (p.kind === 'COUPON' && !/^[A-Z0-9][A-Z0-9_-]{2,39}$/.test(p.code ?? '')) out.push('A coupon code has 3 to 40 letters, digits, - or _.');
  if (p.kind === 'AUTOMATIC' && p.code) out.push('Automatic promotions have no code.');
  if (p.benefit === 'PERCENT' && !(Number.isInteger(p.percentBps) && p.percentBps! >= 1 && p.percentBps! <= 9000)) out.push('The percentage must be between 0.01% and 90%.');
  if (p.benefit === 'FIXED' && !(Number.isInteger(p.amountCents) && p.amountCents! > 0)) out.push('Enter the amount off.');
  if (p.maxDiscountCents != null && !(Number.isInteger(p.maxDiscountCents) && p.maxDiscountCents > 0)) out.push('The maximum discount must be above zero.');
  if (p.minOrderCents != null && !(Number.isInteger(p.minOrderCents) && p.minOrderCents >= 0)) out.push('The minimum order cannot be negative.');
  if (p.usageLimit != null && !(Number.isInteger(p.usageLimit) && p.usageLimit > 0)) out.push('The usage limit must be at least 1.');
  if (p.perCustomerLimit != null && !(Number.isInteger(p.perCustomerLimit) && p.perCustomerLimit > 0)) out.push('The limit per customer must be at least 1.');
  if (p.startsAt && p.endsAt && p.endsAt <= p.startsAt) out.push('The end must be after the start.');
  if (p.appliesTo === 'PRODUCTS' && !p.productIds.length) out.push('Choose at least one product.');
  if (p.appliesTo === 'CATEGORIES' && !p.categoryIds.length) out.push('Choose at least one category.');
  if (p.appliesTo === 'BRANDS' && !p.brands.length) out.push('Choose at least one brand.');
  return out;
}
