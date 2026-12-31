import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  InventoryChangeType,
  InventoryLog,
  ProductVariant,
  Warehouse,
  WarehouseInventory,
} from '../../database/entities';

export interface StockRowSnapshot {
  id: string;
  variantId: string;
  warehouseId: string;
  stockQty: number;
  reservedQty: number;
  damagedQty: number;
  quarantinedQty: number;
  inTransitQty: number;
}

export interface StockMovementContext {
  reason: string;
  actorAdminId?: string | null;
  /** What caused the movement (order, shipment, transfer, operation) and its id. */
  referenceType?: string | null;
  referenceId?: string | null;
}

/** Changes to the buckets of one stock row. Omitted = 0. */
export interface BucketDeltas {
  stock?: number;
  reserved?: number;
  damaged?: number;
  quarantined?: number;
  inTransit?: number;
}

const assertInt = (n: number, label: string) => {
  if (!Number.isInteger(n)) throw new BadRequestException(`${label} must be an integer`);
};
const assertPositive = (n: number, label = 'quantity') => {
  assertInt(n, label);
  if (n <= 0) throw new BadRequestException(`${label} must be positive`);
};

type RowKey = { id: string } | { warehouseId: string; variantId: string };

/**
 * The only place that writes `warehouse_inventory` (FR-INV-002). Every change is ONE guarded
 * UPDATE that keeps every bucket ≥ 0 and reserved ≤ stock, so stock can never go negative or be
 * double-reserved under concurrency. In the same transaction it moves the variant's aggregate
 * stock_quantity / reserved_quantity by the same deltas and writes one inventory_logs row
 * carrying every bucket's delta, so the ledger always sums to the row (see reconcile()).
 *
 * All methods take the caller's EntityManager: they must run inside a transaction.
 */
@Injectable()
export class WarehouseStockService {
  // ---------------------------------------------------------------- order lifecycle

  /** Checkout: available → reserved. Throws ConflictException if stock moved meanwhile. */
  async reserve(manager: EntityManager, inventoryId: string, qty: number, ctx: StockMovementContext) {
    assertPositive(qty);
    const row = await this.move(manager, { id: inventoryId }, { reserved: qty });
    if (!row) {
      throw new ConflictException('Stock changed while placing your order. Please review your bag and try again.');
    }
    await this.log(manager, row, InventoryChangeType.ORDER_RESERVED, { reserved: qty }, ctx, `reserved ${qty}`);
  }

  /** Goods left the warehouse: stock and reservation both drop. */
  async commit(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    assertPositive(qty);
    const d = { stock: -qty, reserved: -qty };
    const row = await this.move(manager, { warehouseId, variantId }, d);
    if (!row) throw new ConflictException(`Reservation for variant ${variantId} at warehouse ${warehouseId} is missing`);
    await this.log(manager, row, InventoryChangeType.ORDER_FULFILLED, d, ctx);
  }

  /** Cancelled before dispatch: reservation returns to available. */
  async release(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    assertPositive(qty);
    const row = await this.move(manager, { warehouseId, variantId }, { reserved: -qty });
    if (!row) throw new ConflictException(`Reservation for variant ${variantId} at warehouse ${warehouseId} is missing`);
    await this.log(manager, row, InventoryChangeType.ORDER_CANCELLED, { reserved: -qty }, ctx, `released ${qty}`);
  }

  /**
   * Courier return (RTO) arrived back at the origin warehouse. The units go to quarantine, not
   * straight back on sale: inspection then restocks them or marks them damaged.
   */
  async receiveReturn(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    assertPositive(qty);
    const row = await this.moveCreating(manager, warehouseId, variantId, { quarantined: qty });
    await this.log(manager, row, InventoryChangeType.RETURN_RECEIVED, { quarantined: qty }, ctx);
    return row;
  }

  // ---------------------------------------------------------------- damage and inspection

  /** Sellable → damaged. Reserved units cannot be marked damaged until their order is released. */
  async markDamaged(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    return this.bucketMove(manager, warehouseId, variantId, { stock: -qty, damaged: qty }, qty, InventoryChangeType.MARKED_DAMAGED, ctx,
      `Only unreserved sellable units can be marked damaged`);
  }

  /** Sellable → quarantined (held for inspection). */
  async quarantine(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    return this.bucketMove(manager, warehouseId, variantId, { stock: -qty, quarantined: qty }, qty, InventoryChangeType.QUARANTINED, ctx,
      `Only unreserved sellable units can be quarantined`);
  }

  /** Inspection done: quarantined → sellable (restock) or damaged. */
  async releaseQuarantine(
    manager: EntityManager,
    warehouseId: string,
    variantId: string,
    qty: number,
    to: 'SELLABLE' | 'DAMAGED',
    ctx: StockMovementContext,
  ) {
    const d = to === 'SELLABLE' ? { quarantined: -qty, stock: qty } : { quarantined: -qty, damaged: qty };
    return this.bucketMove(manager, warehouseId, variantId, d, qty, InventoryChangeType.QUARANTINE_RELEASED, ctx,
      `Not that many units are in quarantine here`, to === 'SELLABLE' ? 'restocked' : 'to damaged');
  }

  /** Damaged units leave the warehouse (disposed, returned to vendor). */
  async writeOffDamaged(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    return this.bucketMove(manager, warehouseId, variantId, { damaged: -qty }, qty, InventoryChangeType.WRITTEN_OFF, ctx,
      `Not that many damaged units are recorded here`);
  }

  // ---------------------------------------------------------------- transfers (FR-INV-003)

  /** Approved transfer: hold source units so they cannot be sold meanwhile. */
  async reserveForTransfer(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    return this.bucketMove(manager, warehouseId, variantId, { reserved: qty }, qty, InventoryChangeType.TRANSFER_RESERVED, ctx,
      `Not enough available stock at the source warehouse`);
  }

  async releaseTransferReservation(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    return this.bucketMove(manager, warehouseId, variantId, { reserved: -qty }, qty, InventoryChangeType.TRANSFER_RELEASED, ctx,
      `The transfer's reservation is missing at the source warehouse`);
  }

  /** Dispatch: reserved units leave the source and become in transit at the destination. */
  async dispatchTransfer(
    manager: EntityManager,
    sourceId: string,
    destinationId: string,
    variantId: string,
    qty: number,
    ctx: StockMovementContext,
  ) {
    await this.bucketMove(manager, sourceId, variantId, { stock: -qty, reserved: -qty }, qty, InventoryChangeType.TRANSFER_OUT, ctx,
      `The transfer's reservation is missing at the source warehouse`);
    assertPositive(qty);
    const row = await this.moveCreating(manager, destinationId, variantId, { inTransit: qty });
    await this.log(manager, row, InventoryChangeType.TRANSFER_OUT, { inTransit: qty }, ctx, `in transit ${qty}`);
  }

  /** Receipt at the destination: in transit → sellable and/or damaged. */
  async receiveTransfer(
    manager: EntityManager,
    destinationId: string,
    variantId: string,
    good: number,
    damaged: number,
    ctx: StockMovementContext,
  ) {
    assertInt(good, 'received quantity');
    assertInt(damaged, 'damaged quantity');
    if (good < 0 || damaged < 0 || good + damaged === 0) throw new BadRequestException('Enter the units received');
    const d = { inTransit: -(good + damaged), stock: good, damaged };
    const row = await this.move(manager, { warehouseId: destinationId, variantId }, d);
    if (!row) throw new BadRequestException('More units were entered than are in transit on this transfer');
    await this.log(manager, row, InventoryChangeType.TRANSFER_IN, d, ctx);
  }

  /** Closing a transfer: units still in transit that never arrived. */
  async writeOffInTransit(manager: EntityManager, destinationId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    return this.bucketMove(manager, destinationId, variantId, { inTransit: -qty }, qty, InventoryChangeType.TRANSFER_DISCREPANCY, ctx,
      `Not that many units are in transit`);
  }

  // ---------------------------------------------------------------- admin operations

  /**
   * Add/remove sellable units at one warehouse (creates the row on first stock-in).
   * Removing below the reserved quantity is refused.
   */
  async adjust(
    manager: EntityManager,
    warehouseId: string,
    variantId: string,
    delta: number,
    ctx: StockMovementContext & { changeType?: InventoryChangeType; shelfLocation?: string | null },
  ) {
    assertInt(delta, 'delta');
    const warehouse = await this.assertTargets(manager, warehouseId, variantId);
    const row = delta >= 0
      ? await this.moveCreating(manager, warehouseId, variantId, { stock: delta })
      : await this.move(manager, { warehouseId, variantId }, { stock: delta });
    if (!row) {
      throw new BadRequestException(
        `Cannot remove ${-delta} units from ${warehouse.code}: that would leave less stock than is reserved for open orders`,
      );
    }
    if (ctx.shelfLocation) {
      await manager.update(WarehouseInventory, row.id, { shelfLocation: ctx.shelfLocation });
    }
    await this.log(
      manager,
      row,
      ctx.changeType ?? (delta >= 0 ? InventoryChangeType.RESTOCK : InventoryChangeType.MANUAL_ADJUSTMENT),
      { stock: delta },
      ctx,
    );
    return { ...row, shelfLocation: ctx.shelfLocation ?? null };
  }

  /** Set the absolute sellable on-hand quantity at one warehouse. */
  async setStock(
    manager: EntityManager,
    warehouseId: string,
    variantId: string,
    stockQty: number,
    ctx: StockMovementContext & { shelfLocation?: string | null },
  ) {
    assertInt(stockQty, 'stockQty');
    const current = await manager.findOne(WarehouseInventory, {
      where: { warehouseId, variantId },
      lock: { mode: 'pessimistic_write' },
    });
    const delta = stockQty - (current?.stockQty ?? 0);
    if (delta === 0) {
      if (current && ctx.shelfLocation !== undefined) {
        await manager.update(WarehouseInventory, current.id, { shelfLocation: ctx.shelfLocation });
      }
      return current
        ? { ...current, shelfLocation: ctx.shelfLocation ?? current.shelfLocation }
        : this.adjust(manager, warehouseId, variantId, 0, ctx);
    }
    return this.adjust(manager, warehouseId, variantId, delta, {
      ...ctx,
      changeType: InventoryChangeType.MANUAL_ADJUSTMENT,
    });
  }

  // ---------------------------------------------------------------- internals

  private async bucketMove(
    manager: EntityManager,
    warehouseId: string,
    variantId: string,
    d: BucketDeltas,
    qty: number,
    type: InventoryChangeType,
    ctx: StockMovementContext,
    failure: string,
    detail?: string,
  ) {
    assertPositive(qty);
    const row = await this.move(manager, { warehouseId, variantId }, d);
    if (!row) throw new BadRequestException(failure);
    await this.log(manager, row, type, d, ctx, detail);
    return row;
  }

  /**
   * Guarded atomic update; returns the post-update row, or null when the row is missing or the
   * result would break an invariant (a bucket below zero, or reserved above stock).
   *
   * Plain SQL on purpose: TypeORM's UpdateQueryBuilder silently drops RETURNING for
   * column-name lists, which would make every successful update look like a failed guard.
   */
  private async move(manager: EntityManager, where: RowKey, d: BucketDeltas): Promise<StockRowSnapshot | null> {
    const v = [d.stock ?? 0, d.reserved ?? 0, d.damaged ?? 0, d.quarantined ?? 0, d.inTransit ?? 0];
    v.forEach((n) => assertInt(n, 'quantity'));
    const [keySql, keyParams] =
      'id' in where
        ? ['id = $6', [where.id]]
        : ['warehouse_id = $6 AND variant_id = $7', [where.warehouseId, where.variantId]];
    // For UPDATE, TypeORM's postgres driver returns [rows, rowCount].
    const [rows] = (await manager.query(
      `UPDATE warehouse_inventory
          SET stock_qty = stock_qty + $1, reserved_qty = reserved_qty + $2, damaged_qty = damaged_qty + $3,
              quarantined_qty = quarantined_qty + $4, in_transit_qty = in_transit_qty + $5, updated_at = now()
        WHERE ${keySql}
          AND stock_qty + $1 >= 0 AND reserved_qty + $2 >= 0 AND reserved_qty + $2 <= stock_qty + $1
          AND damaged_qty + $3 >= 0 AND quarantined_qty + $4 >= 0 AND in_transit_qty + $5 >= 0
        RETURNING id, variant_id, warehouse_id, stock_qty, reserved_qty, damaged_qty, quarantined_qty, in_transit_qty`,
      [...v, ...keyParams],
    )) as [Array<Record<string, unknown>>, number];
    if (!rows[0]) return null;
    if (v[0] || v[1]) await this.bumpVariant(manager, rows[0].variant_id as string, v[0], v[1]);
    return this.toSnapshot(rows[0]);
  }

  /** Like move(), creating the stock row first when it does not exist. For non-negative deltas only. */
  private async moveCreating(manager: EntityManager, warehouseId: string, variantId: string, d: BucketDeltas) {
    const variant = await manager.findOne(ProductVariant, { where: { id: variantId } });
    if (!variant) throw new NotFoundException('Product variant not found');
    await manager.query(
      `INSERT INTO warehouse_inventory (warehouse_id, variant_id, product_id, stock_qty, reserved_qty)
       VALUES ($1, $2, $3, 0, 0)
       ON CONFLICT ON CONSTRAINT uq_warehouse_inventory_warehouse_variant DO NOTHING`,
      [warehouseId, variantId, variant.productId],
    );
    const row = await this.move(manager, { warehouseId, variantId }, d);
    if (!row) throw new ConflictException('Stock row could not be updated');
    return row;
  }

  private async assertTargets(manager: EntityManager, warehouseId: string, variantId: string) {
    const warehouse = await manager.findOne(Warehouse, { where: { id: warehouseId } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');
    const variant = await manager.count(ProductVariant, { where: { id: variantId } });
    if (!variant) throw new NotFoundException('Product variant not found');
    return warehouse;
  }

  private async bumpVariant(manager: EntityManager, variantId: string, stockDelta: number, reservedDelta: number) {
    await manager
      .createQueryBuilder()
      .update(ProductVariant)
      .set({
        stockQuantity: () => `stock_quantity + (${Math.trunc(stockDelta)})`,
        reservedQuantity: () => `reserved_quantity + (${Math.trunc(reservedDelta)})`,
      })
      .where('id = :variantId', { variantId })
      .execute();
  }

  private async log(
    manager: EntityManager,
    row: StockRowSnapshot,
    changeType: InventoryChangeType,
    d: BucketDeltas,
    ctx: StockMovementContext,
    detail?: string,
  ) {
    const stock = d.stock ?? 0;
    await manager.save(
      InventoryLog,
      manager.create(InventoryLog, {
        variantId: row.variantId,
        warehouseId: row.warehouseId,
        changeType,
        delta: stock,
        reservedDelta: d.reserved ?? 0,
        damagedDelta: d.damaged ?? 0,
        quarantinedDelta: d.quarantined ?? 0,
        inTransitDelta: d.inTransit ?? 0,
        previousStock: row.stockQty - stock,
        newStock: row.stockQty,
        reason: (detail ? `${ctx.reason} (${detail})` : ctx.reason).slice(0, 255),
        actorAdminId: ctx.actorAdminId ?? null,
        referenceType: ctx.referenceType ?? null,
        referenceId: ctx.referenceId ?? null,
      }),
    );
  }

  private toSnapshot(raw: Record<string, unknown>): StockRowSnapshot {
    return {
      id: raw.id as string,
      variantId: raw.variant_id as string,
      warehouseId: raw.warehouse_id as string,
      stockQty: Number(raw.stock_qty),
      reservedQty: Number(raw.reserved_qty),
      damagedQty: Number(raw.damaged_qty ?? 0),
      quarantinedQty: Number(raw.quarantined_qty ?? 0),
      inTransitQty: Number(raw.in_transit_qty ?? 0),
    };
  }
}
