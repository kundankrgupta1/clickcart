import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { BusinessSettings, CreditNote, CreditNoteLine, Invoice, InvoiceLine, Order } from '../../database/entities';
import { buildCreditNote } from '../returns/return-rules';
import { renderInvoicePdf } from './invoice-pdf';
import { creditNoteNumber, eInvoiceJson, financialYear, parseIrpResponse } from './invoice-rules';
import { InvoiceService } from './invoice.service';

const istDate = (d: Date) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(d));

/**
 * FR-RET-001: GST credit notes (CGST Act s.34) against issued invoices, for returned goods.
 * Numbered KE/CN/26-27/001, gap-free per financial year, restarting every 1 April.
 */
@Injectable()
export class CreditNoteService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly invoices: InvoiceService,
  ) {}

  /**
   * Issues the credit note for units accepted back, in the caller's transaction. Units credited
   * before on the same invoice are taken into account, so the credit never exceeds the invoice.
   */
  async issueForReturn(
    m: EntityManager,
    input: {
      invoiceId: string;
      returned: Array<{ orderItemId: string; qty: number }>;
      sellerFault: boolean;
      returnRequestId: string | null;
      actorAdminId: string | null;
      at?: Date;
    },
  ): Promise<CreditNote> {
    const inv = await m.findOne(Invoice, { where: { id: input.invoiceId }, lock: { mode: 'pessimistic_write' } });
    if (!inv) throw new NotFoundException('Invoice not found');
    if (inv.status !== 'ISSUED') throw new BadRequestException(`${inv.invoiceNumber} is cancelled; no credit note can be issued against it`);
    const invLines = await m.find(InvoiceLine, { where: { invoiceId: inv.id }, order: { lineNo: 'ASC' } });

    const before: Array<{ invoice_line_id: string; kind: string; qty: string }> = await m.query(
      `SELECT l.invoice_line_id, l.kind, SUM(l.quantity)::int AS qty
         FROM credit_note_lines l JOIN credit_notes n ON n.id = l.credit_note_id
        WHERE n.invoice_id = $1 AND n.status = 'ISSUED'
        GROUP BY l.invoice_line_id, l.kind`,
      [inv.id],
    );
    const creditedByLine = new Map(before.map((r) => [r.invoice_line_id, Number(r.qty)]));
    const built = buildCreditNote({
      invoiceLines: invLines.map((l) => ({ ...l, orderItemId: l.orderItemId ?? null, hsnCode: l.hsnCode ?? null, sku: l.sku ?? null })),
      returned: input.returned.map((r) => {
        const line = invLines.find((l) => l.kind === 'GOODS' && l.orderItemId === r.orderItemId);
        return { orderItemId: r.orderItemId, qty: r.qty, creditedBefore: line ? creditedByLine.get(line.id) ?? 0 : 0 };
      }),
      sellerFault: input.sellerFault,
      shippingCreditedBefore: before.some((r) => r.kind === 'SHIPPING'),
    });
    if (!built.lines.length || built.totalCents <= 0) throw new BadRequestException('Nothing to credit');

    const at = input.at ?? new Date();
    const fy = financialYear(at);
    const settings = await m.findOne(BusinessSettings, { where: { id: 1 } });
    const number = creditNoteNumber(settings?.invoicePrefix || 'INV', fy, await this.invoices.nextNumber(m, 'CREDIT_NOTE', fy));

    const warnings: string[] = [];
    if (financialYear(inv.invoiceDate) !== fy) {
      warnings.push(`Against an invoice of FY ${financialYear(inv.invoiceDate)}: declare it by 30 November after that year ends (CGST Act s.34(2)).`);
    }
    const note = await m.save(
      CreditNote,
      m.create(CreditNote, {
        creditNoteNumber: number,
        financialYear: fy,
        noteDate: at,
        status: 'ISSUED',
        reason: 'SALES_RETURN',
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        invoiceDate: inv.invoiceDate,
        orderId: inv.orderId,
        orderNumber: inv.orderNumber,
        orderDate: inv.orderDate,
        returnRequestId: input.returnRequestId,
        refundId: null,
        gstRegistrationId: inv.gstRegistrationId,
        seller: inv.seller,
        billTo: inv.billTo,
        shipTo: inv.shipTo,
        isB2b: inv.isB2b,
        placeOfSupplyCode: inv.placeOfSupplyCode,
        intraState: inv.intraState,
        taxableCents: built.taxableCents,
        cgstCents: built.cgstCents,
        sgstCents: built.sgstCents,
        utgstCents: built.utgstCents,
        igstCents: built.igstCents,
        cessCents: built.cessCents,
        totalCents: built.totalCents,
        warnings,
        irnStatus: inv.isB2b && settings?.eInvoicingEnabled ? 'PENDING' : 'NOT_APPLICABLE',
        issuedByAdminId: input.actorAdminId,
      }),
    );
    await m.insert(
      CreditNoteLine,
      built.lines.map((l) => ({ ...l, creditNoteId: note.id, description: l.description.slice(0, 300) })),
    );
    return note;
  }

  // ---------------------------------------------------------------- reading

  async findWithLines(id: string, m: EntityManager = this.dataSource.manager) {
    const note = await m.findOne(CreditNote, { where: { id } });
    if (!note) throw new NotFoundException('Credit note not found');
    note.lines = await m.find(CreditNoteLine, { where: { creditNoteId: id }, order: { lineNo: 'ASC' } });
    return note;
  }

  listForOrder(orderId: string) {
    return this.dataSource.getRepository(CreditNote).find({
      where: { orderId },
      order: { noteDate: 'ASC' },
      select: ['id', 'creditNoteNumber', 'noteDate', 'invoiceId', 'invoiceNumber', 'totalCents', 'status', 'irnStatus', 'isB2b', 'returnRequestId', 'refundId'],
    });
  }

  async findForCustomer(userId: string, orderNumber: string, id: string) {
    const note = await this.dataSource
      .getRepository(CreditNote)
      .createQueryBuilder('n')
      .innerJoin(Order, 'o', 'o.id = n.order_id')
      .where('n.id = :id AND o.order_number = :orderNumber AND o.user_id = :userId', { id, orderNumber, userId })
      .getOne();
    if (!note) throw new NotFoundException('Credit note not found');
    return this.findWithLines(note.id);
  }

  async list(query: { from?: string; to?: string; q?: string; page?: number; limit?: number }) {
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const page = Math.max(Number(query.page) || 1, 1);
    const qb = this.dataSource.getRepository(CreditNote).createQueryBuilder('n');
    if (query.from) qb.andWhere(`n.note_date >= (:from::date::timestamp AT TIME ZONE 'Asia/Kolkata')`, { from: query.from });
    if (query.to) qb.andWhere(`n.note_date < ((:to::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`, { to: query.to });
    if (query.q?.trim()) {
      qb.andWhere(`(n.credit_note_number ILIKE :q OR n.invoice_number ILIKE :q OR n.order_number ILIKE :q OR n.bill_to->>'name' ILIKE :q)`, { q: `%${query.q.trim()}%` });
    }
    qb.orderBy('n.noteDate', 'DESC').addOrderBy('n.creditNoteNumber', 'DESC').skip((page - 1) * limit).take(limit);
    const [items, total] = await qb.getManyAndCount();
    const sums = await qb
      .clone()
      .skip(undefined)
      .take(undefined)
      .orderBy()
      .select('COALESCE(SUM(n.taxable_cents),0)', 'taxable')
      .addSelect('COALESCE(SUM(n.cgst_cents),0)', 'cgst')
      .addSelect('COALESCE(SUM(n.sgst_cents + n.utgst_cents),0)', 'sgst')
      .addSelect('COALESCE(SUM(n.igst_cents),0)', 'igst')
      .addSelect('COALESCE(SUM(n.total_cents),0)', 'total')
      .getRawOne();
    return {
      items,
      total,
      page,
      limit,
      totals: {
        taxableCents: Number(sums.taxable),
        cgstCents: Number(sums.cgst),
        sgstCents: Number(sums.sgst),
        igstCents: Number(sums.igst),
        totalCents: Number(sums.total),
      },
    };
  }

  /** The credit note as an A4 PDF, on the invoice layout, naming the invoice it reverses. */
  async pdf(note: CreditNote): Promise<Buffer> {
    const lines = note.lines ?? (await this.dataSource.getRepository(CreditNoteLine).find({ where: { creditNoteId: note.id }, order: { lineNo: 'ASC' } }));
    const asInvoice = {
      ...note,
      invoiceNumber: note.creditNoteNumber,
      invoiceDate: note.noteDate,
      reverseCharge: false,
      courierName: null,
      awbNumber: null,
    } as unknown as Invoice;
    const asLines = lines.map((l) => ({ ...l, invoiceId: note.id, rateBasis: 'PRODUCT_SLAB' })) as unknown as InvoiceLine[];
    return renderInvoicePdf(asInvoice, asLines, {
      footer: note.seller.footer ?? [],
      signature: await this.invoices.signature(),
      document: {
        title: 'Credit Note',
        numberLabel: 'Credit Note No.',
        dateLabel: 'Credit Note Date',
        extraMeta: [['Against Invoice', `${note.invoiceNumber} dated ${istDate(note.invoiceDate)}`]],
      },
    });
  }

  // ---------------------------------------------------------------- e-invoice (manual IRP upload)

  async eInvoice(id: string) {
    const note = await this.findWithLines(id);
    if (!note.isB2b) throw new BadRequestException('E-invoices are only for B2B documents (buyer with a GSTIN)');
    const { json, problems } = eInvoiceJson({
      ...note,
      invoiceNumber: note.creditNoteNumber,
      invoiceDate: note.noteDate,
      docType: 'CRN',
      precedingDoc: { number: note.invoiceNumber, date: note.invoiceDate },
      lines: note.lines!,
    });
    return { creditNoteNumber: note.creditNoteNumber, json, problems };
  }

  async recordIrn(id: string, body: { response?: string; irn?: string; ackNo?: string; ackDate?: string; signedQrCode?: string }, adminId: string) {
    let parsed: ReturnType<typeof parseIrpResponse>;
    try {
      parsed = parseIrpResponse(body);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return this.dataSource.transaction(async (m) => {
      const note = await m.findOne(CreditNote, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!note) throw new NotFoundException('Credit note not found');
      if (!note.isB2b) throw new BadRequestException('Only B2B credit notes get an IRN');
      if (note.irnStatus === 'REGISTERED' && note.irn !== parsed.irn) {
        throw new ConflictException(`${note.creditNoteNumber} already has IRN ${note.irn}. Cancel it on the portal first.`);
      }
      const onNote = await m.findOne(CreditNote, { where: { irn: parsed.irn }, select: ['id', 'creditNoteNumber'] });
      if (onNote && onNote.id !== note.id) throw new ConflictException(`This IRN is already recorded on ${onNote.creditNoteNumber}`);
      const onInvoice = await m.findOne(Invoice, { where: { irn: parsed.irn }, select: ['id', 'invoiceNumber'] });
      if (onInvoice) throw new ConflictException(`This IRN is already recorded on invoice ${onInvoice.invoiceNumber}`);
      Object.assign(note, {
        irn: parsed.irn,
        irnAckNo: parsed.ackNo,
        irnAckDate: parsed.ackDate,
        irnSignedQr: parsed.signedQr,
        irnStatus: 'REGISTERED',
        irnEnteredByAdminId: adminId,
        irnEnteredAt: new Date(),
      });
      await m.save(CreditNote, note);
      return note;
    });
  }
}
