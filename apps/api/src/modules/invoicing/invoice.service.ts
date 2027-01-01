import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  BusinessSettings,
  CreditNote,
  GstRegistration,
  Invoice,
  InvoiceLine,
  InvoiceParty,
  InvoiceSeller,
  Order,
  OrderItem,
  OrderShipment,
  Product,
  Warehouse,
} from '../../database/entities';
import { stateCodeFor, stateName } from '../taxation/gst-states';
import { assertWarehouseCanDispatch } from './dispatch-eligibility';
import { renderInvoicePdf } from './invoice-pdf';
import { buildInvoice, eInvoiceJson, financialYear, footerLines, invoiceNumber, parseIrpResponse } from './invoice-rules';

export interface InvoiceListQuery {
  from?: string;
  to?: string;
  q?: string;
  b2b?: 'true' | 'false';
  irnStatus?: string;
  warnings?: 'true';
  page?: number;
  limit?: number;
}

/**
 * FR-INVC-001: issues one GST tax invoice per parcel when it is dispatched, inside the dispatch
 * transaction, so a parcel never leaves without an invoice and a failed dispatch uses no number.
 */
@Injectable()
export class InvoiceService {
  private readonly logger = new Logger(InvoiceService.name);

  constructor(private readonly dataSource: DataSource) {}

  /** Dispatch guard (owner decision: block dispatch from warehouses without a GSTIN). */
  assertCanDispatch(m: EntityManager, warehouseId: string) {
    return assertWarehouseCanDispatch(m, warehouseId);
  }

  /** Next number in a series, gap-free: the counter row is locked until the caller's transaction ends. */
  async nextNumber(m: EntityManager, series: 'INVOICE' | 'CREDIT_NOTE', fy: string): Promise<number> {
    const [row] = await m.query(
      `INSERT INTO document_series (series, financial_year, last_number) VALUES ($1, $2, 1)
       ON CONFLICT (series, financial_year) DO UPDATE SET last_number = document_series.last_number + 1
       RETURNING last_number`,
      [series, fy],
    );
    return Number(row.last_number);
  }

  /**
   * Issues the invoice for a parcel that is being dispatched. Runs in the caller's transaction.
   * Does nothing if the parcel already has one.
   */
  async issueForShipment(m: EntityManager, shipmentId: string, opts: { actorAdminId?: string | null; at?: Date } = {}): Promise<Invoice | null> {
    const existing = await m.findOne(Invoice, { where: { shipmentId } });
    if (existing) return existing;

    const shipment = await m.findOne(OrderShipment, { where: { id: shipmentId } });
    if (!shipment) throw new NotFoundException('Shipment not found');
    await assertWarehouseCanDispatch(m, shipment.warehouseId);
    // FR-RET-001: a free replacement is covered by the original invoice; no new tax invoice (to be confirmed by a CA).
    if (shipment.kind === 'REPLACEMENT') return null;

    const order = await m.findOne(Order, { where: { id: shipment.orderId } });
    if (!order) throw new NotFoundException('Order not found');
    const items = await m.find(OrderItem, { where: { shipmentId }, order: { id: 'ASC' } });
    if (!items.length) throw new BadRequestException(`${shipment.shipmentNumber} has no items to invoice`);
    const warehouse = await m.findOneOrFail(Warehouse, { where: { id: shipment.warehouseId } });
    const reg = await m.findOneOrFail(GstRegistration, { where: { id: warehouse.gstRegistrationId! } });
    const settings = await m.findOne(BusinessSettings, { where: { id: 1 } });

    const addr = order.shippingAddress;
    const pos = stateCodeFor(addr.stateProvince);
    if (!pos) {
      throw new BadRequestException(
        `The delivery state "${addr.stateProvince}" of ${order.orderNumber} is not a recognised Indian state, so the place of supply is unknown. Correct the address first.`,
      );
    }

    const productIds = [...new Set(items.map((i) => i.productId).filter((x): x is string => Boolean(x)))];
    const products = productIds.length ? await m.find(Product, { where: { id: In(productIds) }, select: ['id', 'gstRateBps', 'hsnCode'] }) : [];
    const productById = new Map(products.map((p) => [p.id, p]));

    const isB2b = Boolean(order.buyerGstin);
    const built = buildInvoice({
      items: items.map((i) => {
        const p = i.productId ? productById.get(i.productId) : undefined;
        const attrs = Object.entries(i.variantAttributes ?? {}).map(([k, v]) => `${k}: ${v}`).join(', ');
        return {
          orderItemId: i.id,
          description: attrs ? `${i.productTitle} (${attrs})` : i.productTitle,
          sku: i.sku,
          hsnCode: p?.hsnCode?.trim() || i.hsnCode || null,
          quantity: i.quantity,
          unitPriceCents: i.unitPriceCents,
          discountCents: i.discountCents ?? 0,
          productSlabBps: p?.gstRateBps ?? null,
          orderSlabBps: i.taxBasis === 'PRODUCT_SLAB' ? i.taxRateBps : null,
        };
      }),
      shippingCents: shipment.shippingCents ?? 0,
      supplierStateCode: reg.stateCode,
      placeOfSupplyCode: pos,
      isB2b,
    });

    const at = opts.at ?? new Date();
    const fy = financialYear(at);
    const prefix = settings?.invoicePrefix || 'INV';
    const number = invoiceNumber(prefix, fy, await this.nextNumber(m, 'INVOICE', fy));

    const sameGstin = settings?.gstin === reg.gstin && settings?.registeredAddress;
    const seller: InvoiceSeller = {
      name: settings?.businessName || reg.tradeName || reg.legalName,
      legalName: reg.legalName,
      gstin: reg.gstin,
      address: reg.registeredAddress,
      city: sameGstin ? settings!.registeredAddress!.city : warehouse.city,
      pincode: sameGstin ? settings!.registeredAddress!.pincode : (/\b([1-9]\d{5})\b/.exec(reg.registeredAddress)?.[1] ?? null),
      stateCode: reg.stateCode,
      stateName: stateName(reg.stateCode) ?? reg.stateCode,
      email: settings?.contactEmail ?? null,
      phone: settings?.contactPhone ?? null,
      website: settings?.website ?? null,
      footer: footerLines(settings?.invoiceFooter ?? null, settings?.invoiceJurisdiction ?? null),
    };
    const shipTo: InvoiceParty = {
      name: addr.fullName,
      gstin: null,
      line1: addr.addressLine1,
      line2: addr.addressLine2 ?? null,
      city: addr.city,
      state: stateName(pos) ?? addr.stateProvince,
      stateCode: pos,
      pincode: addr.postalCode ?? '',
      phone: addr.phone ?? null,
    };
    const billTo: InvoiceParty = isB2b
      ? { ...shipTo, name: order.buyerBusinessName || addr.fullName, gstin: order.buyerGstin }
      : { ...shipTo, name: order.customerName || addr.fullName };

    const invoice = await m.save(
      Invoice,
      m.create(Invoice, {
        invoiceNumber: number,
        financialYear: fy,
        invoiceDate: at,
        status: 'ISSUED',
        orderId: order.id,
        shipmentId: shipment.id,
        warehouseId: warehouse.id,
        gstRegistrationId: reg.id,
        seller,
        billTo,
        shipTo,
        isB2b,
        placeOfSupplyCode: pos,
        intraState: built.intraState,
        reverseCharge: false,
        taxableCents: built.taxableCents,
        cgstCents: built.cgstCents,
        sgstCents: built.sgstCents,
        utgstCents: built.utgstCents,
        igstCents: built.igstCents,
        cessCents: built.cessCents,
        totalCents: built.totalCents,
        warnings: built.warnings,
        orderNumber: order.orderNumber,
        orderDate: order.createdAt,
        courierName: shipment.courierName,
        awbNumber: shipment.awbNumber,
        irnStatus: isB2b && settings?.eInvoicingEnabled ? 'PENDING' : 'NOT_APPLICABLE',
        issuedByAdminId: opts.actorAdminId ?? null,
      }),
    );
    await m.insert(
      InvoiceLine,
      built.lines.map((l) => ({
        invoiceId: invoice.id,
        lineNo: l.lineNo,
        kind: l.kind,
        orderItemId: l.orderItemId,
        description: l.description.slice(0, 300),
        sku: l.sku,
        hsnCode: l.hsnCode ? l.hsnCode.slice(0, 8) : null,
        quantity: l.quantity,
        unitPriceCents: l.unitPriceCents,
        discountCents: l.discountCents,
        taxableCents: l.taxablePaise,
        rateBps: l.rateBps,
        rateBasis: l.rateBasis,
        cgstCents: l.cgstPaise,
        sgstCents: l.sgstPaise,
        utgstCents: l.utgstPaise,
        igstCents: l.igstPaise,
        cessCents: l.cessPaise,
        totalCents: l.totalPaise,
      })),
    );
    if (built.warnings.length) this.logger.warn(`Invoice ${number}: ${built.warnings.join(' | ')}`);
    return invoice;
  }

  // ---------------------------------------------------------------- reading

  async findWithLines(where: { id?: string; shipmentId?: string }, m: EntityManager = this.dataSource.manager) {
    const inv = await m.findOne(Invoice, { where });
    if (!inv) throw new NotFoundException('Invoice not found');
    inv.lines = await m.find(InvoiceLine, { where: { invoiceId: inv.id }, order: { lineNo: 'ASC' } });
    return inv;
  }

  /** The invoice of a customer's own order (404 for anyone else's). */
  async findForCustomer(userId: string, orderNumber: string, invoiceId: string) {
    const inv = await this.dataSource
      .getRepository(Invoice)
      .createQueryBuilder('i')
      .innerJoin(Order, 'o', 'o.id = i.order_id')
      .where('i.id = :invoiceId AND o.order_number = :orderNumber AND o.user_id = :userId', { invoiceId, orderNumber, userId })
      .getOne();
    if (!inv) throw new NotFoundException('Invoice not found');
    return this.findWithLines({ id: inv.id });
  }

  /** Invoices of an order, without lines (for order pages). */
  listForOrder(orderId: string) {
    return this.dataSource.getRepository(Invoice).find({
      where: { orderId },
      order: { invoiceDate: 'ASC' },
      select: ['id', 'invoiceNumber', 'invoiceDate', 'shipmentId', 'totalCents', 'status', 'irnStatus', 'isB2b'],
    });
  }

  async listForCustomerOrder(userId: string, orderNumber: string) {
    const order = await this.dataSource.getRepository(Order).findOne({ where: { orderNumber, userId }, select: ['id'] });
    if (!order) throw new NotFoundException('Order not found');
    return this.listForOrder(order.id);
  }

  async list(query: InvoiceListQuery) {
    const limit = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const page = Math.max(Number(query.page) || 1, 1);
    const qb = this.dataSource.getRepository(Invoice).createQueryBuilder('i');
    if (query.from) qb.andWhere(`i.invoice_date >= (:from::date::timestamp AT TIME ZONE 'Asia/Kolkata')`, { from: query.from });
    if (query.to) qb.andWhere(`i.invoice_date < ((:to::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`, { to: query.to });
    if (query.q?.trim()) {
      qb.andWhere(`(i.invoice_number ILIKE :q OR i.order_number ILIKE :q OR i.awb_number ILIKE :q OR i.bill_to->>'name' ILIKE :q OR i.bill_to->>'gstin' ILIKE :q)`, {
        q: `%${query.q.trim()}%`,
      });
    }
    if (query.b2b === 'true') qb.andWhere('i.is_b2b = TRUE');
    if (query.b2b === 'false') qb.andWhere('i.is_b2b = FALSE');
    if (query.irnStatus) qb.andWhere('i.irn_status = :irn', { irn: query.irnStatus });
    if (query.warnings === 'true') qb.andWhere(`jsonb_array_length(i.warnings) > 0`);
    qb.orderBy('i.invoice_date', 'DESC').addOrderBy('i.invoice_number', 'DESC').skip((page - 1) * limit).take(limit);
    const [items, total] = await qb.getManyAndCount();

    const sums = await qb
      .clone()
      .skip(undefined)
      .take(undefined)
      .orderBy()
      .select('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(i.taxable_cents),0)', 'taxable')
      .addSelect('COALESCE(SUM(i.cgst_cents),0)', 'cgst')
      .addSelect('COALESCE(SUM(i.sgst_cents + i.utgst_cents),0)', 'sgst')
      .addSelect('COALESCE(SUM(i.igst_cents),0)', 'igst')
      .addSelect('COALESCE(SUM(i.total_cents),0)', 'total')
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

  /** The invoice as an A4 PDF, as issued; the signature image is the current one. */
  async pdf(inv: Invoice, copyLabel?: string): Promise<Buffer> {
    const lines = inv.lines ?? (await this.dataSource.getRepository(InvoiceLine).find({ where: { invoiceId: inv.id }, order: { lineNo: 'ASC' } }));
    let footer = inv.seller.footer;
    if (!footer) {
      const s = await this.dataSource.getRepository(BusinessSettings).findOne({ where: { id: 1 } });
      footer = footerLines(s?.invoiceFooter ?? null, s?.invoiceJurisdiction ?? null);
    }
    return renderInvoicePdf(inv, lines, { footer, signature: await this.signature(), copyLabel });
  }

  /** For WMS: the invoice of a parcel in the caller's own warehouse. */
  async findForWarehouse(warehouseId: string, shipmentId: string) {
    const inv = await this.dataSource.getRepository(Invoice).findOne({ where: { shipmentId, warehouseId }, select: ['id'] });
    if (!inv) {
      const s = await this.dataSource.getRepository(OrderShipment).findOne({ where: { id: shipmentId, warehouseId }, select: ['id', 'kind'] });
      if (s?.kind === 'REPLACEMENT') throw new NotFoundException('This is a free replacement parcel: it has no tax invoice of its own (the original invoice covers it)');
      throw new NotFoundException('This parcel has no invoice yet: it is issued when the parcel is dispatched');
    }
    return this.findWithLines({ id: inv.id });
  }

  // ---------------------------------------------------------------- e-invoice (manual IRP upload)

  async eInvoice(id: string) {
    const inv = await this.findWithLines({ id });
    if (!inv.isB2b) throw new BadRequestException('E-invoices are only for B2B invoices (buyer with a GSTIN)');
    const { json, problems } = eInvoiceJson({ ...inv, lines: inv.lines! });
    return { invoiceNumber: inv.invoiceNumber, json, problems };
  }

  async recordIrn(
    id: string,
    body: { response?: string; irn?: string; ackNo?: string; ackDate?: string; signedQrCode?: string },
    adminId: string,
  ) {
    let parsed: ReturnType<typeof parseIrpResponse>;
    try {
      parsed = parseIrpResponse(body);
    } catch (e) {
      throw new BadRequestException((e as Error).message);
    }
    return this.dataSource.transaction(async (m) => {
      const inv = await m.findOne(Invoice, { where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!inv) throw new NotFoundException('Invoice not found');
      if (!inv.isB2b) throw new BadRequestException('Only B2B invoices get an IRN');
      if (inv.irnStatus === 'REGISTERED' && inv.irn !== parsed.irn) {
        throw new ConflictException(`${inv.invoiceNumber} already has IRN ${inv.irn}. Cancel it on the portal first.`);
      }
      const clash = await m.findOne(Invoice, { where: { irn: parsed.irn }, select: ['id', 'invoiceNumber'] });
      if (clash && clash.id !== inv.id) throw new ConflictException(`This IRN is already recorded on ${clash.invoiceNumber}`);
      const onNote = await m.findOne(CreditNote, { where: { irn: parsed.irn }, select: ['id', 'creditNoteNumber'] });
      if (onNote) throw new ConflictException(`This IRN is already recorded on credit note ${onNote.creditNoteNumber}`);
      Object.assign(inv, {
        irn: parsed.irn,
        irnAckNo: parsed.ackNo,
        irnAckDate: parsed.ackDate,
        irnSignedQr: parsed.signedQr,
        irnStatus: 'REGISTERED',
        irnEnteredByAdminId: adminId,
        irnEnteredAt: new Date(),
      });
      await m.save(Invoice, inv);
      return inv;
    });
  }

  // ---------------------------------------------------------------- settings and signature

  async settings() {
    const s = await this.dataSource.getRepository(BusinessSettings).findOne({ where: { id: 1 } });
    const fy = financialYear(new Date());
    const [{ n }] = await this.dataSource.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE financial_year = $1`, [fy]);
    return {
      invoicePrefix: s?.invoicePrefix ?? 'INV',
      prefixLocked: n > 0,
      nextInvoiceNumber: invoiceNumber(s?.invoicePrefix ?? 'INV', fy, await this.peekNext('INVOICE', fy)),
      invoiceJurisdiction: s?.invoiceJurisdiction ?? null,
      invoiceFooter: s?.invoiceFooter ?? null,
      eInvoicingEnabled: s?.eInvoicingEnabled ?? false,
      signature: s?.invoiceSignatureMime ? { mime: s.invoiceSignatureMime, updatedAt: s.invoiceSignatureUpdatedAt } : null,
      seller: {
        name: s?.businessName ?? null,
        contactEmail: s?.contactEmail ?? null,
        contactPhone: s?.contactPhone ?? null,
        website: s?.website ?? null,
      },
    };
  }

  private async peekNext(series: string, fy: string) {
    const [row] = await this.dataSource.query(`SELECT last_number FROM document_series WHERE series = $1 AND financial_year = $2`, [series, fy]);
    return (row ? Number(row.last_number) : 0) + 1;
  }

  async updateSettings(
    dto: { invoicePrefix?: string; invoiceJurisdiction?: string | null; invoiceFooter?: string | null; eInvoicingEnabled?: boolean },
    adminId: string,
  ) {
    await this.dataSource.transaction(async (m) => {
      const s = await m.findOne(BusinessSettings, { where: { id: 1 }, lock: { mode: 'pessimistic_write' } });
      if (!s) throw new BadRequestException('Business settings are missing');
      if (dto.invoicePrefix !== undefined && dto.invoicePrefix !== s.invoicePrefix) {
        const p = dto.invoicePrefix.trim().toUpperCase();
        if (!/^[A-Z0-9]{1,6}$/.test(p)) throw new BadRequestException('The invoice prefix must be 1-6 capital letters or digits');
        const [{ n }] = await m.query(`SELECT COUNT(*)::int AS n FROM invoices WHERE financial_year = $1`, [financialYear(new Date())]);
        if (n > 0) throw new ConflictException('Invoices were already issued this financial year; the prefix can change from next 1 April only');
        s.invoicePrefix = p;
      }
      if (dto.invoiceJurisdiction !== undefined) s.invoiceJurisdiction = dto.invoiceJurisdiction?.trim() || null;
      if (dto.invoiceFooter !== undefined) s.invoiceFooter = dto.invoiceFooter?.trim() || null;
      if (dto.eInvoicingEnabled !== undefined) s.eInvoicingEnabled = dto.eInvoicingEnabled;
      s.updatedByAdminId = adminId;
      await m.save(BusinessSettings, s);
    });
    return this.settings();
  }

  /** PNG or JPEG, at most 300 KB. Kept in the database, never public. */
  async setSignature(file: { buffer: Buffer; mimetype: string; size: number } | undefined, adminId: string) {
    if (!file?.buffer?.length) throw new BadRequestException('Choose a PNG or JPEG image');
    if (file.size > 300 * 1024) throw new BadRequestException('The image must be 300 KB or smaller');
    const b = file.buffer;
    const isPng = b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const isJpeg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (!isPng && !isJpeg) throw new BadRequestException('Only PNG or JPEG images can be used');
    await this.dataSource
      .createQueryBuilder()
      .update(BusinessSettings)
      .set({ invoiceSignature: b, invoiceSignatureMime: isPng ? 'image/png' : 'image/jpeg', invoiceSignatureUpdatedAt: new Date(), updatedByAdminId: adminId })
      .where('id = 1')
      .execute();
    return this.settings();
  }

  async removeSignature(adminId: string) {
    await this.dataSource
      .createQueryBuilder()
      .update(BusinessSettings)
      .set({ invoiceSignature: null, invoiceSignatureMime: null, invoiceSignatureUpdatedAt: new Date(), updatedByAdminId: adminId })
      .where('id = 1')
      .execute();
    return this.settings();
  }

  async signature(): Promise<{ data: Buffer; mime: string } | null> {
    const s = await this.dataSource
      .getRepository(BusinessSettings)
      .createQueryBuilder('s')
      .addSelect('s.invoiceSignature')
      .where('s.id = 1')
      .getOne();
    return s?.invoiceSignature && s.invoiceSignatureMime ? { data: s.invoiceSignature, mime: s.invoiceSignatureMime } : null;
  }
}
