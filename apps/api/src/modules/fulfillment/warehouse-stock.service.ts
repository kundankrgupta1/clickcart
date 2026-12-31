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
  variantId: string;
  warehouseId: string;
  stockQty: number;
  reservedQty: number;
}

export interface StockMovementContext {
  reason: string;
  actorAdminId?: string | null;
}

const assertInt = (n: number, label: string) => {
  if (!Number.isInteger(n)) throw new BadRequestException(`${label} must be an integer`);
};

/**
 * The only place that writes `warehouse_inventory`. Every change is a single guarded
 * UPDATE (`... WHERE stock_qty - reserved_qty >= :qty`), so stock can never go negative or
 * be double-reserved even under concurrency. The variant's aggregate
 * stock_quantity / reserved_quantity are moved by the same deltas in the same transaction.
 *
 * All methods take the caller's EntityManager: they must run inside a transaction.
 */
@Injectable()
export class WarehouseStockService {
  // ---------------------------------------------------------------- order lifecycle

  /** Checkout: available → reserved. Throws ConflictException if stock moved meanwhile. */
  async reserve(manager: EntityManager, inventoryId: string, qty: number, ctx: StockMovementContext) {
    const row = await this.bump(manager, { id: inventoryId }, 0, qty, 'available', qty);
    if (!row) {
      throw new ConflictException('Stock changed while placing your order. Please review your bag and try again.');
    }
    await this.bumpVariant(manager, row.variantId, 0, qty);
    await this.log(manager, row, InventoryChangeType.ORDER_RESERVED, 0, row.stockQty, ctx, `reserved ${qty}`);
  }

  /** Goods left the warehouse: stock and reservation both drop. */
  async commit(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    const row = await this.bump(manager, { warehouseId, variantId }, -qty, -qty, 'reserved', qty);
    if (!row) {
      throw new ConflictException(`Reservation for variant ${variantId} at warehouse ${warehouseId} is missing`);
    }
    await this.bumpVariant(manager, variantId, -qty, -qty);
    await this.log(manager, row, InventoryChangeType.ORDER_FULFILLED, -qty, row.stockQty + qty, ctx);
  }

  /** Cancelled before dispatch: reservation returns to available. */
  async release(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    const row = await this.bump(manager, { warehouseId, variantId }, 0, -qty, 'reserved', qty);
    if (!row) {
      throw new ConflictException(`Reservation for variant ${variantId} at warehouse ${warehouseId} is missing`);
    }
    await this.bumpVariant(manager, variantId, 0, -qty);
    await this.log(manager, row, InventoryChangeType.ORDER_CANCELLED, 0, row.stockQty, ctx, `released ${qty}`);
  }

  /** RTO received back at the origin warehouse. */
  async returnToStock(manager: EntityManager, warehouseId: string, variantId: string, qty: number, ctx: StockMovementContext) {
    const row = await this.upsertDelta(manager, warehouseId, variantId, qty);
    await this.log(manager, row, InventoryChangeType.RESTOCK, qty, row.stockQty - qty, ctx);
  }

  // ---------------------------------------------------------------- admin operations

  /**
   * Add/remove units at one warehouse (creates the row on first stock-in).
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
    const row = await this.upsertDelta(manager, warehouseId, variantId, delta, ctx.shelfLocation);
    await this.log(
      manager,
      row,
      ctx.changeType ?? (delta >= 0 ? InventoryChangeType.RESTOCK : InventoryChangeType.MANUAL_ADJUSTMENT),
      delta,
      row.stockQty - delta,
      ctx,
    );
    return row;
  }

  /** Set the absolute on-hand quantity at one warehouse. */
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
        : this.upsertDelta(manager, warehouseId, variantId, 0, ctx.shelfLocation);
    }
    return this.adjust(manager, warehouseId, variantId, delta, {
      ...ctx,
      changeType: InventoryChangeType.MANUAL_ADJUSTMENT,
    });
  }

  // ---------------------------------------------------------------- internals

  /**
   * Guarded atomic update; returns the post-update row, or null if the guard failed.
   * guard 'available': requires stock_qty - reserved_qty >= qty (reserving)
   * guard 'reserved' : requires reserved_qty >= qty (committing / releasing)
   *
   * Plain SQL on purpose: TypeORM's UpdateQueryBuilder silently drops RETURNING for
   * column-name lists, which would make every successful update look like a failed guard.
   */
  private async bump(
    manager: EntityManager,
    where: { id: string } | { warehouseId: string; variantId: string },
    stockDelta: number,
    reservedDelta: number,
    guard: 'available' | 'reserved',
    qty: number,
  ): Promise<StockRowSnapshot | null> {
    assertInt(qty, 'quantity');
    assertInt(stockDelta, 'stockDelta');
    assertInt(reservedDelta, 'reservedDelta');
    if (qty <= 0) throw new BadRequestException('quantity must be positive');

    const guardSql = guard === 'available' ? 'stock_qty - reserved_qty >= $3' : 'reserved_qty >= $3';
    const [keySql, keyParams] =
      'id' in where
        ? ['id = $4', [where.id]]
        : ['warehouse_id = $4 AND variant_id = $5', [where.warehouseId, where.variantId]];
    // For UPDATE, TypeORM's postgres driver returns [rows, rowCount].
    const [rows] = (await manager.query(
      `UPDATE warehouse_inventory
          SET stock_qty = stock_qty + $1, reserved_qty = reserved_qty + $2, updated_at = now()
        WHERE ${guardSql} AND ${keySql}
        RETURNING variant_id, warehouse_id, stock_qty, reserved_qty`,
      [stockDelta, reservedDelta, qty, ...keyParams],
    )) as [Array<Record<string, unknown>>, number];
    return rows[0] ? this.toSnapshot(rows[0]) : null;
  }

  /** Insert-or-increment a stock row (stock only). Refuses to drop below reserved. */
  private async upsertDelta(
    manager: EntityManager,
    warehouseId: string,
    variantId: string,
    delta: number,
    shelfLocation?: string | null,
  ): Promise<StockRowSnapshot & { shelfLocation: string | null }> {
    const variant = await manager.findOne(ProductVariant, { where: { id: variantId } });
    if (!variant) throw new NotFoundException('Product variant not found');
    const warehouse = await manager.findOne(Warehouse, { where: { id: warehouseId } });
    if (!warehouse) throw new NotFoundException('Warehouse not found');

    const rows: Array<Record<string, unknown>> = await manager.query(
      `INSERT INTO warehouse_inventory (warehouse_id, variant_id, product_id, stock_qty, reserved_qty, shelf_location)
       VALUES ($1, $2, $3, GREATEST($4::int, 0), 0, $5)
       ON CONFLICT ON CONSTRAINT uq_warehouse_inventory_warehouse_variant
       DO UPDATE SET stock_qty = warehouse_inventory.stock_qty + $4::int,
                     shelf_location = COALESCE($5, warehouse_inventory.shelf_location),
                     updated_at = now()
         WHERE warehouse_inventory.stock_qty + $4::int >= warehouse_inventory.reserved_qty
       RETURNING variant_id, warehouse_id, stock_qty, reserved_qty, shelf_location, (xmax = 0) AS inserted`,
      [warehouseId, variantId, variant.productId, delta, shelfLocation ?? null],
    );
    const raw = rows[0];
    if (!raw || (raw.inserted && delta < 0)) {
      throw new BadRequestException(
        `Cannot remove ${-delta} units from ${warehouse.code}: that would leave less stock than is reserved for open orders`,
      );
    }
    await this.bumpVariant(manager, variantId, delta, 0);
    return { ...this.toSnapshot(raw), shelfLocation: (raw.shelf_location as string | null) ?? null };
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
    delta: number,
    previousStock: number,
    ctx: StockMovementContext,
    detail?: string,
  ) {
    await manager.save(
      InventoryLog,
      manager.create(InventoryLog, {
        variantId: row.variantId,
        warehouseId: row.warehouseId,
        changeType,
        delta,
        previousStock,
        newStock: row.stockQty,
        reason: (detail ? `${ctx.reason} (${detail})` : ctx.reason).slice(0, 255),
        actorAdminId: ctx.actorAdminId ?? null,
      }),
    );
  }

  private toSnapshot(raw: Record<string, unknown>): StockRowSnapshot {
    return {
      variantId: raw.variant_id as string,
      warehouseId: raw.warehouse_id as string,
      stockQty: Number(raw.stock_qty),
      reservedQty: Number(raw.reserved_qty),
    };
  }
}
