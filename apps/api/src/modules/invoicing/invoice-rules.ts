/**
 * Pure rules for GST tax invoices (FR-INVC-001). No database access here.
 *
 * Owner decisions 2027-01-01:
 * - numbers KE/26-27/00001 (restart every 1 April), credit notes KE/CN/26-27/001;
 * - one invoice per parcel, issued at dispatch;
 * - a product without a GST slab does not block invoicing: the line uses the provisional rate
 *   and the invoice carries a warning (set the slab on the product; a correction needs a credit note);
 * - delivery charges are part of a composite supply: taxed at the rate of the parcel's
 *   highest-value item (CGST Act s.8(a)); to be confirmed by the business's tax professional.
 */
import { lineTax, TaxComponents } from '../taxation/gst-engine';
import { PROVISIONAL_GST_RATE_BPS } from '../taxation/gst-inclusive';
import { stateName, usesUtgst } from '../taxation/gst-states';
import type { InvoiceLineKind, InvoiceParty, InvoiceRateBasis, InvoiceSeller } from '../../database/entities/invoice.entity';

// ---------------------------------------------------------------- numbering

const IST_OFFSET_MS = 330 * 60_000;

/** Indian financial year (1 April to 31 March, India time) as "26-27". */
export function financialYear(at: Date): string {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const start = ist.getUTCMonth() >= 3 ? y : y - 1;
  const two = (n: number) => String(n % 100).padStart(2, '0');
  return `${two(start)}-${two(start + 1)}`;
}

export const INVOICE_PREFIX_RULE = /^[A-Z0-9]{1,6}$/;

/** KE/26-27/00001. Rule 46(b): at most 16 characters, unique in the financial year. */
export function invoiceNumber(prefix: string, fy: string, n: number): string {
  const s = `${prefix}/${fy}/${String(n).padStart(5, '0')}`;
  if (s.length > 16) throw new Error(`Invoice number ${s} is longer than 16 characters`);
  return s;
}

/** KE/CN/26-27/001 (used by credit notes, Phase 8). */
export function creditNoteNumber(prefix: string, fy: string, n: number): string {
  const s = `${prefix}/CN/${fy}/${String(n).padStart(3, '0')}`;
  if (s.length > 16) throw new Error(`Credit note number ${s} is longer than 16 characters`);
  return s;
}

// ---------------------------------------------------------------- lines and tax

export interface InvoiceGoodsInput {
  orderItemId: string;
  description: string;
  sku: string | null;
  hsnCode: string | null;
  quantity: number;
  /** Listed price per unit, GST included. */
  unitPriceCents: number;
  /** Item discount plus its share of order discounts. */
  discountCents: number;
  /** The product's current GST slab (the admin may have set it after the order). */
  productSlabBps: number | null;
  /** Slab charged at checkout, when it was a real slab. */
  orderSlabBps: number | null;
}

export interface BuiltLine extends Omit<TaxComponents, 'taxPaise'> {
  lineNo: number;
  kind: InvoiceLineKind;
  orderItemId: string | null;
  description: string;
  sku: string | null;
  hsnCode: string | null;
  quantity: number;
  unitPriceCents: number;
  discountCents: number;
  rateBps: number;
  rateBasis: InvoiceRateBasis;
}

export interface BuiltInvoice {
  lines: BuiltLine[];
  intraState: boolean;
  taxableCents: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  cessCents: number;
  totalCents: number;
  warnings: string[];
}

const VALID_SLABS = [0, 500, 1200, 1800, 2800];

function taxed(amount: number, rateBps: number, intraState: boolean, placeOfSupply: string) {
  return lineTax(
    amount,
    { classification: rateBps === 0 ? 'NIL_RATED' : 'TAXABLE', rateBps, cessBps: 0 },
    { inclusive: true, split: { intraState, utgst: intraState && usesUtgst(placeOfSupply) } },
  );
}

/**
 * Builds the invoice lines of one parcel from what the customer paid. Prices include GST
 * (decision B2), so each line's taxable value is worked out backwards and the total equals the
 * amount paid, paisa for paisa.
 */
export function buildInvoice(input: {
  items: InvoiceGoodsInput[];
  shippingCents: number;
  supplierStateCode: string;
  placeOfSupplyCode: string;
  isB2b: boolean;
}): BuiltInvoice {
  if (!input.items.length) throw new Error('A parcel invoice needs at least one item');
  const intraState = input.supplierStateCode === input.placeOfSupplyCode;
  const warnings: string[] = [];
  const lines: BuiltLine[] = [];

  let main: { amount: number; rateBps: number; hsn: string | null } | null = null;
  input.items.forEach((it, i) => {
    const amount = it.quantity * it.unitPriceCents - it.discountCents;
    if (!Number.isInteger(amount) || amount < 0) throw new Error(`Line ${it.sku ?? i + 1} has a negative amount`);
    let rateBps: number;
    let basis: InvoiceRateBasis;
    if (it.productSlabBps != null && VALID_SLABS.includes(it.productSlabBps)) {
      rateBps = it.productSlabBps;
      basis = 'PRODUCT_SLAB';
    } else if (it.orderSlabBps != null && VALID_SLABS.includes(it.orderSlabBps)) {
      rateBps = it.orderSlabBps;
      basis = 'PRODUCT_SLAB';
    } else {
      rateBps = PROVISIONAL_GST_RATE_BPS;
      basis = 'PROVISIONAL';
      warnings.push(`${it.sku ?? it.description}: no GST slab on the product, so the provisional ${rateBps / 100}% was used. Set the slab on the product; correcting this invoice needs a credit note.`);
    }
    if (!it.hsnCode) {
      warnings.push(`${it.sku ?? it.description}: no HSN code${input.isB2b ? ' (required on B2B invoices)' : ''}.`);
    }
    const t = taxed(amount, rateBps, intraState, input.placeOfSupplyCode);
    lines.push({
      lineNo: i + 1,
      kind: 'GOODS',
      orderItemId: it.orderItemId,
      description: it.description,
      sku: it.sku,
      hsnCode: it.hsnCode,
      quantity: it.quantity,
      unitPriceCents: it.unitPriceCents,
      discountCents: it.discountCents,
      rateBps,
      rateBasis: basis,
      taxablePaise: t.taxablePaise,
      cgstPaise: t.cgstPaise,
      sgstPaise: t.sgstPaise,
      utgstPaise: t.utgstPaise,
      igstPaise: t.igstPaise,
      cessPaise: t.cessPaise,
      totalPaise: t.totalPaise,
    });
    if (!main || amount > main.amount) main = { amount, rateBps, hsn: it.hsnCode };
  });

  if (input.shippingCents > 0) {
    const m = main!;
    const t = taxed(input.shippingCents, m.rateBps, intraState, input.placeOfSupplyCode);
    lines.push({
      lineNo: lines.length + 1,
      kind: 'SHIPPING',
      orderItemId: null,
      description: 'Delivery charges (part of the supply of goods)',
      sku: null,
      hsnCode: m.hsn,
      quantity: 1,
      unitPriceCents: input.shippingCents,
      discountCents: 0,
      rateBps: m.rateBps,
      rateBasis: 'COMPOSITE',
      taxablePaise: t.taxablePaise,
      cgstPaise: t.cgstPaise,
      sgstPaise: t.sgstPaise,
      utgstPaise: t.utgstPaise,
      igstPaise: t.igstPaise,
      cessPaise: t.cessPaise,
      totalPaise: t.totalPaise,
    });
  }

  const sum = (k: keyof Pick<BuiltLine, 'taxablePaise' | 'cgstPaise' | 'sgstPaise' | 'utgstPaise' | 'igstPaise' | 'cessPaise' | 'totalPaise'>) =>
    lines.reduce((s, l) => s + l[k], 0);
  return {
    lines,
    intraState,
    taxableCents: sum('taxablePaise'),
    cgstCents: sum('cgstPaise'),
    sgstCents: sum('sgstPaise'),
    utgstCents: sum('utgstPaise'),
    igstCents: sum('igstPaise'),
    cessCents: sum('cessPaise'),
    totalCents: sum('totalPaise'),
    warnings,
  };
}

// ---------------------------------------------------------------- amount in words

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function belowHundred(n: number): string {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

function belowThousand(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  return [h ? `${ONES[h]} Hundred` : '', r ? belowHundred(r) : ''].filter(Boolean).join(' ');
}

/** Indian system: 1,23,45,678 → One Crore Twenty-Three Lakh Forty-Five Thousand Six Hundred Seventy-Eight. */
export function rupeesInWords(n: number): string {
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${rupeesInWords(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  return parts.join(' ');
}

/** 123450 paise → "Rupees One Thousand Two Hundred Thirty-Four and Fifty Paise Only". */
export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  return `Rupees ${rupeesInWords(rupees)}${p ? ` and ${belowHundred(p)} Paise` : ''} Only`;
}

/** 123450 → "1,234.50" (Indian digit grouping). */
export function formatRupees(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const r = String(Math.floor(abs / 100));
  const last3 = r.slice(-3);
  const rest = r.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${rest ? `${rest},` : ''}${last3}.${String(abs % 100).padStart(2, '0')}`;
}

export const rateLabel = (bps: number) => `${(bps / 100).toFixed(bps % 100 ? 2 : 0).replace(/\.?0+$/, '')}%`;

export function stateLabel(code: string | null): string {
  if (!code) return '—';
  return `${stateName(code) ?? 'Unknown'} (${code})`;
}

/** Footer lines: the owner's text, then always the jurisdiction line. */
export function footerLines(footer: string | null, jurisdiction: string | null): string[] {
  const lines = (footer ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) lines.push('Thank you for shopping with us. Returns and refunds are subject to our returns policy.');
  if (jurisdiction) lines.push(`Subject to ${jurisdiction} jurisdiction.`);
  lines.push('E. & O.E.');
  return lines;
}

// ---------------------------------------------------------------- e-invoice (INV-01 schema 1.1)

export interface EInvoiceSource {
  invoiceNumber: string;
  invoiceDate: Date;
  /** INV (default) or CRN for a credit note, which must name the invoice it reverses. */
  docType?: 'INV' | 'CRN';
  precedingDoc?: { number: string; date: Date };
  seller: InvoiceSeller;
  billTo: InvoiceParty;
  shipTo: InvoiceParty;
  placeOfSupplyCode: string;
  intraState: boolean;
  lines: Array<{
    lineNo: number;
    kind: InvoiceLineKind;
    description: string;
    hsnCode: string | null;
    quantity: number;
    taxableCents: number;
    rateBps: number;
    cgstCents: number;
    sgstCents: number;
    utgstCents: number;
    igstCents: number;
    cessCents: number;
    totalCents: number;
  }>;
  taxableCents: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  cessCents: number;
  totalCents: number;
}

const rs = (paise: number) => Math.round(paise) / 100;
const istDate = (d: Date) => {
  const x = new Date(d.getTime() + IST_OFFSET_MS);
  return `${String(x.getUTCDate()).padStart(2, '0')}/${String(x.getUTCMonth() + 1).padStart(2, '0')}/${x.getUTCFullYear()}`;
};
const cut = (s: string | null | undefined, max: number) => (s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/**
 * The e-invoice JSON for one B2B invoice, in the government's INV-01 schema (version 1.1), for
 * upload to the e-invoice portal (IRP). Returns the problems that would make the IRP refuse it.
 * Not sent anywhere by this code: no IRP or GSP connection is built.
 */
export function eInvoiceJson(src: EInvoiceSource): { json: Record<string, unknown>; problems: string[] } {
  const problems: string[] = [];
  const buyerGstin = src.billTo.gstin;
  if (!buyerGstin) problems.push('Not a B2B invoice: e-invoices are only for buyers with a GSTIN.');
  for (const l of src.lines) if (!l.hsnCode || !/^\d{4,8}$/.test(l.hsnCode)) problems.push(`Line ${l.lineNo}: HSN code missing or not 4-8 digits.`);
  const pin = (p: string | null | undefined, who: string) => {
    if (!p || !/^[1-9]\d{5}$/.test(p)) problems.push(`${who}: PIN code must be 6 digits.`);
    return Number(p ?? 0);
  };
  const buyerState = buyerGstin ? buyerGstin.slice(0, 2) : null;
  if (buyerState && src.billTo.stateCode && buyerState !== src.billTo.stateCode) {
    problems.push(
      `The buyer's GSTIN is registered in state ${buyerState} but the billing address is in ${src.billTo.stateCode}. ` +
        `Put the buyer's registered address in BuyerDtls before uploading.`,
    );
  }

  // Taxable value per unit (prices include GST, so the pre-tax unit price is derived).
  const items = src.lines.map((l) => ({
    SlNo: String(l.lineNo),
    PrdDesc: cut(l.description, 300),
    IsServc: 'N',
    HsnCd: l.hsnCode ?? '',
    Qty: l.quantity,
    Unit: 'NOS',
    UnitPrice: Math.round((l.taxableCents / l.quantity) * 1000) / 100_000,
    TotAmt: rs(l.taxableCents),
    Discount: 0,
    AssAmt: rs(l.taxableCents),
    GstRt: l.rateBps / 100,
    IgstAmt: rs(l.igstCents),
    CgstAmt: rs(l.cgstCents),
    SgstAmt: rs(l.sgstCents + l.utgstCents),
    CesRt: 0,
    CesAmt: rs(l.cessCents),
    CesNonAdvlAmt: 0,
    StateCesRt: 0,
    StateCesAmt: 0,
    StateCesNonAdvlAmt: 0,
    OthChrg: 0,
    TotItemVal: rs(l.totalCents),
  }));

  const sameAsBuyer =
    src.shipTo.line1 === src.billTo.line1 && src.shipTo.pincode === src.billTo.pincode && src.shipTo.name === src.billTo.name;

  const json: Record<string, unknown> = {
    Version: '1.1',
    TranDtls: { TaxSch: 'GST', SupTyp: 'B2B', RegRev: 'N', IgstOnIntra: 'N' },
    DocDtls: { Typ: src.docType ?? 'INV', No: src.invoiceNumber, Dt: istDate(src.invoiceDate) },
    ...(src.precedingDoc ? { RefDtls: { PrecDocDtls: [{ InvNo: src.precedingDoc.number, InvDt: istDate(src.precedingDoc.date) }] } } : {}),
    SellerDtls: {
      Gstin: src.seller.gstin,
      LglNm: cut(src.seller.legalName, 100),
      TrdNm: cut(src.seller.name, 100),
      Addr1: cut(src.seller.address, 100),
      Loc: cut(src.seller.city, 50),
      Pin: pin(src.seller.pincode, 'Seller'),
      Stcd: src.seller.stateCode,
      ...(src.seller.phone ? { Ph: src.seller.phone.replace(/\D/g, '').slice(-12) } : {}),
      ...(src.seller.email ? { Em: cut(src.seller.email, 100) } : {}),
    },
    BuyerDtls: {
      Gstin: buyerGstin ?? '',
      LglNm: cut(src.billTo.name, 100),
      Pos: src.placeOfSupplyCode,
      Addr1: cut(src.billTo.line1, 100),
      ...(src.billTo.line2 ? { Addr2: cut(src.billTo.line2, 100) } : {}),
      Loc: cut(src.billTo.city, 50),
      Pin: pin(src.billTo.pincode, 'Buyer'),
      Stcd: buyerState ?? src.billTo.stateCode ?? '',
    },
    ...(sameAsBuyer
      ? {}
      : {
          ShipDtls: {
            LglNm: cut(src.shipTo.name, 100),
            Addr1: cut(src.shipTo.line1, 100),
            Loc: cut(src.shipTo.city, 50),
            Pin: pin(src.shipTo.pincode, 'Ship-to'),
            Stcd: src.shipTo.stateCode ?? '',
          },
        }),
    ItemList: items,
    ValDtls: {
      AssVal: rs(src.taxableCents),
      CgstVal: rs(src.cgstCents),
      SgstVal: rs(src.sgstCents + src.utgstCents),
      IgstVal: rs(src.igstCents),
      CesVal: rs(src.cessCents),
      StCesVal: 0,
      Discount: 0,
      OthChrg: 0,
      RndOffAmt: 0,
      TotInvVal: rs(src.totalCents),
    },
  };
  return { json, problems };
}

/**
 * Reads the IRP's answer when an admin pastes it: either the full response JSON (Irn, AckNo,
 * AckDt, SignedQRCode) or the four values separately.
 */
export function parseIrpResponse(input: {
  response?: string;
  irn?: string;
  ackNo?: string;
  ackDate?: string;
  signedQrCode?: string;
}): { irn: string; ackNo: string; ackDate: Date; signedQr: string } {
  let irn = input.irn?.trim();
  let ackNo = input.ackNo?.trim();
  let ackDate = input.ackDate?.trim();
  let signedQr = input.signedQrCode?.trim();
  if (input.response?.trim()) {
    let r: Record<string, unknown>;
    try {
      r = JSON.parse(input.response);
    } catch {
      throw new Error('The pasted response is not valid JSON');
    }
    const d = (r.Data && typeof r.Data === 'object' ? r.Data : (r.data && typeof r.data === 'object' ? r.data : r)) as Record<string, unknown>;
    irn = String(d.Irn ?? irn ?? '').trim();
    ackNo = String(d.AckNo ?? ackNo ?? '').trim();
    ackDate = String(d.AckDt ?? ackDate ?? '').trim();
    signedQr = String(d.SignedQRCode ?? signedQr ?? '').trim();
  }
  if (!irn || !/^[0-9a-f]{64}$/i.test(irn)) throw new Error('The IRN must be 64 hexadecimal characters');
  if (!ackNo || !/^\d{10,20}$/.test(ackNo)) throw new Error('The acknowledgement number must be 10-20 digits');
  if (!signedQr || signedQr.split('.').length !== 3) throw new Error('The signed QR code must be the JWT from the IRP (three parts separated by dots)');
  // IRP dates look like "2027-01-05 14:23:00" (India time).
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(ackDate ?? '');
  if (!m) throw new Error('The acknowledgement date must look like 2027-01-05 14:23:00');
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] ?? 0)) - IST_OFFSET_MS);
  return { irn: irn.toLowerCase(), ackNo, ackDate: date, signedQr };
}
