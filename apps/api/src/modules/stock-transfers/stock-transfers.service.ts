import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import {
  ProductVariant,
  StockTransfer,
  StockTransferEvent,
  StockTransferItem,
  StockTransferStatus as S,
  TransferTaxTreatment,
  Warehouse,
} from '../../database/entities';
import { isCategorySupported } from '../fulfillment/warehouse-selector.service';
import { StockMovementContext, WarehouseStockService } from '../fulfillment/warehouse-stock.service';
import { StockOperationsService } from './stock-operations.service';
import {
  CloseTransferDto,
  CreateTransferDto,
  DispatchTransferDto,
  ReceiveTransferDto,
  TransferNoteDto,
  TransferQueryDto,
} from './stock-transfers.dto';
import { canMove, dispatchProblems, outstanding, statusAfterReceipt, transferTaxTreatment } from './transfer-rules';

export interface TransferActor {
  adminId: string | null;
  name: string;
  /** WMS callers: the only warehouse they may act for, and on which side of the transfer. */
  warehouseId?: string;
}

/**
 * Inter-warehouse stock transfers (FR-INV-003, brief §24). Every stock change goes through
 * WarehouseStockService; every step is recorded in stock_transfer_events and can be retried
 * safely with an Idempotency-Key.
 */
@Injectable()
export class StockTransfersService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly stock: WarehouseStockService,
    private readonly ops: StockOperationsService,
  ) {}

  // ---------------------------------------------------------------- reading

  async list(query: TransferQueryDto, restrictToWarehouseId?: string) {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const qb = this.dataSource
      .getRepository(StockTransfer)
      .createQueryBuilder('t')
      .leftJoinAndSelect('t.sourceWarehouse', 'src')
      .leftJoinAndSelect('t.destinationWarehouse', 'dst')
      .loadRelationCountAndMap('t.itemCount', 't.items')
      .orderBy('t.createdAt', 'DESC')
      .take(limit)
      .skip(offset);
    if (query.status) qb.andWhere('t.status = :status', { status: query.status });
    const w = restrictToWarehouseId ?? query.warehouseId;
    if (w) qb.andWhere('(t.sourceWarehouseId = :w OR t.destinationWarehouseId = :w)', { w });
    const [items, total] = await qb.getManyAndCount();
    return { total, limit, offset, items: items.map((t) => this.summary(t)) };
  }

  async get(id: string, restrictToWarehouseId?: string) {
    const t = await this.dataSource.getRepository(StockTransfer).findOne({
      where: { id },
      relations: ['sourceWarehouse', 'destinationWarehouse', 'sourceGstRegistration', 'destinationGstRegistration'],
    });
    if (!t || (restrictToWarehouseId && ![t.sourceWarehouseId, t.destinationWarehouseId].includes(restrictToWarehouseId))) {
      throw new NotFoundException('Transfer not found');
    }
    const items: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT i.*, v.sku, v.attributes, p.title,
              src.stock_qty - src.reserved_qty AS source_available
         FROM stock_transfer_items i
         JOIN product_variants v ON v.id = i.variant_id
         JOIN products p ON p.id = v.product_id
         LEFT JOIN warehouse_inventory src ON src.variant_id = i.variant_id AND src.warehouse_id = $2
        WHERE i.transfer_id = $1 ORDER BY p.title, v.sku`,
      [id, t.sourceWarehouseId],
    );
    const events = await this.dataSource
      .getRepository(StockTransferEvent)
      .find({ where: { transferId: id }, order: { createdAt: 'ASC' } });
    return {
      ...this.summary(t),
      sourceGstin: t.sourceGstRegistration?.gstin ?? null,
      destinationGstin: t.destinationGstRegistration?.gstin ?? null,
      currentTaxTreatment: transferTaxTreatment(
        t.sourceWarehouse?.gstRegistrationId ?? null,
        t.destinationWarehouse?.gstRegistrationId ?? null,
      ),
      items: items.map((i) => {
        const counts = {
          dispatchedQty: Number(i.dispatched_qty),
          receivedQty: Number(i.received_qty),
          damagedQty: Number(i.damaged_qty),
          shortQty: Number(i.short_qty),
        };
        return {
          id: i.id,
          variantId: i.variant_id,
          sku: i.sku,
          title: i.title,
          attributes: i.attributes ?? {},
          requestedQty: Number(i.requested_qty),
          ...counts,
          outstandingQty: outstanding(counts),
          unitValueCents: i.unit_value_cents == null ? null : Number(i.unit_value_cents),
          sourceAvailableQty: i.source_available == null ? 0 : Number(i.source_available),
        };
      }),
      events: events.map((e) => ({
        id: e.id,
        event: e.event,
        actorName: e.actorName,
        note: e.note,
        details: e.details,
        createdAt: e.createdAt,
      })),
    };
  }

  // ---------------------------------------------------------------- workflow

  async create(dto: CreateTransferDto, actor: TransferActor, key?: string) {
    if (dto.sourceWarehouseId === dto.destinationWarehouseId) {
      throw new BadRequestException('Source and destination must be different warehouses');
    }
    const ids = dto.items.map((i) => i.variantId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A SKU is listed twice');

    const id = await this.ops.run(key, 'transfer.create', actor.adminId ?? 'system', dto, async (m) => {
      const [src, dst] = await Promise.all([
        m.findOne(Warehouse, { where: { id: dto.sourceWarehouseId } }),
        m.findOne(Warehouse, { where: { id: dto.destinationWarehouseId } }),
      ]);
      if (!src || !dst) throw new NotFoundException('Warehouse not found');
      if (!src.isActive || !dst.isActive) throw new BadRequestException('Both warehouses must be active');
      const variants = await m.find(ProductVariant, { where: ids.map((v) => ({ id: v })), relations: ['product'] });
      if (variants.length !== ids.length) throw new NotFoundException('A SKU on this transfer was not found');
      const blocked = variants.filter((v) => !isCategorySupported(dst, v.product.categoryId));
      if (blocked.length) {
        throw new BadRequestException(`${dst.code} is not set up to stock: ${blocked.map((v) => v.sku).join(', ')}`);
      }
      const t = await m.save(
        m.create(StockTransfer, {
          transferNumber: await this.nextNumber(m),
          sourceWarehouseId: src.id,
          destinationWarehouseId: dst.id,
          status: S.REQUESTED,
          reason: dto.reason || null,
          requestedByAdminId: actor.adminId,
        }),
      );
      await m.save(
        dto.items.map((i) =>
          m.create(StockTransferItem, {
            transferId: t.id,
            variantId: i.variantId,
            requestedQty: i.quantity,
            unitValueCents: i.unitValueCents ?? null,
          }),
        ),
      );
      await this.event(m, t.id, 'REQUESTED', actor, dto.reason, { units: dto.items.reduce((s, i) => s + i.quantity, 0) });
      return t.id;
    });
    return this.get(id);
  }

  /** Approval reserves the units at the source, so they cannot be sold before dispatch. */
  async approve(id: string, dto: TransferNoteDto, actor: TransferActor, key?: string) {
    await this.ops.run(key, 'transfer.approve', id, dto, async (m) => {
      const t = await this.lock(m, id, S.APPROVED);
      const items = await m.find(StockTransferItem, { where: { transferId: id } });
      for (const i of items) {
        await this.stock.reserveForTransfer(m, t.sourceWarehouseId, i.variantId, i.requestedQty, this.ctx(t, actor, 'approved'));
      }
      await m.update(StockTransfer, id, { status: S.APPROVED, approvedByAdminId: actor.adminId, approvedAt: new Date() });
      await this.event(m, id, 'APPROVED', actor, dto.note);
      return true;
    });
    return this.get(id);
  }

  async reject(id: string, dto: TransferNoteDto, actor: TransferActor, key?: string) {
    await this.ops.run(key, 'transfer.reject', id, dto, async (m) => {
      await this.lock(m, id, S.REJECTED);
      await m.update(StockTransfer, id, { status: S.REJECTED, closedAt: new Date() });
      await this.event(m, id, 'REJECTED', actor, dto.note);
      return true;
    });
    return this.get(id);
  }

  /** Cancel before dispatch; an approved transfer's reservations are released. */
  async cancel(id: string, dto: TransferNoteDto, actor: TransferActor, key?: string) {
    await this.ops.run(key, 'transfer.cancel', id, dto, async (m) => {
      const t = await this.lock(m, id, S.CANCELLED);
      if (t.status === S.APPROVED) {
        for (const i of await m.find(StockTransferItem, { where: { transferId: id } })) {
          await this.stock.releaseTransferReservation(m, t.sourceWarehouseId, i.variantId, i.requestedQty, this.ctx(t, actor, 'cancelled'));
        }
      }
      await m.update(StockTransfer, id, { status: S.CANCELLED, closedAt: new Date() });
      await this.event(m, id, 'CANCELLED', actor, dto.note);
      return true;
    });
    return this.get(id);
  }

  /**
   * Dispatch with documents (brief §24). Units sent leave the source and are in transit at the
   * destination; units approved but not sent are released. The GST treatment is fixed now from
   * the warehouses' registrations, and the document issued is recorded (never generated here).
   */
  async dispatch(id: string, dto: DispatchTransferDto, actor: TransferActor, key?: string) {
    await this.ops.run(key, 'transfer.dispatch', id, dto, async (m) => {
      const t = await this.lock(m, id, S.IN_TRANSIT);
      if (actor.warehouseId && actor.warehouseId !== t.sourceWarehouseId) {
        throw new ForbiddenException('Only the source warehouse can dispatch this transfer');
      }
      const [src, dst] = await Promise.all([
        m.findOneOrFail(Warehouse, { where: { id: t.sourceWarehouseId } }),
        m.findOneOrFail(Warehouse, { where: { id: t.destinationWarehouseId } }),
      ]);
      const treatment = transferTaxTreatment(src.gstRegistrationId, dst.gstRegistrationId);
      const problems = dispatchProblems(treatment, dto);
      if (problems.length) throw new BadRequestException(problems.join('. '));

      const items = await m.find(StockTransferItem, { where: { transferId: id } });
      const sent = new Map((dto.items ?? []).map((i) => [i.variantId, i.quantity]));
      for (const v of sent.keys()) {
        if (!items.some((i) => i.variantId === v)) throw new BadRequestException('A dispatched SKU is not on this transfer');
      }
      let units = 0;
      let value = 0;
      let valued = true;
      for (const i of items) {
        const qty = dto.items ? sent.get(i.variantId) ?? 0 : i.requestedQty;
        if (qty > i.requestedQty) throw new BadRequestException('Cannot dispatch more than was approved');
        const ctx = this.ctx(t, actor, 'dispatched');
        if (qty > 0) await this.stock.dispatchTransfer(m, t.sourceWarehouseId, t.destinationWarehouseId, i.variantId, qty, ctx);
        if (qty < i.requestedQty) {
          await this.stock.releaseTransferReservation(m, t.sourceWarehouseId, i.variantId, i.requestedQty - qty, {
            ...ctx,
            reason: `${ctx.reason}: not sent`,
          });
        }
        await m.update(StockTransferItem, i.id, { dispatchedQty: qty });
        units += qty;
        if (i.unitValueCents == null) valued = false;
        else value += i.unitValueCents * qty;
      }
      if (units === 0) throw new BadRequestException('Dispatch at least one unit, or cancel the transfer');

      await m.update(StockTransfer, id, {
        status: S.IN_TRANSIT,
        dispatchedAt: new Date(),
        taxTreatment: treatment,
        sourceGstRegistrationId: src.gstRegistrationId,
        destinationGstRegistrationId: dst.gstRegistrationId,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber,
        ewayBillNumber: dto.ewayBillNumber ?? null,
        carrierName: dto.carrierName || null,
        carrierReference: dto.carrierReference || null,
        declaredValueCents: valued ? value : null,
        taxAcknowledgedBy: treatment === TransferTaxTreatment.NOT_DETERMINED ? actor.name.slice(0, 160) : null,
      });
      await this.event(m, id, 'DISPATCHED', actor, null, {
        units,
        taxTreatment: treatment,
        documentType: dto.documentType,
        documentNumber: dto.documentNumber,
        ewayBillNumber: dto.ewayBillNumber ?? null,
      });
      return true;
    });
    return this.get(id);
  }

  /** Receipt at the destination; may be partial and repeated. Damaged units go to damaged stock. */
  async receive(id: string, dto: ReceiveTransferDto, actor: TransferActor, key?: string) {
    await this.ops.run(key, 'transfer.receive', id, dto, async (m) => {
      const t = await this.lock(m, id, S.PARTIALLY_RECEIVED, S.RECEIVED);
      if (actor.warehouseId && actor.warehouseId !== t.destinationWarehouseId) {
        throw new ForbiddenException('Only the destination warehouse can receive this transfer');
      }
      const items = await m.find(StockTransferItem, { where: { transferId: id } });
      const seen = new Set<string>();
      let units = 0;
      for (const r of dto.items) {
        if (seen.has(r.variantId)) throw new BadRequestException('A SKU is listed twice');
        seen.add(r.variantId);
        const i = items.find((x) => x.variantId === r.variantId);
        if (!i) throw new BadRequestException('A received SKU is not on this transfer');
        if (r.receivedQty + r.damagedQty === 0) continue;
        if (r.receivedQty + r.damagedQty > outstanding(i)) {
          throw new BadRequestException(`More units entered than are still in transit for one SKU (${outstanding(i)} outstanding)`);
        }
        await this.stock.receiveTransfer(m, t.destinationWarehouseId, i.variantId, r.receivedQty, r.damagedQty, this.ctx(t, actor, 'received'));
        i.receivedQty += r.receivedQty;
        i.damagedQty += r.damagedQty;
        await m.update(StockTransferItem, i.id, { receivedQty: i.receivedQty, damagedQty: i.damagedQty });
        units += r.receivedQty + r.damagedQty;
      }
      if (!units) throw new BadRequestException('Enter the units received');
      const status = statusAfterReceipt(items);
      const damaged = items.some((i) => i.damagedQty > 0);
      await m.update(StockTransfer, id, {
        status,
        hasDiscrepancy: t.hasDiscrepancy || damaged,
        ...(status === S.RECEIVED ? { receivedAt: new Date(), closedAt: new Date() } : {}),
      });
      await this.event(m, id, status === S.RECEIVED ? 'RECEIVED' : 'PARTIALLY_RECEIVED', actor, dto.note, {
        lines: dto.items.filter((r) => r.receivedQty + r.damagedQty > 0),
      });
      return true;
    });
    return this.get(id);
  }

  /** Reconcile: units still in transit are recorded as short (never arrived) and the transfer closes. */
  async close(id: string, dto: CloseTransferDto, actor: TransferActor, key?: string) {
    await this.ops.run(key, 'transfer.close', id, dto, async (m) => {
      const t = await this.lock(m, id, S.CLOSED);
      const items = await m.find(StockTransferItem, { where: { transferId: id } });
      let short = 0;
      for (const i of items) {
        const left = outstanding(i);
        if (left <= 0) continue;
        await this.stock.writeOffInTransit(m, t.destinationWarehouseId, i.variantId, left, this.ctx(t, actor, 'closed short'));
        await m.update(StockTransferItem, i.id, { shortQty: i.shortQty + left });
        short += left;
      }
      await m.update(StockTransfer, id, { status: S.CLOSED, closedAt: new Date(), hasDiscrepancy: t.hasDiscrepancy || short > 0 });
      await this.event(m, id, 'CLOSED', actor, dto.note, { shortUnits: short });
      return true;
    });
    return this.get(id);
  }

  // ---------------------------------------------------------------- internals

  /** Lock the transfer row and check that it may move to one of `to`. */
  private async lock(m: EntityManager, id: string, ...to: S[]) {
    const t = await m.findOne(StockTransfer, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!t) throw new NotFoundException('Transfer not found');
    if (!to.some((s) => canMove(t.status, s))) {
      throw new ConflictException(`This transfer is ${t.status.replace(/_/g, ' ').toLowerCase()} and cannot be changed that way`);
    }
    return t;
  }

  private ctx(t: StockTransfer, actor: TransferActor, what: string): StockMovementContext {
    return {
      reason: `Transfer ${t.transferNumber} ${what} by ${actor.name}`,
      actorAdminId: actor.adminId,
      referenceType: 'transfer',
      referenceId: t.id,
    };
  }

  private async event(
    m: EntityManager,
    transferId: string,
    event: string,
    actor: TransferActor,
    note?: string | null,
    details?: Record<string, unknown>,
  ) {
    await m.save(
      m.create(StockTransferEvent, {
        transferId,
        event,
        actorAdminId: actor.adminId,
        actorName: actor.name.slice(0, 160),
        note: note || null,
        details: details ?? null,
      }),
    );
  }

  private async nextNumber(m: EntityManager): Promise<string> {
    const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10).replace(/-/g, '');
    for (let i = 0; i < 5; i++) {
      const n = `TRF-${day}-${randomBytes(3).toString('hex').toUpperCase()}`;
      if (!(await m.exists(StockTransfer, { where: { transferNumber: n } }))) return n;
    }
    throw new ConflictException('Could not allocate a transfer number; try again');
  }

  private summary(t: StockTransfer & { itemCount?: number }) {
    return {
      id: t.id,
      transferNumber: t.transferNumber,
      status: t.status,
      reason: t.reason,
      sourceWarehouse: t.sourceWarehouse ? { id: t.sourceWarehouse.id, code: t.sourceWarehouse.code, name: t.sourceWarehouse.name } : null,
      destinationWarehouse: t.destinationWarehouse
        ? { id: t.destinationWarehouse.id, code: t.destinationWarehouse.code, name: t.destinationWarehouse.name }
        : null,
      itemCount: t.itemCount,
      taxTreatment: t.taxTreatment,
      documentType: t.documentType,
      documentNumber: t.documentNumber,
      ewayBillNumber: t.ewayBillNumber,
      taxAcknowledgedBy: t.taxAcknowledgedBy,
      carrierName: t.carrierName,
      carrierReference: t.carrierReference,
      declaredValueCents: t.declaredValueCents,
      hasDiscrepancy: t.hasDiscrepancy,
      createdAt: t.createdAt,
      approvedAt: t.approvedAt,
      dispatchedAt: t.dispatchedAt,
      receivedAt: t.receivedAt,
      closedAt: t.closedAt,
    };
  }
}
