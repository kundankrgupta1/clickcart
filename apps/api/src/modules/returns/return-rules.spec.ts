import {
  buildCreditNote,
  canMoveReturn,
  checkAccountNumber,
  checkIfsc,
  CreditableLine,
  documentNumber,
  lineEligibility,
  namesMatch,
  refundWithoutInvoice,
  returnWindowEnd,
  unitShare,
} from './return-rules';

const line = (over: Partial<CreditableLine> = {}): CreditableLine => ({
  id: 'L1',
  kind: 'GOODS',
  orderItemId: 'I1',
  description: 'Kurta',
  sku: 'K-1',
  hsnCode: '6211',
  quantity: 3,
  unitPriceCents: 100000,
  discountCents: 1000,
  rateBps: 500,
  cgstCents: 7119,
  sgstCents: 7119,
  utgstCents: 0,
  igstCents: 0,
  cessCents: 0,
  totalCents: 299000,
  ...over,
});

describe('return window', () => {
  it('closes at the end of the 7th day after delivery, Indian time', () => {
    // Delivered 2027-01-01 20:00 IST (14:30 UTC) → closes 2027-01-08 23:59:59.999 IST
    const end = returnWindowEnd(new Date('2027-01-01T14:30:00Z'), 7);
    expect(end.toISOString()).toBe('2027-01-08T18:29:59.999Z');
  });

  it('uses the IST date even when UTC is still the previous day', () => {
    // 2027-01-02 01:00 IST is 2027-01-01 19:30 UTC
    expect(returnWindowEnd(new Date('2027-01-01T19:30:00Z'), 7).toISOString()).toBe('2027-01-09T18:29:59.999Z');
  });
});

describe('line eligibility', () => {
  const base = {
    deliveredAt: new Date('2027-01-01T10:00:00Z'),
    windowDays: 7,
    returnable: true,
    replaceable: true,
    quantity: 2,
    alreadyRequested: 0,
    isReplacementLine: false,
    now: new Date('2027-01-05T10:00:00Z'),
  };
  it('allows refund and replacement inside the window', () => {
    expect(lineEligibility(base)).toMatchObject({ refund: true, replace: true, maxQuantity: 2, blocked: null });
  });
  it('closes after the window', () => {
    expect(lineEligibility({ ...base, now: new Date('2027-01-09T10:00:00Z') }).blocked).toMatch(/closed/);
  });
  it('not before delivery', () => {
    expect(lineEligibility({ ...base, deliveredAt: null }).blocked).toMatch(/delivered/);
  });
  it('follows the product switches', () => {
    expect(lineEligibility({ ...base, returnable: false })).toMatchObject({ refund: false, replace: true });
    expect(lineEligibility({ ...base, returnable: false, replaceable: false }).blocked).toMatch(/cannot be returned/);
  });
  it('counts units already requested', () => {
    expect(lineEligibility({ ...base, alreadyRequested: 1 }).maxQuantity).toBe(1);
    expect(lineEligibility({ ...base, alreadyRequested: 2 }).blocked).toMatch(/already been requested/);
  });
  it('a free replacement can be replaced but not refunded', () => {
    expect(lineEligibility({ ...base, isReplacementLine: true })).toMatchObject({ refund: false, replace: true });
  });
});

describe('statuses', () => {
  it('moves forward only', () => {
    expect(canMoveReturn('REQUESTED', 'APPROVED')).toBe(true);
    expect(canMoveReturn('APPROVED', 'INSPECTED')).toBe(true);
    expect(canMoveReturn('INSPECTED', 'REQUESTED')).toBe(false);
    expect(canMoveReturn('PICKUP_SCHEDULED', 'CANCELLED')).toBe(false);
    expect(canMoveReturn('COMPLETED', 'INSPECTED')).toBe(false);
  });
});

describe('bank details', () => {
  it('matches names ignoring case, titles, punctuation and order', () => {
    expect(namesMatch('Ravi Kumar', 'RAVI  KUMAR')).toBe(true);
    expect(namesMatch('Dr. Ravi Kumar', 'Kumar Ravi')).toBe(true);
    expect(namesMatch('Ravi Kumar', 'Ravi K')).toBe(false);
    expect(namesMatch('Ravi Kumar', 'Ravi Kumar Singh')).toBe(false);
    expect(namesMatch('Mr.', 'Mr.')).toBe(false);
  });
  it('checks IFSC and account numbers', () => {
    expect(checkIfsc('sbin0001234')).toBe('SBIN0001234');
    expect(checkIfsc('SBIN1001234')).toBeNull();
    expect(checkAccountNumber('1234 5678 9012')).toBe('123456789012');
    expect(checkAccountNumber('12345')).toBeNull();
  });
});

describe('amounts', () => {
  it('unit shares always add up to the total', () => {
    const total = 1000;
    const parts = [unitShare(total, 0, 1, 3), unitShare(total, 1, 1, 3), unitShare(total, 2, 1, 3)];
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(unitShare(total, 0, 2, 3) + unitShare(total, 2, 1, 3)).toBe(1000);
  });

  it('credits part of a line in proportion, adding up exactly', () => {
    const cn = buildCreditNote({ invoiceLines: [line()], returned: [{ orderItemId: 'I1', qty: 1, creditedBefore: 0 }], sellerFault: false, shippingCreditedBefore: false });
    expect(cn.lines).toHaveLength(1);
    expect(cn.totalCents).toBe(99667);
    const l = cn.lines[0];
    expect(l.taxableCents + l.cgstCents + l.sgstCents).toBe(l.totalCents);
  });

  it('two partial returns credit exactly the invoice line', () => {
    const a = buildCreditNote({ invoiceLines: [line()], returned: [{ orderItemId: 'I1', qty: 2, creditedBefore: 0 }], sellerFault: false, shippingCreditedBefore: false });
    const b = buildCreditNote({ invoiceLines: [line()], returned: [{ orderItemId: 'I1', qty: 1, creditedBefore: 2 }], sellerFault: false, shippingCreditedBefore: false });
    expect(a.totalCents + b.totalCents).toBe(299000);
    expect(a.cgstCents + b.cgstCents).toBe(7119);
    expect(a.taxableCents + b.taxableCents).toBe(299000 - 2 * 7119);
  });

  it('refuses to credit more than invoiced', () => {
    expect(() =>
      buildCreditNote({ invoiceLines: [line()], returned: [{ orderItemId: 'I1', qty: 2, creditedBefore: 2 }], sellerFault: false, shippingCreditedBefore: false }),
    ).toThrow(/More units/);
  });

  it('credits delivery only for a seller-fault return of the whole parcel', () => {
    const ship = line({ id: 'S', kind: 'SHIPPING', orderItemId: null, quantity: 1, discountCents: 0, cgstCents: 238, sgstCents: 238, totalCents: 5000 });
    const all = [{ orderItemId: 'I1', qty: 3, creditedBefore: 0 }];
    expect(buildCreditNote({ invoiceLines: [line(), ship], returned: all, sellerFault: true, shippingCreditedBefore: false })).toMatchObject({ shippingCredited: true, totalCents: 304000 });
    expect(buildCreditNote({ invoiceLines: [line(), ship], returned: all, sellerFault: false, shippingCreditedBefore: false }).shippingCredited).toBe(false);
    expect(
      buildCreditNote({ invoiceLines: [line(), ship], returned: [{ orderItemId: 'I1', qty: 2, creditedBefore: 0 }], sellerFault: true, shippingCreditedBefore: false }).shippingCredited,
    ).toBe(false);
    expect(buildCreditNote({ invoiceLines: [line(), ship], returned: all, sellerFault: true, shippingCreditedBefore: true }).shippingCredited).toBe(false);
  });

  it('refund without an invoice is the paid share of the line', () => {
    expect(refundWithoutInvoice({ quantity: 3, lineTotalCents: 300000, discountCents: 1000 }, 0, 3)).toBe(299000);
    expect(refundWithoutInvoice({ quantity: 3, lineTotalCents: 300000, discountCents: 1000 }, 0, 1)).toBe(99667);
  });

  it('document numbers', () => {
    expect(documentNumber('RET', new Date('2027-01-02T00:00:00Z'), () => 0)).toBe('RET-20270102-AAAAAAA');
  });
});
