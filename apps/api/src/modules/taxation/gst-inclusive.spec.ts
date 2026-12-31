import { allocateDiscount, inclusiveBreakdown, inclusiveTax } from './gst-inclusive';

describe('inclusiveTax (master §18 inclusive formula)', () => {
  it('works GST out backwards so the customer pays exactly the listed price', () => {
    // ₹1,180 at 18%: taxable ₹1,000, GST ₹180
    expect(inclusiveTax(118000, 1800)).toEqual({ taxablePaise: 100000, taxPaise: 18000 });
  });

  it('taxable + GST always equals the amount paid, also when rounding', () => {
    for (const amount of [1, 99, 3199_00, 1234567, 999999]) {
      for (const rate of [0, 500, 1200, 1800, 2800]) {
        const r = inclusiveTax(amount, rate);
        expect(r.taxablePaise + r.taxPaise).toBe(amount);
        expect(r.taxPaise).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('nil rate means no GST', () => expect(inclusiveTax(50000, 0)).toEqual({ taxablePaise: 50000, taxPaise: 0 }));

  it('rejects fractional or negative amounts', () => {
    expect(() => inclusiveTax(10.5, 1800)).toThrow(RangeError);
    expect(() => inclusiveTax(-1, 1800)).toThrow(RangeError);
  });
});

describe('allocateDiscount', () => {
  it('splits proportionally and always adds up exactly', () => {
    expect(allocateDiscount([100000, 50000], 30000)).toEqual([20000, 10000]);
    const parts = allocateDiscount([333, 333, 334], 100);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(100);
  });

  it('refuses a discount larger than the order', () => {
    expect(() => allocateDiscount([1000], 1001)).toThrow(RangeError);
  });
});

describe('inclusiveBreakdown: discount first, then GST backwards', () => {
  it('without discount the totals equal the listed prices', () => {
    const b = inclusiveBreakdown([
      { grossPaise: 118000, rateBps: 1800 },
      { grossPaise: 59000, rateBps: 1800 },
    ]);
    expect(b.netPaise).toBe(177000);
    expect(b.taxPaise).toBe(27000);
    expect(b.taxablePaise).toBe(150000);
  });

  it('GST is computed on the discounted price the customer actually pays', () => {
    // ₹1,180 item with ₹180 coupon: pays ₹1,000; GST inside ₹1,000 at 18% = ₹152.54
    const b = inclusiveBreakdown([{ grossPaise: 118000, rateBps: 1800 }], { orderDiscountPaise: 18000 });
    expect(b.netPaise).toBe(100000);
    expect(b.taxablePaise).toBe(84746);
    expect(b.taxPaise).toBe(15254);
  });

  it('applies item discounts, then spreads the order discount over what is left', () => {
    const b = inclusiveBreakdown(
      [
        { grossPaise: 100000, rateBps: 1800 },
        { grossPaise: 100000, rateBps: 500 },
      ],
      { lineDiscountsPaise: [50000, 0], orderDiscountPaise: 15000 },
    );
    expect(b.lines.map((l) => l.discountPaise)).toEqual([55000, 10000]);
    expect(b.netPaise).toBe(200000 - 65000);
    expect(b.lines.every((l) => l.taxablePaise + l.taxPaise === l.netPaise)).toBe(true);
  });

  it('refuses an item discount above the item price', () => {
    expect(() => inclusiveBreakdown([{ grossPaise: 1000, rateBps: 1800 }], { lineDiscountsPaise: [1001] })).toThrow(RangeError);
  });
});
