import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Brackets, DataSource, EntityManager, In } from 'typeorm';
import {
  Admin,
  Order,
  OrderShipment,
  OrderStatus,
  PaymentProvider,
  PaymentStatus,
  ShipmentStatus,
  WarehouseInventory,
} from '../../database/entities';
import { ShipmentLifecycleService } from '../fulfillment/shipment-lifecycle.service';
import { OrdersService, ShipmentRollUp } from '../orders/orders.service';
import {
  ALL_WMS_SHIPMENT_STATUSES,
  DispatchShipmentDto,
  OPEN_SHIPMENT_STATUSES,
  PackShipmentDto,
  ShipmentQueryDto,
} from './dto/wms.dto';
import { WmsContext } from './wms-access.guard';

const IST = 'Asia/Kolkata';

/**
 * Outbound flow inside one fulfilment centre:
 *   PENDING --start picking--> PICKING --picked--> PICKED --pack--> PACKED --dispatch--> PICKED_UP
 * Only PAID orders appear (unpaid checkouts keep their reservation but are not worked on).
 * Dispatch commits the reservation (on-hand stock drops) and moves the order forward.
 */
@Injectable()
export class WmsFulfilmentService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly lifecycle: ShipmentLifecycleService,
    private readonly orders: OrdersService,
  ) {}

  // ---------------------------------------------------------------- dashboard

  async dashboard(ctx: WmsContext) {
    const w = ctx.warehouseId;
    const byStatus: Array<{ status: ShipmentStatus; count: string }> = await this.dataSource.query(
      `SELECT s.shipment_status AS status, COUNT(*) AS count
         FROM order_shipments s JOIN orders o ON o.id = s.order_id
        WHERE s.warehouse_id = $1 AND (o.payment_status = $2 OR o.payment_provider = 'COD')
          AND s.shipment_status IN ('PENDING','PICKING','PICKED','PACKED')
        GROUP BY s.shipment_status`,
      [w, PaymentStatus.PAID],
    );
    const queue: Record<string, number> = { PENDING: 0, PICKING: 0, PICKED: 0, PACKED: 0 };
    for (const r of byStatus) queue[r.status] = Number(r.count);

    const [today] = await this.dataSource.query(
      `SELECT
         COUNT(*) FILTER (WHERE (dispatched_at AT TIME ZONE '${IST}')::date = (now() AT TIME ZONE '${IST}')::date) AS dispatched_today,
         COUNT(*) FILTER (WHERE (packed_at AT TIME ZONE '${IST}')::date = (now() AT TIME ZONE '${IST}')::date) AS packed_today
       FROM order_shipments WHERE warehouse_id = $1`,
      [w],
    );
    const [oldest] = await this.dataSource.query(
      `SELECT MIN(s.created_at) AS oldest
         FROM order_shipments s JOIN orders o ON o.id = s.order_id
        WHERE s.warehouse_id = $1 AND (o.payment_status = $2 OR o.payment_provider = 'COD') AND s.shipment_status = 'PENDING'`,
      [w, PaymentStatus.PAID],
    );
    const [stock] = await this.dataSource.query(
      `SELECT COUNT(*) AS skus,
              COALESCE(SUM(stock_qty), 0) AS on_hand,
              COALESCE(SUM(reserved_qty), 0) AS reserved,
              COUNT(*) FILTER (WHERE stock_qty - reserved_qty <= 0) AS out_of_stock,
              COUNT(*) FILTER (WHERE stock_qty - reserved_qty > 0 AND stock_qty - reserved_qty <= reorder_level) AS low_stock
         FROM warehouse_inventory WHERE warehouse_id = $1`,
      [w],
    );
    const [staff] = await this.dataSource.query(
      `SELECT COUNT(*) FILTER (WHERE is_active) AS active, COUNT(*) AS total FROM admins WHERE warehouse_id = $1`,
      [w],
    );

    return {
      warehouse: { id: w, code: ctx.warehouseCode, name: ctx.warehouseName, city: ctx.warehouseCity },
      queue,
      oldestPendingAt: oldest?.oldest ?? null,
      dispatchedToday: Number(today.dispatched_today),
      packedToday: Number(today.packed_today),
      stock: {
        skus: Number(stock.skus),
        onHand: Number(stock.on_hand),
        reserved: Number(stock.reserved),
        available: Number(stock.on_hand) - Number(stock.reserved),
        outOfStock: Number(stock.out_of_stock),
        lowStock: Number(stock.low_stock),
      },
      staff: { active: Number(staff.active), total: Number(staff.total) },
    };
  }

  // ---------------------------------------------------------------- queue

  async listShipments(ctx: WmsContext, query: ShipmentQueryDto) {
    const statuses = this.parseStatuses(query.status);
    const onlyOpen = statuses.every((s) => (OPEN_SHIPMENT_STATUSES as readonly string[]).includes(s));
    const limit = query.limit ?? 50;
    const offset = query.offset ?? 0;

    const qb = this.dataSource
      .getRepository(OrderShipment)
      .createQueryBuilder('s')
      .innerJoin('s.order', 'o')
      .addSelect([
        'o.id',
        'o.orderNumber',
        'o.customerName',
        'o.shippingAddress',
        'o.status',
        'o.createdAt',
      ])
      .leftJoinAndSelect('s.items', 'i')
      .where('s.warehouseId = :w', { w: ctx.warehouseId })
      .andWhere("(o.paymentStatus = :paid OR o.paymentProvider = 'COD')", { paid: PaymentStatus.PAID })
      .andWhere('s.shipmentStatus IN (:...statuses)', { statuses });

    if (query.q?.trim()) {
      const q = `%${query.q.trim().replace(/[%_\\]/g, (m) => `\\${m}`)}%`;
      qb.andWhere(
        new Brackets((b) =>
          b
            .where('o.orderNumber ILIKE :q', { q })
            .orWhere('s.shipmentNumber ILIKE :q', { q })
            .orWhere('s.awbNumber ILIKE :q', { q })
            .orWhere('o.customerName ILIKE :q', { q }),
        ),
      );
    }
    if (query.dispatchedOn) {
      qb.andWhere(`(s.dispatchedAt AT TIME ZONE '${IST}')::date = :day`, { day: query.dispatchedOn });
    }

    // Open work: oldest first (FIFO). History: most recent first.
    qb.orderBy('s.createdAt', onlyOpen ? 'ASC' : 'DESC').skip(offset).take(limit);
    const [rows, total] = await qb.getManyAndCount();

    return {
      total,
      limit,
      offset,
      items: rows.map((s) => ({
        id: s.id,
        shipmentNumber: s.shipmentNumber,
        shipmentStatus: s.shipmentStatus,
        createdAt: s.createdAt,
        estimatedDeliveryDate: s.estimatedDeliveryDate,
        courierName: s.courierName,
        awbNumber: s.awbNumber,
        dispatchedAt: s.dispatchedAt,
        packageWeightGrams: s.packageWeightGrams,
        lineCount: s.items.length,
        units: s.items.reduce((n, i) => n + i.quantity, 0),
        order: {
          id: s.order.id,
          orderNumber: s.order.orderNumber,
          customerName: s.order.customerName,
          city: s.order.shippingAddress?.city ?? '',
          postalCode: s.order.shippingAddress?.postalCode ?? '',
          createdAt: s.order.createdAt,
        },
      })),
    };
  }

  /** Full parcel for picking / packing slip: lines with shelf locations, address, who did what. */
  async getShipment(ctx: WmsContext, shipmentId: string) {
    const s = await this.dataSource.getRepository(OrderShipment).findOne({
      where: { id: shipmentId, warehouseId: ctx.warehouseId },
      relations: ['items', 'order'],
    });
    if (!s || (s.order.paymentStatus !== PaymentStatus.PAID && s.order.paymentProvider !== PaymentProvider.COD)) {
      throw new NotFoundException('Shipment not found in this warehouse');
    }

    const variantIds = s.items.map((i) => i.variantId).filter((v): v is string => !!v);
    const stockRows = variantIds.length
      ? await this.dataSource.getRepository(WarehouseInventory).find({
          where: { warehouseId: ctx.warehouseId, variantId: In(variantIds) },
        })
      : [];
    const shelfOf = new Map(stockRows.map((r) => [r.variantId, r.shelfLocation]));

    const actorIds = [s.pickedByAdminId, s.packedByAdminId, s.dispatchedByAdminId].filter((v): v is string => !!v);
    const actors = actorIds.length
      ? await this.dataSource.getRepository(Admin).find({ where: { id: In(actorIds) } })
      : [];
    const nameOf = (id: string | null) => (id ? actors.find((a) => a.id === id)?.name ?? null : null);

    const parcels = await this.dataSource.getRepository(OrderShipment).count({ where: { orderId: s.orderId } });
    const order = s.order;

    return {
      id: s.id,
      shipmentNumber: s.shipmentNumber,
      shipmentStatus: s.shipmentStatus,
      inventoryState: s.inventoryState,
      createdAt: s.createdAt,
      estimatedDeliveryDate: s.estimatedDeliveryDate,
      estimatedDeliveryLabel: s.estimatedDeliveryLabel,
      chargeableWeightKg: s.chargeableWeightKg,
      courierName: s.courierName,
      awbNumber: s.awbNumber,
      trackingUrl: s.trackingUrl,
      packageWeightGrams: s.packageWeightGrams,
      boxSize: s.boxSize,
      pickedBy: nameOf(s.pickedByAdminId),
      pickedAt: s.pickedAt,
      packedBy: nameOf(s.packedByAdminId),
      packedAt: s.packedAt,
      dispatchedBy: nameOf(s.dispatchedByAdminId),
      dispatchedAt: s.dispatchedAt,
      trackingEvents: s.trackingEvents,
      parcelsInOrder: parcels,
      order: {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        createdAt: order.createdAt,
        customerName: order.customerName,
        shippingAddress: order.shippingAddress,
      },
      items: s.items
        .map((i) => ({
          id: i.id,
          variantId: i.variantId,
          sku: i.sku,
          productTitle: i.productTitle,
          variantAttributes: i.variantAttributes,
          quantity: i.quantity,
          shelfLocation: (i.variantId && shelfOf.get(i.variantId)) || null,
        }))
        .sort((a, b) => (a.shelfLocation ?? '~').localeCompare(b.shelfLocation ?? '~') || a.sku.localeCompare(b.sku)),
    };
  }

  /** Wave pick list: every unit still to pick, grouped by SKU and walked in shelf order. */
  async picklist(ctx: WmsContext) {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT i.variant_id, i.sku, i.product_title, i.variant_attributes,
              inv.shelf_location,
              SUM(i.quantity)::int AS quantity,
              array_agg(DISTINCT s.shipment_number ORDER BY s.shipment_number) AS shipments,
              bool_or(s.shipment_status = 'PICKING') AS in_progress
         FROM order_items i
         JOIN order_shipments s ON s.id = i.shipment_id
         JOIN orders o ON o.id = s.order_id
         LEFT JOIN warehouse_inventory inv ON inv.warehouse_id = s.warehouse_id AND inv.variant_id = i.variant_id
        WHERE s.warehouse_id = $1 AND (o.payment_status = $2 OR o.payment_provider = 'COD')
          AND s.shipment_status IN ('PENDING', 'PICKING')
        GROUP BY i.variant_id, i.sku, i.product_title, i.variant_attributes, inv.shelf_location
        ORDER BY inv.shelf_location NULLS LAST, i.sku`,
      [ctx.warehouseId, PaymentStatus.PAID],
    );
    return rows.map((r) => ({
      variantId: r.variant_id,
      sku: r.sku,
      productTitle: r.product_title,
      variantAttributes: r.variant_attributes,
      shelfLocation: r.shelf_location ?? null,
      quantity: Number(r.quantity),
      shipments: r.shipments as string[],
      inProgress: Boolean(r.in_progress),
    }));
  }

  // ---------------------------------------------------------------- steps

  startPicking(ctx: WmsContext, shipmentId: string) {
    return this.step(ctx, shipmentId, [ShipmentStatus.PENDING], ShipmentStatus.PICKING, {}, 'Picking started');
  }

  markPicked(ctx: WmsContext, shipmentId: string) {
    return this.step(
      ctx,
      shipmentId,
      [ShipmentStatus.PENDING, ShipmentStatus.PICKING],
      ShipmentStatus.PICKED,
      { pickedByAdminId: ctx.adminId, pickedAt: new Date() },
      'All items picked',
    );
  }

  pack(ctx: WmsContext, shipmentId: string, dto: PackShipmentDto) {
    return this.step(
      ctx,
      shipmentId,
      [ShipmentStatus.PICKED],
      ShipmentStatus.PACKED,
      {
        packedByAdminId: ctx.adminId,
        packedAt: new Date(),
        packageWeightGrams: dto.packageWeightGrams,
        boxSize: dto.boxSize ?? null,
      },
      `Packed (${(dto.packageWeightGrams / 1000).toFixed(2)} kg${dto.boxSize ? `, ${dto.boxSize}` : ''})`,
      { customerNote: 'Your package has been packed' },
    );
  }

  async dispatch(ctx: WmsContext, shipmentId: string, dto: DispatchShipmentDto) {
    const clash = await this.dataSource.getRepository(OrderShipment).findOne({
      where: { awbNumber: dto.awbNumber },
      select: ['id', 'shipmentNumber'],
    });
    if (clash && clash.id !== shipmentId) {
      throw new ConflictException(`AWB ${dto.awbNumber} is already used on shipment ${clash.shipmentNumber}`);
    }
    return this.step(
      ctx,
      shipmentId,
      [ShipmentStatus.PACKED],
      ShipmentStatus.PICKED_UP,
      {
        courierName: dto.courierName,
        awbNumber: dto.awbNumber,
        trackingUrl: dto.trackingUrl ?? null,
        // FR-LOG-001: typed in from the courier's receipt (manual mode); never generated.
        awbSource: 'MANUAL_ENTRY',
        awbEnteredByAdminId: ctx.adminId,
        awbEnteredAt: new Date(),
        logisticsMode: 'MANUAL',
        dispatchedByAdminId: ctx.adminId,
        dispatchedAt: new Date(),
      },
      `Handed to ${dto.courierName} (AWB ${dto.awbNumber})`,
      { customerNote: `Shipped with ${dto.courierName}, AWB ${dto.awbNumber}` },
    );
  }

  /**
   * One guarded step in a single transaction: lock + validate + transition the parcel
   * (dispatch commits stock), then roll the order forward. Customer timeline / email
   * are written after commit, and only for customer-visible milestones.
   */
  private async step(
    ctx: WmsContext,
    shipmentId: string,
    allowedFrom: ShipmentStatus[],
    next: ShipmentStatus,
    patch: Partial<OrderShipment>,
    note: string,
    opts: { customerNote?: string } = {},
  ) {
    const ref = await this.dataSource.getRepository(OrderShipment).findOne({
      where: { id: shipmentId, warehouseId: ctx.warehouseId },
      select: ['id', 'shipmentNumber'],
    });
    if (!ref) throw new NotFoundException('Shipment not found in this warehouse');

    const result = await this.dataSource.transaction(async (manager) => {
      const shipment = await this.lifecycle.advanceInWarehouse(
        manager,
        shipmentId,
        ctx.warehouseId,
        allowedFrom,
        next,
        patch,
        {
          reason: `Shipment ${ref.shipmentNumber} dispatched (WMS ${ctx.warehouseCode})`,
          actorAdminId: ctx.adminId,
          actorName: ctx.name,
          location: `${ctx.warehouseName}, ${ctx.warehouseCity}`,
          note,
        },
      );
      await this.assertWorkable(manager, shipment.orderId);
      const rollUp: ShipmentRollUp = await this.orders.rollUpOrderFromShipments(manager, shipment);
      return { ...rollUp, shipment };
    });

    if (opts.customerNote) {
      await this.orders.recordShipmentProgress(result, opts.customerNote, ctx.warehouseCity);
    }
    return this.getShipment(ctx, shipmentId);
  }

  /** Inside the step's transaction: refuse work on unpaid or cancelled orders (rolls back). */
  private async assertWorkable(manager: EntityManager, orderId: string) {
    const order = await manager.findOne(Order, { where: { id: orderId } });
    if (!order || (order.paymentStatus !== PaymentStatus.PAID && order.paymentProvider !== PaymentProvider.COD)) {
      throw new BadRequestException('This order is not paid yet; do not process it');
    }
    if (order.status === OrderStatus.CANCELLED) {
      throw new ConflictException('This order was cancelled; return the items to their shelves');
    }
  }

  private parseStatuses(raw?: string): ShipmentStatus[] {
    if (!raw?.trim()) return [...OPEN_SHIPMENT_STATUSES] as ShipmentStatus[];
    const list = raw
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const bad = list.filter((s) => !(ALL_WMS_SHIPMENT_STATUSES as readonly string[]).includes(s));
    if (bad.length) throw new BadRequestException(`Unknown status: ${bad.join(', ')}`);
    return list as ShipmentStatus[];
  }
}
