import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EntityManager, FindOptionsWhere } from 'typeorm';
import {
  OrderShipment,
  OrderStatus,
  ShipmentInventoryState,
  ShipmentStatus,
  ShipmentTrackingEvent,
} from '../../database/entities';
import { StockMovementContext, WarehouseStockService } from './warehouse-stock.service';

/** Forward-only progression of a parcel. RTO / CANCELLED are terminal side-exits. */
const SHIPMENT_STAGE: Record<ShipmentStatus, number> = {
  [ShipmentStatus.PENDING]: 0,
  [ShipmentStatus.PICKING]: 1,
  [ShipmentStatus.PICKED]: 2,
  [ShipmentStatus.PACKED]: 3,
  [ShipmentStatus.PICKED_UP]: 4,
  [ShipmentStatus.IN_TRANSIT]: 5,
  [ShipmentStatus.OUT_FOR_DELIVERY]: 6,
  [ShipmentStatus.DELIVERED]: 7,
  [ShipmentStatus.RTO]: 99,
  [ShipmentStatus.CANCELLED]: 99,
};

export const ORDER_STAGE: Record<OrderStatus, number> = {
  [OrderStatus.ORDER_PLACED]: 0,
  [OrderStatus.PACKED]: 1,
  [OrderStatus.SHIPPED]: 2,
  [OrderStatus.OUT_FOR_DELIVERY]: 3,
  [OrderStatus.DELIVERED]: 4,
  [OrderStatus.CANCELLED]: 99,
};

/** Admin order status → the shipment status it implies. */
const ORDER_TO_SHIPMENT: Partial<Record<OrderStatus, ShipmentStatus>> = {
  [OrderStatus.PACKED]: ShipmentStatus.PACKED,
  [OrderStatus.SHIPPED]: ShipmentStatus.IN_TRANSIT,
  [OrderStatus.OUT_FOR_DELIVERY]: ShipmentStatus.OUT_FOR_DELIVERY,
  [OrderStatus.DELIVERED]: ShipmentStatus.DELIVERED,
};

const isTerminal = (s: ShipmentStatus) =>
  s === ShipmentStatus.DELIVERED || s === ShipmentStatus.RTO || s === ShipmentStatus.CANCELLED;

export interface CarrierEvent {
  awbNumber?: string;
  shipmentNumber?: string;
  status: ShipmentStatus;
  courierName?: string;
  trackingUrl?: string;
  location?: string;
  note?: string;
  eventTime?: string;
}

/**
 * Moves shipments through their lifecycle and keeps warehouse stock in step:
 *   PICKED_UP or later → COMMIT reservation (stock leaves the warehouse)
 *   CANCELLED before dispatch → RELEASE reservation
 *   RTO → RELEASE if never dispatched, else RETURN units to stock
 * Each inventory transition happens at most once per shipment (inventory_state).
 */
@Injectable()
export class ShipmentLifecycleService {
  constructor(private readonly stock: WarehouseStockService) {}

  /** Admin changed the ORDER status: cascade to its shipments (forward only). */
  async applyOrderStatus(
    manager: EntityManager,
    orderId: string,
    status: OrderStatus,
    opts: { orderNumber: string; courierName?: string; trackingNumber?: string; actorAdminId?: string | null },
  ): Promise<OrderShipment[]> {
    const shipments = await this.lockShipments(manager, { orderId });
    const ctx = { reason: `Order ${opts.orderNumber} (admin)`, actorAdminId: opts.actorAdminId };

    for (const s of shipments) {
      if (status === OrderStatus.CANCELLED) {
        if (s.inventoryState === ShipmentInventoryState.RESERVED && !isTerminal(s.shipmentStatus)) {
          await this.transition(manager, s, ShipmentStatus.CANCELLED, 'ADMIN', ctx, { note: 'Order cancelled' });
        }
        continue;
      }
      const target = ORDER_TO_SHIPMENT[status];
      if (target && !isTerminal(s.shipmentStatus) && SHIPMENT_STAGE[target] > SHIPMENT_STAGE[s.shipmentStatus]) {
        await this.transition(manager, s, target, 'ADMIN', ctx);
      }
    }

    // With a single parcel, the order-level courier fields describe that parcel.
    if (shipments.length === 1 && (opts.courierName || opts.trackingNumber)) {
      const s = shipments[0];
      s.courierName = opts.courierName || s.courierName;
      s.awbNumber = opts.trackingNumber || s.awbNumber;
      await this.saveColumns(manager, s);
    }
    return shipments;
  }

  /**
   * WMS step on one parcel of the caller's warehouse (pick → pack → dispatch).
   * Locks the parcel, checks it belongs to `warehouseId` and is in an allowed state,
   * applies `patch` (who/when/what) and transitions. Dispatch commits stock.
   */
  async advanceInWarehouse(
    manager: EntityManager,
    shipmentId: string,
    warehouseId: string,
    allowedFrom: ShipmentStatus[],
    next: ShipmentStatus,
    patch: Partial<OrderShipment>,
    ctx: { reason: string; actorAdminId: string; actorName: string; location?: string; note?: string },
  ): Promise<OrderShipment> {
    const [shipment] = await this.lockShipments(manager, { id: shipmentId, warehouseId });
    if (!shipment) {
      throw new NotFoundException('Shipment not found in this warehouse');
    }
    if (!allowedFrom.includes(shipment.shipmentStatus)) {
      throw new ConflictException(
        `Shipment ${shipment.shipmentNumber} is ${shipment.shipmentStatus.replace(/_/g, ' ').toLowerCase()}; ` +
          `this step needs it to be ${allowedFrom.map((s) => s.replace(/_/g, ' ').toLowerCase()).join(' or ')}`,
      );
    }
    Object.assign(shipment, patch);
    await this.transition(manager, shipment, next, 'WMS', ctx, {
      location: ctx.location,
      note: ctx.note,
      actorName: ctx.actorName,
    });
    return shipment;
  }

  /**
   * Courier webhook event for one parcel. Idempotent: repeated or out-of-order events
   * are ignored (`changed: false`).
   */
  async applyCarrierEvent(
    manager: EntityManager,
    event: CarrierEvent,
  ): Promise<{ shipment: OrderShipment; changed: boolean }> {
    // Never query with an undefined key: TypeORM would drop it and match every shipment.
    if (!event.shipmentNumber && !event.awbNumber) {
      throw new BadRequestException('awbNumber or shipmentNumber is required');
    }
    const where: FindOptionsWhere<OrderShipment> = event.shipmentNumber
      ? { shipmentNumber: event.shipmentNumber }
      : { awbNumber: event.awbNumber };
    const [shipment] = await this.lockShipments(manager, where);
    if (!shipment) {
      throw new NotFoundException('No shipment matches this AWB / shipment number');
    }

    if (event.courierName) shipment.courierName = event.courierName;
    if (event.trackingUrl) shipment.trackingUrl = event.trackingUrl;
    if (event.awbNumber && !shipment.awbNumber) shipment.awbNumber = event.awbNumber;

    const current = shipment.shipmentStatus;
    const allowed =
      !isTerminal(current) &&
      (event.status === ShipmentStatus.RTO || SHIPMENT_STAGE[event.status] > SHIPMENT_STAGE[current]);

    if (!allowed) {
      await this.saveColumns(manager, shipment);
      return { shipment, changed: false };
    }

    await this.transition(
      manager,
      shipment,
      event.status,
      'WEBHOOK',
      { reason: `Shipment ${shipment.shipmentNumber} (courier)` },
      { location: event.location, note: event.note, at: event.eventTime },
    );
    return { shipment, changed: true };
  }

  /**
   * The order status implied by its parcels: the LEAST advanced active parcel decides.
   * Returns null when nothing should change (e.g. all parcels cancelled / RTO).
   */
  static rollUpOrderStatus(shipments: Pick<OrderShipment, 'shipmentStatus'>[]): OrderStatus | null {
    const active = shipments.filter(
      (s) => s.shipmentStatus !== ShipmentStatus.CANCELLED && s.shipmentStatus !== ShipmentStatus.RTO,
    );
    if (active.length === 0) return null;
    const minStage = Math.min(...active.map((s) => SHIPMENT_STAGE[s.shipmentStatus]));
    if (minStage >= SHIPMENT_STAGE[ShipmentStatus.DELIVERED]) return OrderStatus.DELIVERED;
    if (minStage >= SHIPMENT_STAGE[ShipmentStatus.OUT_FOR_DELIVERY]) return OrderStatus.OUT_FOR_DELIVERY;
    if (minStage >= SHIPMENT_STAGE[ShipmentStatus.PICKED_UP]) return OrderStatus.SHIPPED;
    if (minStage >= SHIPMENT_STAGE[ShipmentStatus.PACKED]) return OrderStatus.PACKED;
    return null;
  }

  private async lockShipments(manager: EntityManager, where: FindOptionsWhere<OrderShipment>) {
    // Lock parcels first (no joins: FOR UPDATE cannot apply to outer joins), then load lines.
    const shipments = await manager.find(OrderShipment, {
      where,
      lock: { mode: 'pessimistic_write' },
      order: { shipmentNumber: 'ASC' },
    });
    for (const s of shipments) {
      const withItems = await manager.findOne(OrderShipment, { where: { id: s.id }, relations: ['items'] });
      s.items = withItems?.items ?? [];
    }
    return shipments;
  }

  private async transition(
    manager: EntityManager,
    s: OrderShipment,
    next: ShipmentStatus,
    source: ShipmentTrackingEvent['source'],
    ctx: StockMovementContext,
    detail: { location?: string; note?: string; at?: string; actorName?: string } = {},
  ) {
    ctx = { ...ctx, referenceType: 'shipment', referenceId: s.id };
    const dispatched = SHIPMENT_STAGE[next] >= SHIPMENT_STAGE[ShipmentStatus.PICKED_UP] && SHIPMENT_STAGE[next] < 99;

    if (dispatched && s.inventoryState === ShipmentInventoryState.RESERVED) {
      for (const item of s.items) {
        if (item.variantId && item.warehouseId) {
          await this.stock.commit(manager, item.warehouseId, item.variantId, item.quantity, ctx);
        }
      }
      s.inventoryState = ShipmentInventoryState.COMMITTED;
    } else if (next === ShipmentStatus.CANCELLED || next === ShipmentStatus.RTO) {
      if (s.inventoryState === ShipmentInventoryState.RESERVED) {
        for (const item of s.items) {
          if (item.variantId && item.warehouseId) {
            await this.stock.release(manager, item.warehouseId, item.variantId, item.quantity, ctx);
          }
        }
        s.inventoryState = ShipmentInventoryState.RELEASED;
      } else if (next === ShipmentStatus.RTO && s.inventoryState === ShipmentInventoryState.COMMITTED) {
        for (const item of s.items) {
          if (item.variantId && item.warehouseId) {
            await this.stock.receiveReturn(manager, item.warehouseId, item.variantId, item.quantity, {
              ...ctx,
              reason: `${ctx.reason} RTO returned, held for inspection`,
              referenceType: 'shipment',
              referenceId: s.id,
            });
          }
        }
        s.inventoryState = ShipmentInventoryState.RETURNED;
      }
    }

    s.shipmentStatus = next;
    s.trackingEvents = [
      ...(s.trackingEvents ?? []),
      {
        status: next,
        at: detail.at && !Number.isNaN(Date.parse(detail.at)) ? new Date(detail.at).toISOString() : new Date().toISOString(),
        location: detail.location ?? null,
        note: detail.note ?? null,
        source,
        ...(detail.actorName ? { actorName: detail.actorName } : {}),
      },
    ];
    await this.saveColumns(manager, s);
  }

  /**
   * Persist only the shipment's own columns. Saving with `items` attached would let
   * TypeORM rewrite order_items.shipment_id from whatever subset happens to be loaded.
   */
  private async saveColumns(manager: EntityManager, s: OrderShipment) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { items, order, warehouse, ...columns } = s;
    await manager.save(OrderShipment, columns as OrderShipment);
  }
}
