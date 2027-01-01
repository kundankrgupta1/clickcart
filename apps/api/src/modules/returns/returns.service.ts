import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'crypto';
import { DataSource, EntityManager, In } from 'typeorm';
import {
  Invoice,
  Order,
  OrderItem,
  OrderShipment,
  OrderStatusHistory,
  Product,
  ReturnReason,
  ReturnRequest,
  ReturnRequestItem,
  ReturnResolution,
  ShipmentInventoryState,
  ShipmentStatus,
} from '../../database/entities';
import { ShipmentPlannerService } from '../fulfillment/shipment-planner.service';
import { WarehouseStockService } from '../fulfillment/warehouse-stock.service';
import { CreditNoteService } from '../invoicing/credit-note.service';
import { RefundService } from './refund.service';
import {
  canMoveReturn,
  documentNumber,
  isReturnReason,
  lineEligibility,
  LineEligibility,
  refundWithoutInvoice,
  resolutionAllowed,
  RETURN_REASONS,
  SELLER_FAULT_REASONS,
} from './return-rules';

/** Return statuses whose units still count against what can be returned again. */
const HOLDS_UNITS = ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'INSPECTED', 'REPLACEMENT_UNAVAILABLE', 'COMPLETED'];

export interface CreateReturnInput {
  shipmentId: string;
  resolution: ReturnResolution;
  reason: ReturnReason;
  note?: string | null;
  items: Array<{ orderItemId: string; quantity: number }>;
}

export interface InspectInput {
  items: Array<{ returnItemId: string; restocked: number; damaged: number; rejected: number }>;
  note?: string | null;
}

export interface ReturnListQuery {
  status?: string;
  q?: string;
  page?: number;
  limit?: number;
}

/**
 * FR-RET-001: returns and replacements, from the customer's request to the refund or the free
 * replacement parcel. Stock: accepted units go to quarantine on arrival and are then restocked
 * or moved to damaged at inspection; rejected units never enter stock.
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly refunds: RefundService,
    private readonly creditNotes: CreditNoteService,
    private readonly stock: WarehouseStockService,
    private readonly planner: ShipmentPlannerService,
  ) {}

  private history(m: EntityManager, order: Order, note: string) {
    return m.save(OrderStatusHistory, m.create(OrderStatusHistory, { orderId: order.id, status: order.status, note: note.slice(0, 255), notifiedEmail: false }));
  }

  /** Units of each order item already held by other return requests. */
  private async requestedUnits(m: EntityManager, orderItemIds: string[], excludeReturnId?: string) {
    if (!orderItemIds.length) return new Map<string, number>();
    const rows: Array<{ order_item_id: string; qty: number }> = await m.query(
      `SELECT i.order_item_id, SUM(i.quantity - CASE WHEN r.status IN ('INSPECTED','REPLACEMENT_UNAVAILABLE','COMPLETED') THEN i.rejected_qty ELSE 0 END)::int AS qty
         FROM return_request_items i JOIN return_requests r ON r.id = i.return_request_id
        WHERE i.order_item_id = ANY($1) AND r.status = ANY($2) ${excludeReturnId ? 'AND r.id <> $3' : ''}
        GROUP BY i.order_item_id`,
      excludeReturnId ? [orderItemIds, HOLDS_UNITS, excludeReturnId] : [orderItemIds, HOLDS_UNITS],
    );
    return new Map(rows.map((r) => [r.order_item_id, Number(r.qty)]));
  }

  /** Per delivered parcel and line: what the customer may ask for now. */
  async eligibilityFor(m: EntityManager, order: Order, now = new Date()) {
    const shipments = await m.find(OrderShipment, { where: { orderId: order.id }, order: { shipmentNumber: 'ASC' } });
    const items = await m.find(OrderItem, { where: { orderId: order.id }, order: { id: 'ASC' } });
    const productIds = [...new Set(items.map((i) => i.productId).filter((x): x is string => Boolean(x)))];
    const products = productIds.length
      ? await m.find(Product, { where: { id: In(productIds) }, select: ['id', 'returnable', 'replaceable', 'returnPolicyDays'] })
      : [];
    const byId = new Map(products.map((p) => [p.id, p]));
    const held = await this.requestedUnits(m, items.map((i) => i.id));
    return shipments.map((s) => ({
      shipmentId: s.id,
      shipmentNumber: s.shipmentNumber,
      kind: s.kind,
      status: s.shipmentStatus,
      deliveredAt: s.deliveredAt,
      items: items
        .filter((i) => i.shipmentId === s.id)
        .map((i) => {
          const p = i.productId ? byId.get(i.productId) : undefined;
          const e: LineEligibility =
            s.shipmentStatus === ShipmentStatus.DELIVERED
              ? lineEligibility({
                  deliveredAt: s.deliveredAt,
                  windowDays: p?.returnPolicyDays ?? 0,
                  returnable: p?.returnable ?? false,
                  replaceable: p?.replaceable ?? false,
                  quantity: i.quantity,
                  alreadyRequested: held.get(i.id) ?? 0,
                  isReplacementLine: Boolean(i.replacementOfItemId),
                  now,
                })
              : { refund: false, replace: false, maxQuantity: 0, windowEndsAt: null, blocked: 'Returns open once the package is delivered.' };
          return {
            orderItemId: i.id,
            productTitle: i.productTitle,
            sku: i.sku,
            variantAttributes: i.variantAttributes,
            quantity: i.quantity,
            unitPriceCents: i.unitPriceCents,
            isReplacement: Boolean(i.replacementOfItemId),
            ...e,
          };
        }),
    }));
  }

  private async ownOrder(m: EntityManager, userId: string, orderNumber: string, lock = false) {
    const order = await m.findOne(Order, { where: { orderNumber, userId }, ...(lock ? { lock: { mode: 'pessimistic_write' as const } } : {}) });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async customerView(userId: string, orderNumber: string) {
    const m = this.dataSource.manager;
    const order = await this.ownOrder(m, userId, orderNumber);
    return {
      reasons: RETURN_REASONS,
      parcels: await this.eligibilityFor(m, order),
      returns: await this.listForOrder(order.id),
      refunds: await this.refunds.listForCustomerOrder(userId, orderNumber),
      paymentProvider: order.paymentProvider,
    };
  }

  private validateInput(input: CreateReturnInput) {
    if (input.resolution !== 'REFUND' && input.resolution !== 'REPLACE') throw new BadRequestException('Choose a refund or a replacement');
    if (!isReturnReason(input.reason)) throw new BadRequestException('Choose a reason for the return');
    if (!input.items?.length) throw new BadRequestException('Choose at least one item');
    const ids = input.items.map((i) => i.orderItemId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Each item can appear once');
    for (const i of input.items) if (!Number.isInteger(i.quantity) || i.quantity <= 0) throw new BadRequestException('Quantities must be whole numbers above 0');
    if (input.note && input.note.length > 1000) throw new BadRequestException('The note is too long (1000 characters at most)');
  }

  private async insertRequest(
    m: EntityManager,
    order: Order,
    input: CreateReturnInput,
    by: { userId: string | null; adminId: string | null; overrideNote: string | null },
  ) {
    const rr = await m.save(
      ReturnRequest,
      m.create(ReturnRequest, {
        returnNumber: documentNumber('RET', new Date(), randomInt),
        orderId: order.id,
        shipmentId: input.shipmentId,
        warehouseId: (await m.findOneOrFail(OrderShipment, { where: { id: input.shipmentId } })).warehouseId,
        userId: order.userId,
        status: by.adminId ? 'APPROVED' : 'REQUESTED',
        resolution: input.resolution,
        reason: input.reason,
        customerNote: input.note?.trim() || null,
        requestedBy: by.adminId ? 'ADMIN' : 'CUSTOMER',
        requestedByAdminId: by.adminId,
        policyOverrideNote: by.overrideNote,
        decidedByAdminId: by.adminId,
        decidedAt: by.adminId ? new Date() : null,
      }),
    );
    await m.insert(
      ReturnRequestItem,
      input.items.map((i) => ({ returnRequestId: rr.id, orderItemId: i.orderItemId, quantity: i.quantity })),
    );
    const what = input.resolution === 'REFUND' ? 'return for refund' : 'replacement';
    await this.history(m, order, `${rr.returnNumber}: ${what} requested (${RETURN_REASONS[input.reason]})${by.adminId ? ' by an admin' : ''}.`);
    return rr;
  }

  /** Customer request: within the product's window and policy, delivered parcels only. */
  async createByCustomer(userId: string, orderNumber: string, input: CreateReturnInput) {
    this.validateInput(input);
    const id = await this.dataSource.transaction(async (m) => {
      const order = await this.ownOrder(m, userId, orderNumber, true);
      const parcels = await this.eligibilityFor(m, order);
      const parcel = parcels.find((p) => p.shipmentId === input.shipmentId);
      if (!parcel) throw new NotFoundException('Package not found on this order');
      for (const want of input.items) {
        const line = parcel.items.find((i) => i.orderItemId === want.orderItemId);
        if (!line) throw new BadRequestException('An item is not in this package');
        if (line.blocked) throw new BadRequestException(`${line.productTitle}: ${line.blocked}`);
        if (!resolutionAllowed(line, input.resolution)) {
          throw new BadRequestException(`${line.productTitle} cannot be ${input.resolution === 'REFUND' ? 'returned for a refund' : 'replaced'}.`);
        }
        if (want.quantity > line.maxQuantity) throw new BadRequestException(`${line.productTitle}: at most ${line.maxQuantity} can be returned`);
      }
      return (await this.insertRequest(m, order, input, { userId, adminId: null, overrideNote: null })).id;
    });
    return this.detail(id);
  }

  /** Admin raises a return for the customer, optionally outside the policy or window (reason required). */
  async createByAdmin(orderId: string, input: CreateReturnInput & { overrideNote?: string | null }, adminId: string) {
    this.validateInput(input);
    const id = await this.dataSource.transaction(async (m) => {
      const order = await m.findOne(Order, { where: { id: orderId }, lock: { mode: 'pessimistic_write' } });
      if (!order) throw new NotFoundException('Order not found');
      const parcel = (await this.eligibilityFor(m, order)).find((p) => p.shipmentId === input.shipmentId);
      if (!parcel) throw new NotFoundException('Package not found on this order');
      if (parcel.status !== ShipmentStatus.DELIVERED) throw new BadRequestException('Only a delivered package can be returned');
      const held = await this.requestedUnits(m, input.items.map((i) => i.orderItemId));
      let outside = false;
      for (const want of input.items) {
        const line = parcel.items.find((i) => i.orderItemId === want.orderItemId);
        if (!line) throw new BadRequestException('An item is not in this package');
        const left = line.quantity - (held.get(line.orderItemId) ?? 0);
        if (want.quantity > left) throw new BadRequestException(`${line.productTitle}: only ${left} unit(s) are not already in a return`);
        if (input.resolution === 'REFUND' && line.isReplacement) throw new BadRequestException(`${line.productTitle} was a free replacement: it can be replaced, not refunded`);
        if (line.blocked || !resolutionAllowed(line, input.resolution)) outside = true;
      }
      const overrideNote = input.overrideNote?.trim() || null;
      if (outside && !overrideNote) throw new BadRequestException('This is outside the product\'s return policy or window: give the reason for the exception');
      return (await this.insertRequest(m, order, input, { userId: order.userId, adminId, overrideNote: outside ? overrideNote : null })).id;
    });
    return this.detail(id);
  }

  async cancelByCustomer(userId: string, orderNumber: string, returnId: string) {
    await this.dataSource.transaction(async (m) => {
      const order = await this.ownOrder(m, userId, orderNumber);
      const rr = await m.findOne(ReturnRequest, { where: { id: returnId, orderId: order.id }, lock: { mode: 'pessimistic_write' } });
      if (!rr) throw new NotFoundException('Return not found');
      if (!canMoveReturn(rr.status, 'CANCELLED')) throw new ConflictException('This return can no longer be cancelled (the pickup is already arranged)');
      rr.status = 'CANCELLED';
      await m.save(ReturnRequest, rr);
      await this.history(m, order, `${rr.returnNumber} cancelled by the customer.`);
    });
    return this.detail(returnId);
  }

  private async lockReturn(m: EntityManager, id: string) {
    const rr = await m.findOne(ReturnRequest, { where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!rr) throw new NotFoundException('Return not found');
    return rr;
  }

  private move(rr: ReturnRequest, to: ReturnRequest['status']) {
    if (!canMoveReturn(rr.status, to)) throw new ConflictException(`${rr.returnNumber} is ${rr.status.toLowerCase().replace(/_/g, ' ')}; it cannot become ${to.toLowerCase().replace(/_/g, ' ')}`);
    rr.status = to;
  }

  async approve(id: string, adminId: string, note?: string | null) {
    await this.dataSource.transaction(async (m) => {
      const rr = await this.lockReturn(m, id);
      this.move(rr, 'APPROVED');
      Object.assign(rr, { decidedByAdminId: adminId, decidedAt: new Date(), adminNote: note?.trim() || rr.adminNote });
      await m.save(ReturnRequest, rr);
      await this.history(m, await m.findOneOrFail(Order, { where: { id: rr.orderId } }), `${rr.returnNumber} approved. Pickup will be arranged.`);
    });
    return this.detail(id);
  }

  async reject(id: string, adminId: string, reason: string) {
    if (!reason?.trim()) throw new BadRequestException('Give the customer a reason');
    await this.dataSource.transaction(async (m) => {
      const rr = await this.lockReturn(m, id);
      this.move(rr, 'REJECTED');
      Object.assign(rr, { decidedByAdminId: adminId, decidedAt: new Date(), rejectionReason: reason.trim().slice(0, 500) });
      await m.save(ReturnRequest, rr);
      await this.history(m, await m.findOneOrFail(Order, { where: { id: rr.orderId } }), `${rr.returnNumber} not accepted: ${reason.trim()}`);
    });
    return this.detail(id);
  }

  /** Manual pickup: the courier and its real AWB, as given by the courier (never generated here). */
  async schedulePickup(id: string, dto: { courierName: string; awbNumber: string; trackingUrl?: string | null }, adminId: string) {
    const courier = dto.courierName?.trim();
    const awb = dto.awbNumber?.trim().toUpperCase();
    if (!courier) throw new BadRequestException('Choose the courier doing the pickup');
    if (!awb || !/^[A-Z0-9-]{6,40}$/.test(awb)) throw new BadRequestException('Enter the AWB the courier gave for the pickup (6 to 40 letters, digits or -)');
    if (dto.trackingUrl && !/^https:\/\/\S+$/.test(dto.trackingUrl.trim())) throw new BadRequestException('The tracking link must start with https://');
    await this.dataSource.transaction(async (m) => {
      const rr = await this.lockReturn(m, id);
      this.move(rr, 'PICKUP_SCHEDULED');
      Object.assign(rr, { pickupCourierName: courier, pickupAwbNumber: awb, pickupTrackingUrl: dto.trackingUrl?.trim() || null, pickupScheduledAt: new Date(), decidedByAdminId: rr.decidedByAdminId ?? adminId });
      await m.save(ReturnRequest, rr);
      await this.history(m, await m.findOneOrFail(Order, { where: { id: rr.orderId } }), `${rr.returnNumber}: pickup by ${courier}, AWB ${awb}.`.slice(0, 255));
    });
    return this.detail(id);
  }

  /**
   * The goods arrived and were checked (WMS or admin). Every unit must be accounted for:
   * restocked (sellable), damaged (accepted, not sellable) or rejected (no refund/replacement).
   * Then: credit note + refund, or the replacement parcel.
   */
  async inspect(id: string, input: InspectInput, actor: { adminId: string; warehouseId?: string | null }) {
    await this.dataSource.transaction(async (m) => {
      const rr = await this.lockReturn(m, id);
      if (actor.warehouseId && rr.warehouseId !== actor.warehouseId) throw new ForbiddenException('This return comes back to another warehouse');
      if (rr.status !== 'APPROVED' && rr.status !== 'PICKUP_SCHEDULED') throw new ConflictException(`${rr.returnNumber} is ${rr.status.toLowerCase().replace(/_/g, ' ')}; it cannot be inspected`);
      const items = await m.find(ReturnRequestItem, { where: { returnRequestId: rr.id } });
      if (input.items?.length !== items.length) throw new BadRequestException('Give the result for every item in the return');
      const orderItems = await m.find(OrderItem, { where: { id: In(items.map((i) => i.orderItemId)) } });
      const ctx = { reason: `Return ${rr.returnNumber}`, actorAdminId: actor.adminId, referenceType: 'return', referenceId: rr.id };

      for (const it of items) {
        const r = input.items.find((x) => x.returnItemId === it.id);
        if (!r) throw new BadRequestException('Give the result for every item in the return');
        for (const v of [r.restocked, r.damaged, r.rejected]) if (!Number.isInteger(v) || v < 0) throw new BadRequestException('Counts must be whole numbers, 0 or more');
        if (r.restocked + r.damaged + r.rejected !== it.quantity) {
          throw new BadRequestException(`Every unit must be counted: ${it.quantity} expected for one item, ${r.restocked + r.damaged + r.rejected} given`);
        }
        const oi = orderItems.find((o) => o.id === it.orderItemId)!;
        const accepted = r.restocked + r.damaged;
        if (accepted > 0 && oi.variantId) {
          // Arrived: into quarantine, then out to sellable or damaged as inspected (ledger-visible).
          await this.stock.receiveReturn(m, rr.warehouseId, oi.variantId, accepted, ctx);
          if (r.restocked) await this.stock.releaseQuarantine(m, rr.warehouseId, oi.variantId, r.restocked, 'SELLABLE', ctx);
          if (r.damaged) await this.stock.releaseQuarantine(m, rr.warehouseId, oi.variantId, r.damaged, 'DAMAGED', ctx);
        }
        Object.assign(it, { restockedQty: r.restocked, damagedQty: r.damaged, rejectedQty: r.rejected });
        await m.save(ReturnRequestItem, it);
      }
      rr.inspectedAt = new Date();
      rr.inspectedByAdminId = actor.adminId;
      rr.inspectionNote = input.note?.trim().slice(0, 1000) || null;
      this.move(rr, 'INSPECTED');
      await m.save(ReturnRequest, rr);
      const order = await m.findOneOrFail(Order, { where: { id: rr.orderId }, lock: { mode: 'pessimistic_write' } });
      await this.history(m, order, `${rr.returnNumber} received and checked at the warehouse.`);

      const accepted = items.filter((i) => i.restockedQty + i.damagedQty > 0);
      if (!accepted.length) {
        rr.status = 'COMPLETED';
        await m.save(ReturnRequest, rr);
        await this.history(m, order, `${rr.returnNumber}: nothing was accepted at inspection, so no refund or replacement is due.`);
        return;
      }
      if (rr.resolution === 'REFUND') await this.settleRefund(m, rr, order, items, actor.adminId);
      else await this.makeReplacement(m, rr, order, items, orderItems);
    });
    return this.detail(id);
  }

  /** Credit note against the parcel's invoice (if it has one) and the refund of the same amount. */
  private async settleRefund(m: EntityManager, rr: ReturnRequest, order: Order, items: ReturnRequestItem[], adminId: string | null) {
    const accepted = items.filter((i) => i.restockedQty + i.damagedQty > 0);
    const invoice = await m.findOne(Invoice, { where: { shipmentId: rr.shipmentId } });
    let amount = 0;
    let creditNoteId: string | null = null;
    if (invoice) {
      const note = await this.creditNotes.issueForReturn(m, {
        invoiceId: invoice.id,
        returned: accepted.map((i) => ({ orderItemId: i.orderItemId, qty: i.restockedQty + i.damagedQty })),
        sellerFault: SELLER_FAULT_REASONS.has(rr.reason),
        returnRequestId: rr.id,
        actorAdminId: adminId,
      });
      const full = await this.creditNotes.findWithLines(note.id, m);
      for (const i of accepted) {
        i.refundCents = full.lines!.filter((l) => l.kind === 'GOODS' && l.orderItemId === i.orderItemId).reduce((a, l) => a + l.totalCents, 0);
        await m.save(ReturnRequestItem, i);
      }
      amount = note.totalCents;
      creditNoteId = note.id;
    } else {
      // Dispatched before invoices existed (Phase 7): the paid share of each line.
      for (const i of accepted) {
        const oi = await m.findOneOrFail(OrderItem, { where: { id: i.orderItemId } });
        const [{ done }] = await m.query(
          `SELECT COALESCE(SUM(x.restocked_qty + x.damaged_qty),0)::int AS done FROM return_request_items x JOIN return_requests r ON r.id = x.return_request_id
            WHERE x.order_item_id = $1 AND r.resolution = 'REFUND' AND r.id <> $2 AND r.status IN ('INSPECTED','COMPLETED')`,
          [i.orderItemId, rr.id],
        );
        i.refundCents = refundWithoutInvoice(oi, Number(done), i.restockedQty + i.damagedQty);
        await m.save(ReturnRequestItem, i);
        amount += i.refundCents;
      }
    }
    const refund = await this.refunds.create(m, { order, reason: 'RETURN', amountCents: amount, returnRequestId: rr.id, creditNoteId, actorAdminId: adminId });
    rr.refundId = refund.id;
    await m.save(ReturnRequest, rr);
  }

  /** A free parcel with the accepted quantity of the same items, from a warehouse that can ship it. */
  private async makeReplacement(m: EntityManager, rr: ReturnRequest, order: Order, items: ReturnRequestItem[], orderItems: OrderItem[]): Promise<boolean> {
    const wanted = items
      .filter((i) => i.restockedQty + i.damagedQty > 0)
      .map((i) => ({ item: orderItems.find((o) => o.id === i.orderItemId)!, qty: i.restockedQty + i.damagedQty }))
      .filter((w) => w.item.variantId);
    const pincode = order.shippingAddress?.postalCode ?? '';
    let plan: Awaited<ReturnType<ShipmentPlannerService['plan']>> | null = null;
    try {
      plan = await this.planner.plan(pincode, wanted.map((w) => ({ variantId: w.item.variantId!, quantity: w.qty })), { manager: m, lock: true });
    } catch {
      plan = null;
    }
    if (!plan?.deliverable || !wanted.length) {
      rr.status = 'REPLACEMENT_UNAVAILABLE';
      await m.save(ReturnRequest, rr);
      await this.history(m, order, `${rr.returnNumber}: accepted, but the replacement is out of stock or cannot ship. An admin will refund or retry.`);
      return false;
    }
    const existing = await m.count(OrderShipment, { where: { orderId: order.id, kind: 'REPLACEMENT' } });
    const byVariant = new Map(wanted.map((w) => [w.item.variantId!, w.item]));
    let first: OrderShipment | null = null;
    const ctx = { reason: `Replacement for ${rr.returnNumber}`, actorAdminId: null, referenceType: 'return', referenceId: rr.id };
    for (const [n, s] of plan.shipments.entries()) {
      for (const line of s.lines) await this.stock.reserve(m, line.inventoryId, line.quantity, ctx);
      const shipment = await m.save(
        OrderShipment,
        m.create(OrderShipment, {
          orderId: order.id,
          shipmentNumber: `${order.orderNumber}-R${existing + n + 1}`,
          warehouseId: s.warehouse.id,
          shipmentStatus: ShipmentStatus.PENDING,
          inventoryState: ShipmentInventoryState.RESERVED,
          courierName: s.courierName,
          estimatedDeliveryDate: s.estimate?.latestDate ?? null,
          estimatedDeliveryLabel: s.estimate?.label ?? null,
          estimatedDispatchDate: s.estimate?.dispatchDate ?? null,
          estimatedDeliveryStart: s.estimate?.earliestDate ?? null,
          estimateSource: s.estimate?.source ?? null,
          estimateProvider: s.estimate?.provider ?? null,
          estimateCalculatedAt: s.estimate ? new Date(s.estimate.calculatedAt) : null,
          estimateRuleRef: s.estimate?.ruleRef ?? null,
          logisticsMode: 'MANUAL',
          shippingCents: 0,
          chargeableWeightKg: s.chargeableWeightKg.toFixed(3),
          kind: 'REPLACEMENT',
          returnRequestId: rr.id,
          trackingEvents: [
            { status: ShipmentStatus.PENDING, at: new Date().toISOString(), location: s.warehouse.city, note: `Free replacement for ${rr.returnNumber}`, source: 'CHECKOUT' },
          ],
        }),
      );
      first = first ?? shipment;
      await m.save(
        OrderItem,
        s.lines.map((l) => {
          const orig = byVariant.get(l.variant.id)!;
          return m.create(OrderItem, {
            orderId: order.id,
            shipmentId: shipment.id,
            warehouseId: s.warehouse.id,
            productId: orig.productId,
            variantId: orig.variantId,
            replacementOfItemId: orig.replacementOfItemId ?? orig.id,
            categoryName: orig.categoryName,
            productTitle: orig.productTitle,
            sku: orig.sku,
            variantAttributes: orig.variantAttributes,
            // Free of charge: the original invoice covers the goods (CA to confirm the treatment).
            unitPriceCents: 0,
            quantity: l.quantity,
            lineTotalCents: 0,
            discountCents: 0,
            taxCents: 0,
            taxRateBps: orig.taxRateBps,
            hsnCode: orig.hsnCode,
            taxBasis: orig.taxBasis,
            taxBasisReason: 'Free replacement',
          });
        }),
      );
    }
    rr.replacementShipmentId = first!.id;
    rr.status = 'COMPLETED';
    await m.save(ReturnRequest, rr);
    await this.history(m, order, `${rr.returnNumber}: free replacement parcel ${first!.shipmentNumber} created.`);
    return true;
  }

  /** REPLACEMENT_UNAVAILABLE: try again (stock may have arrived), or refund instead. */
  async retryReplacement(id: string) {
    await this.dataSource.transaction(async (m) => {
      const rr = await this.lockReturn(m, id);
      if (rr.status !== 'REPLACEMENT_UNAVAILABLE') throw new ConflictException('Only a return waiting for replacement stock can be retried');
      const items = await m.find(ReturnRequestItem, { where: { returnRequestId: rr.id } });
      const orderItems = await m.find(OrderItem, { where: { id: In(items.map((i) => i.orderItemId)) } });
      const order = await m.findOneOrFail(Order, { where: { id: rr.orderId }, lock: { mode: 'pessimistic_write' } });
      const ok = await this.makeReplacement(m, rr, order, items, orderItems);
      if (!ok) throw new ConflictException('Still no stock that can ship the replacement. Refund instead, or try again later.');
    });
    return this.detail(id);
  }

  async refundInstead(id: string, adminId: string) {
    await this.dataSource.transaction(async (m) => {
      const rr = await this.lockReturn(m, id);
      if (rr.status !== 'REPLACEMENT_UNAVAILABLE') throw new ConflictException('Only a return whose replacement cannot ship can be refunded instead');
      const items = await m.find(ReturnRequestItem, { where: { returnRequestId: rr.id } });
      const lines = await m.find(OrderItem, { where: { id: In(items.map((i) => i.orderItemId)) } });
      if (lines.some((l) => l.replacementOfItemId)) throw new BadRequestException('A free replacement item was returned: there is nothing paid to refund for it');
      rr.resolution = 'REFUND';
      rr.status = 'INSPECTED';
      await m.save(ReturnRequest, rr);
      const order = await m.findOneOrFail(Order, { where: { id: rr.orderId }, lock: { mode: 'pessimistic_write' } });
      await this.settleRefund(m, rr, order, items, adminId);
      await this.history(m, order, `${rr.returnNumber}: replacement not possible, refunded instead.`);
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------- reading

  async detail(id: string) {
    const m = this.dataSource.manager;
    const rr = await m.findOne(ReturnRequest, { where: { id } });
    if (!rr) throw new NotFoundException('Return not found');
    const items = await m.find(ReturnRequestItem, { where: { returnRequestId: id } });
    const orderItems = items.length ? await m.find(OrderItem, { where: { id: In(items.map((i) => i.orderItemId)) } }) : [];
    const order = await m.findOne(Order, { where: { id: rr.orderId }, select: ['id', 'orderNumber', 'customerName', 'customerEmail', 'paymentProvider', 'shippingAddress'] });
    const shipment = await m.findOne(OrderShipment, { where: { id: rr.shipmentId }, select: ['id', 'shipmentNumber', 'warehouseId', 'deliveredAt'] });
    const replacement = rr.replacementShipmentId
      ? await m.findOne(OrderShipment, { where: { id: rr.replacementShipmentId }, select: ['id', 'shipmentNumber', 'shipmentStatus', 'awbNumber', 'courierName'] })
      : null;
    return {
      ...rr,
      reasonLabel: RETURN_REASONS[rr.reason],
      orderNumber: order?.orderNumber ?? null,
      customerName: order?.customerName ?? null,
      paymentProvider: order?.paymentProvider ?? null,
      pickupAddress: order?.shippingAddress ?? null,
      shipmentNumber: shipment?.shipmentNumber ?? null,
      deliveredAt: shipment?.deliveredAt ?? null,
      replacement,
      items: items.map((i) => {
        const oi = orderItems.find((o) => o.id === i.orderItemId);
        return { ...i, productTitle: oi?.productTitle ?? '', sku: oi?.sku ?? '', variantAttributes: oi?.variantAttributes ?? {} };
      }),
    };
  }

  async listForOrder(orderId: string) {
    const rows = await this.dataSource.getRepository(ReturnRequest).find({ where: { orderId }, order: { createdAt: 'ASC' }, select: ['id'] });
    return Promise.all(rows.map((r) => this.detail(r.id)));
  }

  async list(q: ReturnListQuery & { warehouseId?: string }) {
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    const page = Math.max(Number(q.page) || 1, 1);
    const qb = this.dataSource.getRepository(ReturnRequest).createQueryBuilder('r').innerJoin(Order, 'o', 'o.id = r.order_id');
    if (q.status) qb.andWhere('r.status = ANY(:st)', { st: q.status.split(',') });
    if (q.warehouseId) qb.andWhere('r.warehouse_id = :w', { w: q.warehouseId });
    if (q.q?.trim()) qb.andWhere('(r.return_number ILIKE :q OR o.order_number ILIKE :q OR o.customer_name ILIKE :q OR r.pickup_awb_number ILIKE :q)', { q: `%${q.q.trim()}%` });
    qb.orderBy('r.createdAt', 'DESC').skip((page - 1) * limit).take(limit).select(['r.id', 'r.createdAt']);
    const [rows, total] = await qb.getManyAndCount();
    return { items: await Promise.all(rows.map((r) => this.detail(r.id))), total, page, limit };
  }
}
