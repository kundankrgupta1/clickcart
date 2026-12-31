import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InventoryChangeType, ProductVariant, Warehouse, WarehouseInventory } from '../../database/entities';
import { isCategorySupported } from '../fulfillment/warehouse-selector.service';
import { WarehouseStockService } from '../fulfillment/warehouse-stock.service';
import {
  AdjustStockDto,
  CatalogSearchDto,
  CycleCountDto,
  InventoryLogQueryDto,
  ReceiveStockDto,
  UpdateStockRowDto,
  WmsStockQueryDto,
} from './dto/wms.dto';
import { WmsContext } from './wms-access.guard';

const escapeLike = (s: string) => `%${s.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;

/**
 * Stock of ONE warehouse. Every quantity change goes through WarehouseStockService
 * (guarded SQL + inventory log + variant totals), with the employee as the actor.
 * Products/SKUs themselves are created only in the admin panel.
 */
@Injectable()
export class WmsInventoryService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly stock: WarehouseStockService,
  ) {}

  async list(ctx: WmsContext, query: WmsStockQueryDto) {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const params: unknown[] = [ctx.warehouseId];
    let where = 'inv.warehouse_id = $1';
    if (query.q?.trim()) {
      params.push(escapeLike(query.q));
      where += ` AND (v.sku ILIKE $${params.length} OR p.title ILIKE $${params.length})`;
    }
    if (query.filter === 'out') where += ' AND inv.stock_qty - inv.reserved_qty <= 0';
    if (query.filter === 'low') {
      where += ' AND inv.stock_qty - inv.reserved_qty > 0 AND inv.stock_qty - inv.reserved_qty <= inv.reorder_level';
    }

    const from = `FROM warehouse_inventory inv
      JOIN product_variants v ON v.id = inv.variant_id
      JOIN products p ON p.id = inv.product_id
      WHERE ${where}`;
    const [{ total }] = await this.dataSource.query(`SELECT COUNT(*)::int AS total ${from}`, params);
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT inv.id, inv.variant_id, inv.product_id, inv.stock_qty, inv.reserved_qty, inv.shelf_location,
              inv.reorder_level, inv.updated_at, v.sku, v.attributes, v.is_active AS variant_active,
              p.title, p.status AS product_status,
              (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id
                ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS image_url
       ${from}
       ORDER BY (inv.stock_qty - inv.reserved_qty) <= inv.reorder_level DESC, inv.shelf_location NULLS LAST, v.sku
       LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return { total, limit, offset, items: rows.map((r) => this.toRow(r)) };
  }

  /** SKUs this warehouse may stock (its categories), with current stock here if any. */
  async catalogSearch(ctx: WmsContext, query: CatalogSearchDto) {
    const warehouse = await this.loadWarehouse(ctx.warehouseId);
    const params: unknown[] = [ctx.warehouseId, escapeLike(query.q)];
    let categoryFilter = '';
    if (warehouse.supportedCategories?.length) {
      params.push(warehouse.supportedCategories);
      categoryFilter = `AND p.category_id = ANY($3::uuid[])`;
    }
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT v.id AS variant_id, v.sku, v.attributes, v.is_active AS variant_active,
              p.id AS product_id, p.title, p.status AS product_status,
              inv.id, inv.stock_qty, inv.reserved_qty, inv.shelf_location, inv.reorder_level, inv.updated_at,
              (SELECT pi.url FROM product_images pi WHERE pi.product_id = p.id
                ORDER BY pi.is_primary DESC, pi.sort_order ASC LIMIT 1) AS image_url
         FROM product_variants v
         JOIN products p ON p.id = v.product_id
         LEFT JOIN warehouse_inventory inv ON inv.variant_id = v.id AND inv.warehouse_id = $1
        WHERE (v.sku ILIKE $2 OR p.title ILIKE $2) AND p.status <> 'ARCHIVED' ${categoryFilter}
        ORDER BY p.title, v.sku
        LIMIT 25`,
      params,
    );
    return rows.map((r) => this.toRow(r));
  }

  /** Goods receipt (GRN / put-away): units arrive and go on a shelf. */
  async receive(ctx: WmsContext, dto: ReceiveStockDto) {
    await this.assertStockable(ctx, dto.variantId);
    await this.dataSource.transaction((manager) =>
      this.stock.adjust(manager, ctx.warehouseId, dto.variantId, dto.quantity, {
        reason: `Received${dto.reference ? ` ${dto.reference}` : ''} by ${ctx.name}`,
        actorAdminId: ctx.adminId,
        changeType: InventoryChangeType.RESTOCK,
        shelfLocation: dto.shelfLocation || undefined,
      }),
    );
    return this.getRow(ctx, dto.variantId);
  }

  /** Damage / loss / found / returns put back: +/- units with a reason code. */
  async adjust(ctx: WmsContext, dto: AdjustStockDto) {
    if (dto.delta > 0) await this.assertStockable(ctx, dto.variantId);
    else await this.getRowOrFail(ctx, dto.variantId);
    const label = dto.reasonCode.replace(/_/g, ' ').toLowerCase();
    await this.dataSource.transaction((manager) =>
      this.stock.adjust(manager, ctx.warehouseId, dto.variantId, dto.delta, {
        reason: `Adjustment (${label})${dto.note ? `: ${dto.note}` : ''} by ${ctx.name}`,
        actorAdminId: ctx.adminId,
        changeType: InventoryChangeType.MANUAL_ADJUSTMENT,
      }),
    );
    return this.getRow(ctx, dto.variantId);
  }

  /** Cycle count: set on-hand to what is physically on the shelf. */
  async count(ctx: WmsContext, dto: CycleCountDto) {
    const row = await this.getRowOrFail(ctx, dto.variantId);
    if (dto.countedQty < row.reservedQty) {
      throw new BadRequestException(
        `${row.reservedQty} units are reserved for open orders here; a count of ${dto.countedQty} cannot be ` +
          'saved until those orders are cancelled or the missing units are found',
      );
    }
    await this.dataSource.transaction((manager) =>
      this.stock.setStock(manager, ctx.warehouseId, dto.variantId, dto.countedQty, {
        reason: `Cycle count ${row.stockQty} -> ${dto.countedQty}${dto.note ? `: ${dto.note}` : ''} by ${ctx.name}`,
        actorAdminId: ctx.adminId,
      }),
    );
    return this.getRow(ctx, dto.variantId);
  }

  async updateRow(ctx: WmsContext, variantId: string, dto: UpdateStockRowDto) {
    const row = await this.getRowOrFail(ctx, variantId);
    const patch: Partial<WarehouseInventory> = {};
    if (dto.shelfLocation !== undefined) patch.shelfLocation = dto.shelfLocation || null;
    if (dto.reorderLevel !== undefined) patch.reorderLevel = dto.reorderLevel;
    if (Object.keys(patch).length) {
      await this.dataSource.getRepository(WarehouseInventory).update(row.id, patch);
    }
    return this.getRow(ctx, variantId);
  }

  async logs(ctx: WmsContext, query: InventoryLogQueryDto) {
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;
    const params: unknown[] = [ctx.warehouseId];
    let where = 'l.warehouse_id = $1';
    if (query.variantId) {
      params.push(query.variantId);
      where += ` AND l.variant_id = $2`;
    }
    const [{ total }] = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total FROM inventory_logs l WHERE ${where}`,
      params,
    );
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT l.id, l.variant_id, l.change_type, l.delta, l.previous_stock, l.new_stock, l.reason, l.created_at,
              v.sku, p.title, a.name AS actor_name
         FROM inventory_logs l
         JOIN product_variants v ON v.id = l.variant_id
         JOIN products p ON p.id = v.product_id
         LEFT JOIN admins a ON a.id = l.actor_admin_id
        WHERE ${where}
        ORDER BY l.created_at DESC
        LIMIT ${limit} OFFSET ${offset}`,
      params,
    );
    return {
      total,
      limit,
      offset,
      items: rows.map((r) => ({
        id: r.id,
        variantId: r.variant_id,
        sku: r.sku,
        productTitle: r.title,
        changeType: r.change_type,
        delta: Number(r.delta),
        previousStock: Number(r.previous_stock),
        newStock: Number(r.new_stock),
        reason: r.reason,
        actorName: r.actor_name ?? null,
        createdAt: r.created_at,
      })),
    };
  }

  // ---------------------------------------------------------------- internals

  private async getRow(ctx: WmsContext, variantId: string) {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT inv.id, inv.variant_id, inv.product_id, inv.stock_qty, inv.reserved_qty, inv.shelf_location,
              inv.reorder_level, inv.updated_at, v.sku, v.attributes, v.is_active AS variant_active,
              p.title, p.status AS product_status, NULL AS image_url
         FROM warehouse_inventory inv
         JOIN product_variants v ON v.id = inv.variant_id
         JOIN products p ON p.id = inv.product_id
        WHERE inv.warehouse_id = $1 AND inv.variant_id = $2`,
      [ctx.warehouseId, variantId],
    );
    if (!rows[0]) throw new NotFoundException('This SKU has no stock record in your warehouse');
    return this.toRow(rows[0]);
  }

  private async getRowOrFail(ctx: WmsContext, variantId: string) {
    const row = await this.dataSource
      .getRepository(WarehouseInventory)
      .findOne({ where: { warehouseId: ctx.warehouseId, variantId } });
    if (!row) throw new NotFoundException('This SKU has no stock record in your warehouse');
    return row;
  }

  private async assertStockable(ctx: WmsContext, variantId: string) {
    const variant = await this.dataSource
      .getRepository(ProductVariant)
      .findOne({ where: { id: variantId }, relations: ['product'] });
    if (!variant) throw new NotFoundException('SKU not found in the catalogue');
    const warehouse = await this.loadWarehouse(ctx.warehouseId);
    if (!isCategorySupported(warehouse, variant.product.categoryId)) {
      throw new BadRequestException(`${warehouse.code} is not set up to stock this product's category`);
    }
  }

  private async loadWarehouse(id: string) {
    const w = await this.dataSource.getRepository(Warehouse).findOne({ where: { id } });
    if (!w) throw new NotFoundException('Warehouse not found');
    return w;
  }

  private toRow(r: Record<string, unknown>) {
    const stockQty = Number(r.stock_qty ?? 0);
    const reservedQty = Number(r.reserved_qty ?? 0);
    const reorderLevel = r.reorder_level == null ? null : Number(r.reorder_level);
    const available = stockQty - reservedQty;
    return {
      id: (r.id as string | null) ?? null,
      variantId: r.variant_id as string,
      productId: r.product_id as string,
      sku: r.sku as string,
      attributes: (r.attributes as Record<string, string>) ?? {},
      productTitle: r.title as string,
      productStatus: r.product_status as string,
      variantActive: Boolean(r.variant_active),
      imageUrl: (r.image_url as string | null) ?? null,
      stocked: r.id != null,
      stockQty,
      reservedQty,
      availableQty: available,
      shelfLocation: (r.shelf_location as string | null) ?? null,
      reorderLevel,
      health: r.id == null ? 'NONE' : available <= 0 ? 'OUT' : reorderLevel != null && available <= reorderLevel ? 'LOW' : 'OK',
      updatedAt: (r.updated_at as Date | null) ?? null,
    };
  }
}
