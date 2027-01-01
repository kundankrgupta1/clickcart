import {
  amountInWords,
  buildInvoice,
  creditNoteNumber,
  eInvoiceJson,
  financialYear,
  footerLines,
  formatRupees,
  invoiceNumber,
  InvoiceGoodsInput,
  parseIrpResponse,
  rupeesInWords,
} from './invoice-rules';

const item = (over: Partial<InvoiceGoodsInput> = {}): InvoiceGoodsInput => ({
  orderItemId: 'oi-1',
  description: 'Cotton Kurta (Size: M)',
  sku: 'KUR-M',
  hsnCode: '6211',
  quantity: 2,
  unitPriceCents: 105_000,
  discountCents: 0,
  productSlabBps: 500,
  orderSlabBps: 500,
  ...over,
});

describe('invoice numbering', () => {
  it('uses the Indian financial year in India time', () => {
    expect(financialYear(new Date('2027-01-01T10:00:00Z'))).toBe('26-27');
    expect(financialYear(new Date('2027-03-31T18:29:59Z'))).toBe('26-27'); // 23:59:59 IST on 31 March
    expect(financialYear(new Date('2027-03-31T18:30:00Z'))).toBe('27-28'); // 00:00 IST on 1 April
    expect(financialYear(new Date('2099-06-01T00:00:00Z'))).toBe('99-00');
  });

  it('formats the owner-approved series within 16 characters', () => {
    expect(invoiceNumber('KE', '26-27', 1)).toBe('KE/26-27/00001');
    expect(invoiceNumber('KE', '26-27', 123456)).toBe('KE/26-27/123456');
    expect(creditNoteNumber('KE', '26-27', 7)).toBe('KE/CN/26-27/007');
    expect(() => invoiceNumber('ABCDEF', '26-27', 1234567)).toThrow(/16 characters/);
  });
});

describe('buildInvoice', () => {
  it('intra-state: splits CGST and SGST and keeps the paid total exactly', () => {
    const inv = buildInvoice({ items: [item()], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '10', isB2b: false });
    expect(inv.intraState).toBe(true);
    expect(inv.totalCents).toBe(210_000);
    expect(inv.taxableCents).toBe(200_000);
    expect(inv.cgstCents + inv.sgstCents).toBe(10_000);
    expect(inv.igstCents).toBe(0);
    expect(inv.warnings).toEqual([]);
  });

  it('inter-state: IGST only', () => {
    const inv = buildInvoice({ items: [item()], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '07', isB2b: false });
    expect(inv.intraState).toBe(false);
    expect(inv.igstCents).toBe(10_000);
    expect(inv.cgstCents + inv.sgstCents).toBe(0);
  });

  it('union territory without legislature: UTGST instead of SGST', () => {
    const inv = buildInvoice({ items: [item()], shippingCents: 0, supplierStateCode: '04', placeOfSupplyCode: '04', isB2b: false });
    expect(inv.utgstCents).toBeGreaterThan(0);
    expect(inv.sgstCents).toBe(0);
  });

  it('discounts come off before tax is worked out', () => {
    const inv = buildInvoice({ items: [item({ discountCents: 10_500 })], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '10', isB2b: false });
    expect(inv.totalCents).toBe(199_500);
    expect(inv.taxableCents).toBe(190_000);
  });

  it('uses the product slab set after the order', () => {
    const inv = buildInvoice({ items: [item({ productSlabBps: 1800, orderSlabBps: null })], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '10', isB2b: false });
    expect(inv.lines[0]).toMatchObject({ rateBps: 1800, rateBasis: 'PRODUCT_SLAB' });
    expect(inv.warnings).toEqual([]);
  });

  it('a product without a slab is not blocked: provisional 18% with a warning', () => {
    const inv = buildInvoice({ items: [item({ productSlabBps: null, orderSlabBps: null })], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '10', isB2b: false });
    expect(inv.lines[0]).toMatchObject({ rateBps: 1800, rateBasis: 'PROVISIONAL' });
    expect(inv.warnings[0]).toMatch(/no GST slab/);
  });

  it('delivery is taxed at the rate of the highest-value item (composite supply)', () => {
    const inv = buildInvoice({
      items: [item({ unitPriceCents: 50_000, quantity: 1, productSlabBps: 1800, hsnCode: '8517' }), item({ orderItemId: 'oi-2', sku: 'KUR-L', unitPriceCents: 105_000, quantity: 1, productSlabBps: 500 })],
      shippingCents: 10_500,
      supplierStateCode: '10',
      placeOfSupplyCode: '10',
      isB2b: false,
    });
    const ship = inv.lines[2];
    expect(ship).toMatchObject({ kind: 'SHIPPING', rateBps: 500, rateBasis: 'COMPOSITE', hsnCode: '6211', totalPaise: 10_500 });
    expect(inv.totalCents).toBe(50_000 + 105_000 + 10_500);
    expect(inv.lines.map((l) => l.lineNo)).toEqual([1, 2, 3]);
  });

  it('0% slab: nil-rated, no tax', () => {
    const inv = buildInvoice({ items: [item({ productSlabBps: 0, hsnCode: '4901' })], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '27', isB2b: false });
    expect(inv.taxableCents).toBe(210_000);
    expect(inv.igstCents).toBe(0);
  });

  it('warns about a missing HSN, more strongly on B2B', () => {
    const inv = buildInvoice({ items: [item({ hsnCode: null })], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '10', isB2b: true });
    expect(inv.warnings[0]).toMatch(/required on B2B/);
  });

  it('refuses a negative line', () => {
    expect(() => buildInvoice({ items: [item({ discountCents: 999_999 })], shippingCents: 0, supplierStateCode: '10', placeOfSupplyCode: '10', isB2b: false })).toThrow();
  });
});

describe('amounts', () => {
  it('writes rupees in the Indian system', () => {
    expect(rupeesInWords(0)).toBe('Zero');
    expect(rupeesInWords(15)).toBe('Fifteen');
    expect(rupeesInWords(1234)).toBe('One Thousand Two Hundred Thirty-Four');
    expect(rupeesInWords(12_34_56_789)).toBe('Twelve Crore Thirty-Four Lakh Fifty-Six Thousand Seven Hundred Eighty-Nine');
    expect(amountInWords(123_450)).toBe('Rupees One Thousand Two Hundred Thirty-Four and Fifty Paise Only');
    expect(amountInWords(100_000)).toBe('Rupees One Thousand Only');
  });

  it('groups digits the Indian way', () => {
    expect(formatRupees(123_456_789)).toBe('12,34,567.89');
    expect(formatRupees(5)).toBe('0.05');
    expect(formatRupees(100_000)).toBe('1,000.00');
  });

  it('always ends the footer with the jurisdiction', () => {
    expect(footerLines(null, 'Gopalganj')).toEqual([
      'Thank you for shopping with us. Returns and refunds are subject to our returns policy.',
      'Subject to Gopalganj jurisdiction.',
      'E. & O.E.',
    ]);
    expect(footerLines('Line one\n\nLine two', null)).toEqual(['Line one', 'Line two', 'E. & O.E.']);
  });
});

describe('e-invoice JSON', () => {
  const base = {
    invoiceNumber: 'KE/26-27/00001',
    invoiceDate: new Date('2027-01-05T08:00:00Z'),
    seller: {
      name: 'Khushbu Enterprises',
      legalName: 'Manish Kumar',
      gstin: '10KAKPK7555Q1ZX',
      address: 'Nai Bazar, Manjha, Gopalganj',
      city: 'Gopalganj',
      pincode: '841427',
      stateCode: '10',
      stateName: 'Bihar',
      email: null,
      phone: null,
      website: null,
    },
    billTo: { name: 'Sharma Traders', gstin: '10AABCU9603R1ZX', line1: 'Main Road', line2: null, city: 'Patna', state: 'Bihar', stateCode: '10', pincode: '800001', phone: null },
    placeOfSupplyCode: '10',
    intraState: true,
    lines: [
      { lineNo: 1, kind: 'GOODS' as const, description: 'Kurta', hsnCode: '6211', quantity: 2, taxableCents: 200_000, rateBps: 500, cgstCents: 5000, sgstCents: 5000, utgstCents: 0, igstCents: 0, cessCents: 0, totalCents: 210_000 },
    ],
    taxableCents: 200_000,
    cgstCents: 5000,
    sgstCents: 5000,
    utgstCents: 0,
    igstCents: 0,
    cessCents: 0,
    totalCents: 210_000,
  };

  it('builds INV-01 1.1 with the legal name and rupee amounts', () => {
    const { json, problems } = eInvoiceJson({ ...base, shipTo: base.billTo });
    expect(problems).toEqual([]);
    expect(json).toMatchObject({
      Version: '1.1',
      TranDtls: { SupTyp: 'B2B', RegRev: 'N' },
      DocDtls: { Typ: 'INV', No: 'KE/26-27/00001', Dt: '05/01/2027' },
      SellerDtls: { Gstin: '10KAKPK7555Q1ZX', LglNm: 'Manish Kumar', TrdNm: 'Khushbu Enterprises', Pin: 841427, Stcd: '10' },
      BuyerDtls: { Gstin: '10AABCU9603R1ZX', Pos: '10', Stcd: '10' },
      ValDtls: { AssVal: 2000, CgstVal: 50, SgstVal: 50, IgstVal: 0, TotInvVal: 2100 },
    });
    expect((json.ItemList as Array<Record<string, unknown>>)[0]).toMatchObject({ HsnCd: '6211', Qty: 2, UnitPrice: 1000, AssAmt: 2000, GstRt: 5, TotItemVal: 2100 });
    expect(json).not.toHaveProperty('ShipDtls');
  });

  it('lists what the IRP would refuse', () => {
    const { problems } = eInvoiceJson({
      ...base,
      billTo: { ...base.billTo, gstin: '27AABCU9603R1ZX' },
      shipTo: { ...base.billTo, line1: 'Elsewhere' },
      lines: [{ ...base.lines[0], hsnCode: null }],
    });
    expect(problems.join(' ')).toMatch(/HSN/);
    expect(problems.join(' ')).toMatch(/registered in state 27/);
  });
});

describe('parseIrpResponse', () => {
  const irn = 'a'.repeat(64);
  const qr = 'eyJhbGciOiJSUzI1NiJ9.eyJkYXRhIjoieCJ9.c2ln';

  it('reads a pasted IRP response', () => {
    const r = parseIrpResponse({ response: JSON.stringify({ Irn: irn, AckNo: 112010000000001, AckDt: '2027-01-05 14:23:00', SignedQRCode: qr }) });
    expect(r.irn).toBe(irn);
    expect(r.ackNo).toBe('112010000000001');
    expect(r.ackDate.toISOString()).toBe('2027-01-05T08:53:00.000Z');
  });

  it('reads the response wrapped in Data, or separate fields', () => {
    expect(parseIrpResponse({ response: JSON.stringify({ Status: 1, Data: { Irn: irn, AckNo: '112010000000001', AckDt: '2027-01-05 14:23:00', SignedQRCode: qr } }) }).irn).toBe(irn);
    expect(parseIrpResponse({ irn, ackNo: '112010000000001', ackDate: '2027-01-05 14:23', signedQrCode: qr }).signedQr).toBe(qr);
  });

  it('refuses malformed values', () => {
    expect(() => parseIrpResponse({ irn: 'short', ackNo: '1', ackDate: 'x', signedQrCode: qr })).toThrow(/IRN/);
    expect(() => parseIrpResponse({ irn, ackNo: '112010000000001', ackDate: '2027-01-05 14:23', signedQrCode: 'not-a-jwt' })).toThrow(/signed QR/);
    expect(() => parseIrpResponse({ response: '{bad' })).toThrow(/not valid JSON/);
  });
});
