import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';
import type { Invoice, InvoiceLine, InvoiceParty } from '../../database/entities';
import { amountInWords, formatRupees, rateLabel, stateLabel } from './invoice-rules';

export interface InvoicePdfOptions {
  /** Footer lines (the jurisdiction line included). */
  footer: string[];
  signature: { data: Buffer; mime: string } | null;
  /** "ORIGINAL FOR RECIPIENT", "DUPLICATE FOR TRANSPORTER", ... */
  copyLabel?: string;
  /** Credit notes print with their own title and labels, and the invoice they reverse. */
  document?: { title: string; numberLabel: string; dateLabel: string; extraMeta?: [string, string][] };
}

const INK = '#0f172a';
const MUTED = '#475569';
const LINE = '#cbd5e1';
const FILL = '#f1f5f9';

const istDateTime = (d: Date, withTime = false) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(new Date(d));

/**
 * Renders a stored invoice as an A4 PDF. Everything comes from the invoice as issued; only the
 * signature image and footer are passed in. Built-in fonts only (no rupee glyph), so amounts
 * are in "Rs.".
 */
export async function renderInvoicePdf(inv: Invoice, lines: InvoiceLine[], opts: InvoicePdfOptions): Promise<Buffer> {
  const qr = inv.irnStatus === 'REGISTERED' && inv.irnSignedQr ? await QRCode.toBuffer(inv.irnSignedQr, { errorCorrectionLevel: 'M', margin: 1, width: 300 }) : null;

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36, info: { Title: `${opts.document?.title ?? 'Tax Invoice'} ${inv.invoiceNumber}`, Author: inv.seller.name } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const L = doc.page.margins.left;
    const R = doc.page.width - doc.page.margins.right;
    const W = R - L;
    const bottom = () => doc.page.height - doc.page.margins.bottom;

    // ---------------------------------------------------------------- header
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(15).text(inv.seller.name, L, 36, { width: W * 0.62 });
    doc.font('Helvetica').fontSize(8.5).fillColor(MUTED);
    doc.text(inv.seller.address, { width: W * 0.62 });
    doc.fillColor(INK).font('Helvetica-Bold').text(`GSTIN: ${inv.seller.gstin}`, { continued: true }).font('Helvetica').fillColor(MUTED).text(`   State: ${inv.seller.stateName} (${inv.seller.stateCode})`);
    const contact = [inv.seller.email, inv.seller.phone, inv.seller.website].filter(Boolean).join('  |  ');
    if (contact) doc.text(contact, { width: W * 0.62 });
    const headerBottom = doc.y;

    doc.font('Helvetica-Bold').fontSize(16).fillColor(INK).text((opts.document?.title ?? 'Tax Invoice').toUpperCase(), L + W * 0.62, 36, { width: W * 0.38, align: 'right' });
    doc.font('Helvetica').fontSize(8).fillColor(MUTED).text(opts.copyLabel ?? 'ORIGINAL FOR RECIPIENT', { width: W * 0.38, align: 'right' });
    if (inv.status === 'CANCELLED') doc.font('Helvetica-Bold').fillColor('#b91c1c').text('CANCELLED', { width: W * 0.38, align: 'right' });

    let y = Math.max(headerBottom, doc.y) + 10;
    doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.8).stroke();
    y += 8;

    // ---------------------------------------------------------------- meta
    const meta: [string, string][] = [
      [opts.document?.numberLabel ?? 'Invoice No.', inv.invoiceNumber],
      [opts.document?.dateLabel ?? 'Invoice Date', istDateTime(inv.invoiceDate)],
      ...(opts.document?.extraMeta ?? []),
      ['Order No.', inv.orderNumber],
      ['Order Date', istDateTime(inv.orderDate)],
      ['Place of Supply', stateLabel(inv.placeOfSupplyCode)],
      ['Reverse Charge', inv.reverseCharge ? 'Yes' : 'No'],
    ];
    if (inv.courierName || inv.awbNumber) meta.push(['Courier / AWB', [inv.courierName, inv.awbNumber].filter(Boolean).join(' / ')]);
    const colW = W / 3;
    meta.forEach(([k, v], i) => {
      const x = L + (i % 3) * colW;
      const yy = y + Math.floor(i / 3) * 24;
      doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(k.toUpperCase(), x, yy, { width: colW - 8 });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(v, x, yy + 9, { width: colW - 8 });
    });
    y += Math.ceil(meta.length / 3) * 24 + 6;

    // ---------------------------------------------------------------- parties
    const party = (title: string, p: InvoiceParty, x: number, w: number) => {
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(MUTED).text(title, x, y, { width: w });
      doc.font('Helvetica-Bold').fontSize(9).fillColor(INK).text(p.name, { width: w });
      doc.font('Helvetica').fontSize(8.5).fillColor(INK);
      if (p.gstin) doc.text(`GSTIN: ${p.gstin}`, { width: w });
      doc.fillColor(MUTED).text([p.line1, p.line2].filter(Boolean).join(', '), { width: w });
      doc.text(`${p.city} - ${p.pincode}`, { width: w });
      doc.text(`${p.state}${p.stateCode ? ` (State code ${p.stateCode})` : ''}`, { width: w });
      if (p.phone) doc.text(`Phone: ${p.phone}`, { width: w });
      return doc.y;
    };
    doc.rect(L, y - 4, W, 0.1).fill(LINE);
    const yBill = party(inv.isB2b ? 'BILL TO (BUSINESS BUYER)' : 'BILL TO', inv.billTo, L, W / 2 - 10);
    const yShip = party('SHIP TO', inv.shipTo, L + W / 2, W / 2);
    y = Math.max(yBill, yShip) + 10;

    // ---------------------------------------------------------------- lines
    const intra = inv.intraState;
    const utgst = lines.some((l) => l.utgstCents > 0);
    const cols: { key: string; label: string; w: number; align: 'left' | 'right' | 'center' }[] = [
      { key: 'no', label: '#', w: 16, align: 'center' },
      { key: 'desc', label: 'Description', w: 0, align: 'left' },
      { key: 'hsn', label: 'HSN', w: 38, align: 'left' },
      { key: 'qty', label: 'Qty', w: 24, align: 'right' },
      { key: 'price', label: 'Price (incl. GST)', w: 52, align: 'right' },
      { key: 'disc', label: 'Discount', w: 42, align: 'right' },
      { key: 'taxable', label: 'Taxable value', w: 52, align: 'right' },
      { key: 'rate', label: 'GST', w: 28, align: 'right' },
      ...(intra
        ? [
            { key: 'cgst', label: 'CGST', w: 44, align: 'right' as const },
            { key: 'sgst', label: utgst ? 'UTGST' : 'SGST', w: 44, align: 'right' as const },
          ]
        : [{ key: 'igst', label: 'IGST', w: 50, align: 'right' as const }]),
      { key: 'total', label: 'Total', w: 54, align: 'right' },
    ];
    const fixed = cols.reduce((s, c) => s + c.w, 0);
    cols[1].w = W - fixed;

    const drawHead = () => {
      doc.rect(L, y, W, 18).fill(FILL);
      let x = L;
      doc.font('Helvetica-Bold').fontSize(7).fillColor(INK);
      for (const c of cols) {
        doc.text(c.label, x + 2, y + 5, { width: c.w - 4, align: c.align });
        x += c.w;
      }
      y += 20;
    };
    drawHead();

    const half = (l: InvoiceLine) => rateLabel(l.rateBps / 2);
    for (const l of lines) {
      const cells: Record<string, string> = {
        no: String(l.lineNo),
        desc: l.sku ? `${l.description}\nSKU ${l.sku}` : l.description,
        hsn: l.hsnCode ?? '—',
        qty: String(l.quantity),
        price: formatRupees(l.unitPriceCents),
        disc: l.discountCents ? formatRupees(l.discountCents) : '—',
        taxable: formatRupees(l.taxableCents),
        rate: rateLabel(l.rateBps),
        cgst: l.rateBps ? `${formatRupees(l.cgstCents)}\n@${half(l)}` : '—',
        sgst: l.rateBps ? `${formatRupees(l.sgstCents + l.utgstCents)}\n@${half(l)}` : '—',
        igst: l.rateBps ? formatRupees(l.igstCents) : '—',
        total: formatRupees(l.totalCents),
      };
      doc.font('Helvetica').fontSize(7.5);
      const h = Math.max(...cols.map((c) => doc.heightOfString(cells[c.key], { width: c.w - 4 }))) + 8;
      if (y + h > bottom() - 190) {
        doc.addPage();
        y = doc.page.margins.top;
        drawHead();
      }
      let x = L;
      doc.fillColor(INK);
      for (const c of cols) {
        doc.text(cells[c.key], x + 2, y + 4, { width: c.w - 4, align: c.align });
        x += c.w;
      }
      y += h;
      doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.5).stroke();
    }

    // ---------------------------------------------------------------- totals
    y += 8;
    const totals: [string, number][] = [['Taxable value', inv.taxableCents]];
    if (intra) {
      totals.push(['CGST', inv.cgstCents], [utgst ? 'UTGST' : 'SGST', inv.sgstCents + inv.utgstCents]);
    } else {
      totals.push(['IGST', inv.igstCents]);
    }
    if (inv.cessCents) totals.push(['Cess', inv.cessCents]);
    const tx = L + W * 0.6;
    const tw = W * 0.4;
    const yTotalsStart = y;
    for (const [k, v] of totals) {
      doc.font('Helvetica').fontSize(8.5).fillColor(MUTED).text(k, tx, y, { width: tw * 0.55 });
      doc.fillColor(INK).text(`Rs. ${formatRupees(v)}`, tx + tw * 0.55, y, { width: tw * 0.45, align: 'right' });
      y += 13;
    }
    doc.rect(tx, y, tw, 20).fill(FILL);
    doc.font('Helvetica-Bold').fontSize(10).fillColor(INK).text(opts.document ? 'Total credited' : 'Invoice total', tx + 4, y + 5, { width: tw * 0.5 });
    doc.text(`Rs. ${formatRupees(inv.totalCents)}`, tx + tw * 0.5, y + 5, { width: tw * 0.5 - 4, align: 'right' });
    y += 26;

    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text('AMOUNT IN WORDS', L, yTotalsStart, { width: W * 0.56 });
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK).text(amountInWords(inv.totalCents), { width: W * 0.56 });
    doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).moveDown(0.4);
    doc.text('Prices include GST. Tax is worked out from the price paid.', { width: W * 0.56 });
    y = Math.max(y, doc.y) + 10;

    // ---------------------------------------------------------------- IRN and signature
    if (y > bottom() - 150) {
      doc.addPage();
      y = doc.page.margins.top;
    }
    const blockTop = y;
    if (inv.irnStatus === 'REGISTERED' && inv.irn) {
      if (qr) doc.image(qr, L, blockTop, { width: 84, height: 84 });
      const ix = qr ? L + 92 : L;
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(INK).text('E-INVOICE', ix, blockTop, { width: W * 0.55 - 92 });
      doc.font('Helvetica').fontSize(7).fillColor(MUTED);
      doc.text(`IRN: ${inv.irn}`, { width: W * 0.55 - 92 });
      if (inv.irnAckNo) doc.text(`Ack No.: ${inv.irnAckNo}`);
      if (inv.irnAckDate) doc.text(`Ack Date: ${istDateTime(inv.irnAckDate, true)}`);
    } else if (inv.irnStatus === 'PENDING') {
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED).text('E-invoice (IRN) pending registration.', L, blockTop, { width: W * 0.55 });
    }

    const sx = L + W * 0.6;
    const sw = W * 0.4;
    doc.font('Helvetica-Bold').fontSize(8.5).fillColor(INK).text(`For ${inv.seller.name}`, sx, blockTop, { width: sw, align: 'right' });
    let sy = doc.y + 4;
    if (opts.signature) {
      try {
        doc.image(opts.signature.data, sx + sw - 130, sy, { fit: [130, 48], align: 'right' });
        sy += 52;
      } catch {
        opts.signature = null;
      }
    }
    if (!opts.signature) {
      doc.font('Helvetica-Oblique').fontSize(7.5).fillColor(MUTED).text('Computer-generated invoice; no signature required.', sx, sy, { width: sw, align: 'right' });
      sy = doc.y + 18;
    }
    doc.font('Helvetica').fontSize(8).fillColor(INK).text('Authorised Signatory', sx, sy, { width: sw, align: 'right' });
    y = Math.max(doc.y, blockTop + 90) + 14;

    // ---------------------------------------------------------------- footer
    doc.moveTo(L, y).lineTo(R, y).strokeColor(LINE).lineWidth(0.5).stroke();
    doc.font('Helvetica').fontSize(7).fillColor(MUTED).text(opts.footer.join('   ·   '), L, y + 6, { width: W, align: 'center' });

    doc.end();
  });
}
