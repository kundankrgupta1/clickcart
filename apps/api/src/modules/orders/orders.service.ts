import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomInt } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  Cart,
  CartItem,
  Category,
  CheckoutRequest,
  Order,
  OrderItem,
  OrderShipment,
  OrderStatus,
  OrderStatusHistory,
  PaymentProvider,
  PaymentStatus,
  Product,
  ProductStatus,
  ProductVariant,
  PromotionRedemption,
  ShipmentInventoryState,
  ShipmentStatus,
} from '../../database/entities';
import { PaymentGatewayRegistry } from '../payments/payment-gateway.registry';
import { PaymentGateway, PaymentIntentResult } from '../payments/payment-gateway.interface';
import { canonicalJson, sha256Hex } from '../payments/razorpay-webhook';
import { PaymentConfirmationService } from './payment-confirmation.service';
import { ShipmentPlannerService } from '../fulfillment/shipment-planner.service';
import { WarehouseStockService } from '../fulfillment/warehouse-stock.service';
import {
  ORDER_STAGE,
  ShipmentLifecycleService,
} from '../fulfillment/shipment-lifecycle.service';
import { LogisticsWebhookDto } from '../fulfillment/dto/fulfillment.dto';
import { ManualCourierDto, ManualShipmentStatusDto } from './dto/shipment-admin.dto';
import { isValidIndianPincode } from '../fulfillment/utils/pincode.util';
import { OrderNotificationService } from './order-notification.service';
import { checkAdminTransition } from './order-transitions';
import { PricingService, Quote } from '../promotions/pricing.service';
import { BusinessSettingsService } from '../business/business-settings.service';
import { checkGstin } from '../taxation/gst-engine';
import { RefundService } from '../returns/refund.service';

/** FR-INVC-001: optional B2B details from checkout. Both or neither; the GSTIN must pass its checksum. */
export function checkBuyerGstin(gstinRaw?: string | null, nameRaw?: string | null): { gstin: string; businessName: string } | null {
  const g = gstinRaw?.trim() ?? '';
  const name = nameRaw?.trim().replace(/\s+/g, ' ') ?? '';
  if (!g) return null;
  const r = checkGstin(g);
  if (!r.ok) throw new BadRequestException(`Business GSTIN: ${r.problem}`);
  if (name.length < 2) throw new BadRequestException('Enter the business name for the GST invoice');
  return { gstin: r.gstin, businessName: name.slice(0, 200) };
}
import {
  CreateOrderDto,
  QuoteDto,
  UpdateOrderStatusDto,
  VerifyPaymentDto,
} from './dto/order.dto';

export interface ShipmentRollUp {
  order: Order;
  newOrderStatus: OrderStatus | null;
  parcels: number;
}

const ORDER_RELATIONS = ['items', 'statusHistory', 'shipments', 'shipments.warehouse'];

@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Order)
    private readonly ordersRepo: Repository<Order>,
    private readonly paymentRegistry: PaymentGatewayRegistry,
    private readonly notifier: OrderNotificationService,
    private readonly planner: ShipmentPlannerService,
    private readonly warehouseStock: WarehouseStockService,
    private readonly shipmentLifecycle: ShipmentLifecycleService,
    private readonly business: BusinessSettingsService,
    private readonly pricing: PricingService,
    private readonly payments: PaymentConfirmationService,
    private readonly refunds: RefundService,
  ) {}

  /**
   * Master §10: the price the customer will pay, worked out on the server from the database
   * (never from prices the browser sends). Used by the cart and the checkout review; createOrder
   * runs the same calculation again inside its transaction before anything is saved.
   */
  async quote(dto: QuoteDto, customer: { userId: string | null; email: string | null }) {
    if (!dto.items?.length) throw new BadRequestException('The cart is empty');
    const pincode = dto.postalCode?.trim() ?? '';
    const lines: Array<{ key: string; variant: ProductVariant & { product: Product }; quantity: number; warehouseId: string | null }> = [];
    let shippingCents = 0;
    let delivery: { deliverable: boolean; message: string; pincode: string; codAvailable: boolean } | null = null;
    const notForSale: string[] = [];

    if (isValidIndianPincode(pincode)) {
      const plan = await this.planner.plan(pincode, dto.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })));
      delivery = { deliverable: plan.deliverable, message: plan.message, pincode, codAvailable: plan.codAvailable };
      if (plan.deliverable) {
        shippingCents = plan.shippingCents;
        plan.shipments.forEach((s) => s.lines.forEach((l, i) => lines.push({ key: `${l.variant.id}:${s.warehouse.id}:${i}`, variant: l.variant, quantity: l.quantity, warehouseId: s.warehouse.id })));
      }
    }
    if (!lines.length) {
      // No PIN code yet, or not deliverable there: price the items without shipping or a supplying warehouse.
      const variants = await this.dataSource.getRepository(ProductVariant).find({ where: { id: In(dto.items.map((i) => i.variantId)) }, relations: ['product'] });
      const byId = new Map(variants.map((v) => [v.id, v as ProductVariant & { product: Product }]));
      for (const item of dto.items) {
        const v = byId.get(item.variantId);
        if (!v) {
          notForSale.push(item.variantId);
          continue;
        }
        lines.push({ key: v.id, variant: v, quantity: item.quantity, warehouseId: null });
      }
    }
    const sellable: typeof lines = [];
    for (const l of lines) {
      const p = l.variant.product;
      if (!l.variant.isActive || p?.status !== ProductStatus.ACTIVE || !(await this.business.isCategoryEnabled(p.categoryId))) notForSale.push(l.variant.sku);
      else sellable.push(l);
    }

    const quote = await this.pricing.quote(sellable, {
      couponCode: dto.couponCode,
      shippingCents,
      deliveryState: dto.stateProvince,
      customer,
    });
    // One entry per cart item (a split shipment shows the item once).
    const items = new Map<string, { variantId: string; quantity: number; unitPriceCents: number; mrpCents: number | null; grossCents: number; discountCents: number; netCents: number; taxCents: number; offerLabel: string | null; discountPercent: number | null }>();
    for (const l of quote.lines) {
      const e = items.get(l.variantId);
      if (e) {
        e.quantity += l.quantity;
        e.grossCents += l.grossCents;
        e.discountCents += l.discountCents;
        e.netCents += l.netCents;
        e.taxCents += l.tax.taxPaise;
      } else {
        items.set(l.variantId, {
          variantId: l.variantId,
          quantity: l.quantity,
          unitPriceCents: l.unitPriceCents,
          mrpCents: l.mrpCents,
          grossCents: l.grossCents,
          discountCents: l.discountCents,
          netCents: l.netCents,
          taxCents: l.tax.taxPaise,
          offerLabel: l.automatic?.label ?? null,
          discountPercent: l.discountPercent,
        });
      }
    }
    return {
      items: [...items.values()],
      coupon: quote.coupon,
      offers: quote.applied.map(({ label, kind, code, discountCents }) => ({ label, kind, code, discountCents })),
      totals: quote.totals,
      delivery,
      notForSale: [...new Set(notForSale)],
    };
  }

  /**
   * Places an order with split-warehouse routing. In ONE transaction:
   *   1. lock the candidate warehouse_inventory rows (FOR UPDATE, id order),
   *   2. route each line to the nearest warehouse(s) with stock and price the parcels,
   *   3. reserve stock (guarded reserved_qty increment) and write order, shipments and lines.
   * Any failure rolls everything back, so stock can neither oversell nor leak reservations.
   */
  async createOrder(dto: CreateOrderDto, userId?: string, idempotencyKey?: string) {
    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('Checkout items cannot be empty');
    }
    const deliveryPincode = dto.shippingAddress.postalCode?.trim() ?? '';
    if (!isValidIndianPincode(deliveryPincode)) {
      throw new BadRequestException('A valid 6-digit PIN code is required in the shipping address');
    }
    const buyer = checkBuyerGstin(dto.buyerGstin, dto.buyerBusinessName);

    // FR-PAY-008: Cash on Delivery only where every product allows it and the courier zone collects cash.
    const isCod = dto.paymentProvider === PaymentProvider.COD;
    const gateway = isCod ? null : this.paymentRegistry.getGateway(dto.paymentProvider ?? PaymentProvider.RAZORPAY);
    if (gateway && gateway.mode === 'unavailable') {
      throw new ServiceUnavailableException('Online payment is not configured, so orders cannot be placed right now.');
    }

    // FR-ORD-004: with an Idempotency-Key, a retried or doubled checkout returns the first order.
    const idem = idempotencyKey !== undefined ? this.checkoutKey(idempotencyKey, userId, dto) : null;
    const orderNumber = this.generateOrderNumber();

    const createdOrder = await this.dataSource.transaction(async (manager) => {
      if (idem) {
        // First statement of the transaction: a concurrent request with the same key waits here
        // until this one commits (then replays it) or rolls back (then runs as new).
        const claimed = await manager
          .createQueryBuilder()
          .insert()
          .into(CheckoutRequest)
          .values({ scope: idem.scope, idempotencyKey: idem.key, requestSha256: idem.hash })
          .orIgnore()
          .returning(['id'])
          .execute();
        const rows = claimed.raw as Array<{ id: string }>;
        if (!rows.length) return null;
        idem.rowId = rows[0].id;
      }
      const plan = await this.planner.plan(
        deliveryPincode,
        dto.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        { manager, lock: true },
      );

      if (!plan.deliverable) {
        const details = plan.unavailable
          .map((u) => {
            const label = u.productTitle ? `${u.productTitle} (${u.sku})` : `Item ${u.variantId}`;
            if (u.reason === 'OUT_OF_STOCK_FOR_LOCATION') return `${label}: only ${u.availableQty} available`;
            if (u.reason === 'NOT_SERVICEABLE') return `${label}: cannot ship to ${deliveryPincode}`;
            return `${label}: unavailable`;
          })
          .join('; ');
        throw new BadRequestException(`${plan.message}. ${details}`);
      }

      // FR-BIZ-001: nothing from a switched-off vertical, or an archived product or SKU, can be bought.
      const notForSale: string[] = [];
      for (const l of plan.shipments.flatMap((s) => s.lines)) {
        const p = l.variant.product;
        if (!l.variant.isActive || p?.status !== ProductStatus.ACTIVE || !(await this.business.isCategoryEnabled(p.categoryId))) {
          notForSale.push(p?.title ? `${p.title} (${l.variant.sku})` : l.variant.sku);
        }
      }
      if (notForSale.length) {
        throw new BadRequestException(`These items are no longer sold: ${[...new Set(notForSale)].join(', ')}. Remove them from your cart to continue.`);
      }
      if (isCod && !plan.codAvailable) {
        const noCod = [...new Set(plan.shipments.flatMap((s) => s.lines).filter((l) => !l.variant.product.codAllowed).map((l) => l.variant.product.title))];
        throw new BadRequestException(
          noCod.length
            ? `Cash on Delivery is not available for: ${noCod.join(', ')}. Pay online, or remove these items.`
            : `Cash on Delivery is not available for PIN code ${deliveryPincode}. Please pay online.`,
        );
      }

      const productIds = [...new Set(plan.shipments.flatMap((s) => s.lines.map((l) => l.variant.productId)))];
      const categories = await manager.find(Category, {
        where: { id: In(plan.shipments.flatMap((s) => s.lines.map((l) => l.variant.product.categoryId))) },
      });
      const categoryName = new Map(categories.map((c) => [c.id, c.name]));

      // Master §10: prices, promotions and GST come from the database, worked out again here inside
      // the transaction (promotion usage rows locked). Listed prices include GST (decision B2):
      // discounts come off first and GST is worked out backwards from what is paid, per line.
      const allLines = plan.shipments.flatMap((s) => s.lines);
      const lineKey = new Map(allLines.map((l, i) => [l, `${i}`]));
      const customerEmail = dto.customerEmail.trim().toLowerCase();
      const quote: Quote = await this.pricing.quote(
        allLines.map((l) => ({ key: lineKey.get(l)!, variant: l.variant, quantity: l.quantity, warehouseId: l.warehouseId })),
        {
          couponCode: dto.couponCode,
          shippingCents: plan.shippingCents,
          deliveryState: dto.shippingAddress.stateProvince,
          customer: { userId: userId ?? null, email: customerEmail },
          manager,
          lock: true,
        },
      );
      if (quote.coupon.status === 'REJECTED') throw new BadRequestException(quote.coupon.message);
      if (dto.expectedTotalCents != null && dto.expectedTotalCents !== quote.totals.totalCents) {
        throw new ConflictException({
          message: 'The price of your order has changed since you reviewed it. Check the new total and place the order again.',
          totalCents: quote.totals.totalCents,
        });
      }
      const pricedLine = new Map(quote.lines.map((p) => [p.key, p]));
      const priced = (l: (typeof allLines)[number]) => pricedLine.get(lineKey.get(l)!)!;
      const subtotalCents = quote.totals.grossCents;
      const discountCents = quote.totals.discountCents;
      const shippingCents = quote.totals.shippingPayableCents;
      const taxCents = quote.totals.taxCents;
      const totalCents = quote.totals.totalCents;

      const savedOrder = await manager.save(
        Order,
        manager.create(Order, {
          orderNumber,
          userId: userId ?? null,
          customerEmail,
          customerName: dto.customerName.trim(),
          buyerGstin: buyer?.gstin ?? null,
          buyerBusinessName: buyer?.businessName ?? null,
          shippingAddress: { ...dto.shippingAddress, postalCode: deliveryPincode },
          currency: 'INR',
          subtotalCents,
          shippingCents,
          discountCents,
          taxCents,
          pricesIncludeTax: true,
          couponCode: quote.coupon.status === 'APPLIED' ? quote.coupon.code : null,
          shippingDiscountCents: quote.totals.shippingDiscountCents,
          promotionSnapshot: quote.applied,
          totalCents,
          // COD: confirmed at once; the cash is collected by the courier and recorded on remittance.
          status: isCod ? OrderStatus.ORDER_PLACED : OrderStatus.PAYMENT_PENDING,
          paymentProvider: dto.paymentProvider ?? PaymentProvider.RAZORPAY,
          paymentStatus: PaymentStatus.PENDING,
          estimatedDeliveryAt: plan.estimate ? new Date(`${plan.estimate.latestDate}T12:00:00Z`) : null,
        }),
      );

      // Checkout is a system move: the customer is not an admin, so no actor is recorded.
      const ctx = { reason: `Order ${orderNumber} checkout`, actorAdminId: null };
      for (const [index, s] of plan.shipments.entries()) {
        for (const line of s.lines) {
          await this.warehouseStock.reserve(manager, line.inventoryId, line.quantity, ctx);
        }

        const shipment = await manager.save(
          OrderShipment,
          manager.create(OrderShipment, {
            orderId: savedOrder.id,
            shipmentNumber: `${orderNumber}-S${index + 1}`,
            warehouseId: s.warehouse.id,
            shipmentStatus: ShipmentStatus.PENDING,
            inventoryState: ShipmentInventoryState.RESERVED,
            courierName: s.courierName,
            estimatedDeliveryDate: s.estimate?.latestDate ?? null,
            estimatedDeliveryLabel: s.estimate?.label ?? null,
            // FR-DEL-001: what the estimate was based on (an estimate, not a commitment).
            estimatedDispatchDate: s.estimate?.dispatchDate ?? null,
            estimatedDeliveryStart: s.estimate?.earliestDate ?? null,
            estimateSource: s.estimate?.source ?? null,
            estimateProvider: s.estimate?.provider ?? null,
            estimateCalculatedAt: s.estimate ? new Date(s.estimate.calculatedAt) : null,
            estimateRuleRef: s.estimate?.ruleRef ?? null,
            logisticsMode: 'MANUAL',
            shippingCents: plan.freeShippingApplied || quote.totals.shippingPayableCents === 0 ? 0 : s.rateCents,
            chargeableWeightKg: s.chargeableWeightKg.toFixed(3),
            trackingEvents: [
              {
                status: ShipmentStatus.PENDING,
                at: new Date().toISOString(),
                location: s.warehouse.city,
                note: `Reserved at ${s.warehouse.name}`,
                source: 'CHECKOUT',
              },
            ],
          }),
        );

        await manager.save(
          OrderItem,
          s.lines.map((l) =>
            manager.create(OrderItem, {
              orderId: savedOrder.id,
              shipmentId: shipment.id,
              warehouseId: s.warehouse.id,
              productId: l.variant.productId,
              variantId: l.variant.id,
              categoryName: categoryName.get(l.variant.product.categoryId) ?? 'General',
              productTitle: l.variant.product.title,
              sku: l.variant.sku,
              variantAttributes: l.variant.attributes,
              unitPriceCents: l.variant.priceCents,
              quantity: l.quantity,
              lineTotalCents: l.variant.priceCents * l.quantity,
              discountCents: priced(l).discountCents,
              taxCents: priced(l).tax.taxPaise,
              taxRateBps: priced(l).tax.rateBps,
              // Immutable pricing and tax snapshot (master §10, §18).
              mrpCents: priced(l).mrpCents,
              promotionId: priced(l).automatic?.promotionId ?? null,
              promotionLabel: priced(l).automatic?.label ?? null,
              couponDiscountCents: priced(l).couponDiscountCents,
              taxBasis: priced(l).tax.basis,
              taxBasisReason: priced(l).tax.reason,
              hsnCode: priced(l).tax.hsnCode,
              taxRuleId: priced(l).tax.ruleId,
              taxClassification: priced(l).tax.classification,
              supplierGstin: priced(l).tax.supplierGstin,
              supplierStateCode: priced(l).tax.supplierStateCode,
              placeOfSupplyCode: priced(l).tax.placeOfSupplyCode,
              taxableCents: priced(l).tax.taxablePaise,
              cgstCents: priced(l).tax.componentsKnown ? priced(l).tax.cgstPaise : null,
              sgstCents: priced(l).tax.componentsKnown ? priced(l).tax.sgstPaise : null,
              utgstCents: priced(l).tax.componentsKnown ? priced(l).tax.utgstPaise : null,
              igstCents: priced(l).tax.componentsKnown ? priced(l).tax.igstPaise : null,
              cessRateBps: priced(l).tax.cessBps,
              cessCents: priced(l).tax.cessPaise,
            }),
          ),
        );
      }

      const cities = [...new Set(plan.shipments.map((s) => s.warehouse.city))];
      await manager.save(
        OrderStatusHistory,
        manager.create(OrderStatusHistory, {
          orderId: savedOrder.id,
          status: isCod ? OrderStatus.ORDER_PLACED : OrderStatus.PAYMENT_PENDING,
          note:
            (isCod ? 'Order placed with Cash on Delivery. Stock reserved' : 'Order received, waiting for payment. Stock reserved') +
            (plan.shipments.length > 1 ? `; ships in ${plan.shipments.length} packages for ${productIds.length} product(s).` : '.'),
          location: `Fulfilment: ${cities.join(', ')}`.slice(0, 160),
          notifiedEmail: false,
        }),
      );

      // Promotion uses: counted while the order is not cancelled (an expired or cancelled order frees them).
      if (quote.applied.length) {
        await manager.save(
          PromotionRedemption,
          quote.applied.map((a) =>
            manager.create(PromotionRedemption, { promotionId: a.id, orderId: savedOrder.id, userId: userId ?? null, customerEmail, discountCents: a.discountCents }),
          ),
        );
      }

      // Clear persistent cart if present
      if (userId || dto.guestToken) {
        const cart = await manager.findOne(Cart, {
          where: userId ? { userId } : { guestToken: dto.guestToken },
        });
        if (cart) {
          await manager.delete(CartItem, { cartId: cart.id });
        }
      }

      if (idem?.rowId) await manager.update(CheckoutRequest, { id: idem.rowId }, { orderId: savedOrder.id });
      return savedOrder;
    });

    if (!createdOrder) return this.replayCheckout(idem!, userId!, gateway);

    if (!gateway) {
      // Cash on Delivery: no online payment; the confirmation email goes out now.
      await this.notifier
        .sendStatusEmail(createdOrder, OrderStatus.ORDER_PLACED, 'Order placed with Cash on Delivery. Please keep the amount ready for the courier.')
        .catch(() => false);
      return { order: await this.findOrderForCustomer(createdOrder.orderNumber, userId), paymentIntent: null as PaymentIntentResult | null, replayed: false };
    }

    const paymentIntent = await gateway.createPaymentIntent({
      orderNumber: createdOrder.orderNumber,
      amountCents: createdOrder.totalCents,
      currency: createdOrder.currency,
      customerEmail: createdOrder.customerEmail,
    });

    await this.ordersRepo.update(createdOrder.id, {
      paymentReference: paymentIntent.referenceId,
    });

    // The confirmation email goes out when the payment is confirmed, not before.
    const fullOrder = await this.findOrderForCustomer(createdOrder.orderNumber, userId);
    return {
      order: fullOrder,
      paymentIntent: paymentIntent as PaymentIntentResult | null,
      replayed: false,
    };
  }

  private checkoutKey(key: string, userId: string | undefined, dto: CreateOrderDto) {
    if (!/^[A-Za-z0-9_\-:.]{8,100}$/.test(key)) {
      throw new BadRequestException('Idempotency-Key must be 8 to 100 letters, digits or - _ : .');
    }
    if (!userId) throw new BadRequestException('Idempotency-Key needs a signed-in customer');
    return { scope: `user:${userId}`, key, hash: sha256Hex(canonicalJson(dto)), rowId: null as string | null };
  }

  /** The same Idempotency-Key again: the first request's order (and its payment, if still unpaid). */
  private async replayCheckout(idem: { scope: string; key: string; hash: string }, userId: string, gateway: PaymentGateway | null) {
    const row = await this.dataSource.getRepository(CheckoutRequest).findOne({ where: { scope: idem.scope, idempotencyKey: idem.key } });
    if (row && row.requestSha256 !== idem.hash) {
      throw new UnprocessableEntityException('This Idempotency-Key was already used for a different checkout. Start a new checkout.');
    }
    const order = row?.orderId ? await this.ordersRepo.findOne({ where: { id: row.orderId } }) : null;
    if (!order) throw new ConflictException('This checkout is still being processed. Try again in a moment.');

    let paymentIntent: PaymentIntentResult | null = null;
    if (gateway && order.status === OrderStatus.PAYMENT_PENDING && order.paymentStatus !== PaymentStatus.PAID) {
      if (!order.paymentReference) {
        // The first attempt saved the order but could not reach the gateway: try again now.
        const fresh = await gateway.createPaymentIntent({
          orderNumber: order.orderNumber,
          amountCents: order.totalCents,
          currency: order.currency,
          customerEmail: order.customerEmail,
        });
        await this.ordersRepo
          .createQueryBuilder()
          .update(Order)
          .set({ paymentReference: fresh.referenceId })
          .where('id = :id AND payment_reference IS NULL', { id: order.id })
          .execute();
        const stored = await this.ordersRepo.findOne({ where: { id: order.id } });
        order.paymentReference = stored?.paymentReference ?? fresh.referenceId;
      }
      paymentIntent = gateway.intentFor(order.paymentReference!, order.totalCents, order.currency);
    }
    return { order: await this.findOrderForCustomer(order.orderNumber, userId), paymentIntent, replayed: true };
  }

  /**
   * Customer confirms payment for their own order (FR-PAY-001, FR-PAY-002).
   * - only the order's owner (else 404, so order numbers cannot be probed),
   * - the gateway payload must be valid for THIS order's gateway reference,
   * - a rejected attempt changes nothing (a forged call cannot fail someone else's payment),
   * - repeating a successful verification is a no-op.
   * The row is locked so this cannot race the unpaid-order expiry job.
   */
  async verifyPayment(orderNumber: string, dto: VerifyPaymentDto, userId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const order = await manager.findOne(Order, { where: { orderNumber }, lock: { mode: 'pessimistic_write' } });
      if (!order || !order.userId || order.userId !== userId) {
        throw new NotFoundException('Order not found');
      }
      // Already confirmed (for example by the Razorpay webhook, which may arrive first).
      if (order.paymentStatus === PaymentStatus.PAID) return { order, confirmed: false, late: false };
      if (order.paymentStatus === PaymentStatus.REFUNDED) {
        throw new ConflictException('This order has been refunded');
      }

      const gateway = this.paymentRegistry.getGateway(order.paymentProvider);
      const verified = await gateway.verifyPayment(dto.payload ?? {}, order.paymentReference ?? '');
      if (!verified) {
        throw new BadRequestException('Payment could not be verified. If money was deducted, it will be confirmed or refunded automatically.');
      }

      const rawId = dto.payload?.razorpayPaymentId;
      const paymentId = typeof rawId === 'string' && /^[A-Za-z0-9_]{1,80}$/.test(rawId) ? rawId : null;
      const eventId = await this.payments.recordEvent(manager, {
        source: 'CLIENT_CALLBACK',
        gatewayEventId: `callback:${paymentId ?? order.paymentReference}`,
        eventType: 'checkout.callback',
        ev: { gatewayOrderId: order.paymentReference, gatewayPaymentId: paymentId, amountCents: order.totalCents, currency: order.currency },
      });
      const paid = await this.payments.applyPaid(manager, order, { gatewayPaymentId: paymentId, via: 'CLIENT_CALLBACK' });
      if (eventId) await this.payments.finishEvent(manager, eventId, paid.outcome, order.id, paid.message);
      return { order, confirmed: paid.confirmed, late: paid.outcome === 'LATE_PAYMENT' };
    });

    if (result.late) {
      throw new ConflictException('Your payment arrived after this order expired. The amount will be refunded to you.');
    }
    if (result.confirmed) {
      await this.notifier.sendStatusEmail(result.order, OrderStatus.ORDER_PLACED, 'Payment received. Thank you for your order.').catch(() => false);
    }
    return this.findOrderForCustomer(orderNumber, userId);
  }

  /**
   * Public tracker (FR-ORD-003): status, timeline and parcels only. No name, email, phone,
   * street address, payment reference or prices; the order's owner uses findOrderForCustomer.
   */
  async trackOrder(orderNumber: string) {
    const order = await this.loadOrder(orderNumber);
    if (!order) throw new NotFoundException(`Order ${orderNumber} not found`);
    const view = this.toCustomerView(order);
    return {
      orderNumber: view.orderNumber,
      status: view.status,
      paymentProvider: view.paymentProvider,
      paymentStatus: view.paymentStatus,
      courierName: view.courierName,
      trackingNumber: view.trackingNumber,
      estimatedDeliveryAt: view.estimatedDeliveryAt,
      createdAt: view.createdAt,
      updatedAt: view.updatedAt,
      deliveryArea: {
        city: view.shippingAddress?.city ?? null,
        stateProvince: view.shippingAddress?.stateProvince ?? null,
      },
      items: (view.items ?? []).map((i) => ({
        id: i.id,
        shipmentId: i.shipmentId,
        productId: i.productId,
        productTitle: i.productTitle,
        sku: i.sku,
        variantAttributes: i.variantAttributes,
        quantity: i.quantity,
      })),
      statusHistory: (view.statusHistory ?? []).map((h) => ({
        id: h.id,
        status: h.status,
        note: h.note,
        location: h.location,
        createdAt: h.createdAt,
      })),
      shipments: (view.shipments ?? []).map((sh) => ({
        id: sh.id,
        shipmentNumber: sh.shipmentNumber,
        shipmentStatus: sh.shipmentStatus,
        courierName: sh.courierName,
        awbNumber: sh.awbNumber,
        trackingUrl: sh.trackingUrl,
        estimatedDeliveryStart: sh.estimatedDeliveryStart,
        estimatedDeliveryDate: sh.estimatedDeliveryDate,
        estimatedDeliveryLabel: sh.estimatedDeliveryLabel,
        estimatedDispatchDate: sh.estimatedDispatchDate,
        /** The dates are an estimate made at checkout, not a delivery commitment. */
        deliveryDateIsEstimate: true,
        dispatchedAt: sh.dispatchedAt,
        trackingEvents: sh.trackingEvents,
        kind: sh.kind,
        warehouse: sh.warehouse ? { city: sh.warehouse.city, state: sh.warehouse.state } : null,
      })),
    };
  }

  /** The full order for its owner (FR-ORD-003). Anyone else gets 404. */
  async findOrderForCustomer(orderNumber: string, userId?: string | null) {
    const order = await this.loadOrder(orderNumber);
    if (!order || !userId || order.userId !== userId) {
      throw new NotFoundException(`Order ${orderNumber} not found`);
    }
    return this.toCustomerView(order);
  }

  private loadOrder(orderNumber: string) {
    return this.ordersRepo.findOne({
      where: { orderNumber },
      relations: ORDER_RELATIONS,
      order: {
        statusHistory: { createdAt: 'ASC' },
        shipments: { shipmentNumber: 'ASC' },
      },
    });
  }

  async findMyOrders(userId: string) {
    const orders = await this.ordersRepo.find({
      where: { userId },
      relations: ORDER_RELATIONS,
      order: { createdAt: 'DESC', shipments: { shipmentNumber: 'ASC' } },
    });
    return orders.map((o) => this.toCustomerView(o));
  }

  async findAllAdmin() {
    return this.ordersRepo.find({
      relations: ORDER_RELATIONS,
      order: { createdAt: 'DESC', shipments: { shipmentNumber: 'ASC' } },
    });
  }

  /**
   * Admin status change. Cascades to shipments in the same transaction:
   * SHIPPED and later commit reserved stock; CANCELLED releases undispatched reservations.
   */
  async updateStatus(orderId: string, dto: UpdateOrderStatusDto, actorAdminId?: string) {
    const order = await this.dataSource.transaction(async (manager) => {
      const locked = await manager.findOne(Order, {
        where: { id: orderId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) {
        throw new NotFoundException('Order not found');
      }
      const check = checkAdminTransition(locked.status, dto.status, locked.paymentStatus, locked.paymentProvider === PaymentProvider.COD);
      if (!check.ok) {
        throw new BadRequestException(check.reason);
      }

      locked.status = dto.status;
      if (dto.courierName !== undefined) locked.courierName = dto.courierName;
      if (dto.trackingNumber !== undefined) locked.trackingNumber = dto.trackingNumber;
      await manager.save(Order, locked);

      await this.shipmentLifecycle.applyOrderStatus(manager, locked.id, dto.status, {
        orderNumber: locked.orderNumber,
        courierName: dto.courierName,
        trackingNumber: dto.trackingNumber,
        actorAdminId,
      });
      // FR-RET-001: a paid online order that is cancelled gets a refund for the admin to send.
      if (dto.status === OrderStatus.CANCELLED) await this.refunds.createForCancellation(manager, locked, actorAdminId ?? null);
      return locked;
    });

    const emailSent = await this.notifier.sendStatusEmail(order, dto.status, dto.note);

    await this.dataSource.getRepository(OrderStatusHistory).save(
      this.dataSource.getRepository(OrderStatusHistory).create({
        orderId: order.id,
        status: dto.status,
        note: dto.note ?? `Order status updated to ${dto.status.replace(/_/g, ' ')}`,
        location: dto.location ?? null,
        notifiedEmail: emailSent,
      }),
    );

    return this.ordersRepo.findOne({
      where: { id: order.id },
      relations: ORDER_RELATIONS,
      order: { statusHistory: { createdAt: 'ASC' }, shipments: { shipmentNumber: 'ASC' } },
    });
  }

  /**
   * FR-PAY-008: the courier collected the cash on delivery and paid it over. Only for a delivered
   * COD order, once, for the exact order total (a short remittance is settled with the courier first).
   */
  async recordCodRemittance(orderId: string, dto: { amountCents: number; reference: string }, actorAdminId: string) {
    const reference = dto.reference?.trim() ?? '';
    if (!/^[A-Za-z0-9/_-]{4,80}$/.test(reference)) throw new BadRequestException('Enter the remittance reference (4 to 80 letters, digits, / _ or -)');
    await this.dataSource.transaction(async (m) => {
      const order = await m.findOne(Order, { where: { id: orderId }, lock: { mode: 'pessimistic_write' } });
      if (!order) throw new NotFoundException('Order not found');
      if (order.paymentProvider !== PaymentProvider.COD) throw new BadRequestException('This order was not placed with Cash on Delivery');
      if (order.paymentStatus === PaymentStatus.PAID || order.paymentStatus === PaymentStatus.REFUNDED) throw new ConflictException('The cash for this order is already recorded');
      if (order.status !== OrderStatus.DELIVERED) throw new BadRequestException('Cash is collected on delivery: record it once the order is delivered');
      if (dto.amountCents !== order.totalCents) {
        throw new BadRequestException(`The order total is ₹${(order.totalCents / 100).toFixed(2)}; the courier remitted ₹${(dto.amountCents / 100).toFixed(2)}. Settle the difference with the courier first.`);
      }
      Object.assign(order, {
        paymentStatus: PaymentStatus.PAID,
        paidAt: new Date(),
        paymentConfirmedVia: 'COD_REMITTANCE',
        codCollectedCents: dto.amountCents,
        codRemittanceRef: reference,
      });
      await m.save(Order, order);
      await m.save(
        OrderStatusHistory,
        m.create(OrderStatusHistory, { orderId: order.id, status: order.status, note: `Cash on Delivery received from the courier (ref ${reference}).`.slice(0, 255), notifiedEmail: false }),
      );
      void actorAdminId;
    });
    return this.ordersRepo.findOne({ where: { id: orderId }, relations: ORDER_RELATIONS, order: { statusHistory: { createdAt: 'ASC' }, shipments: { shipmentNumber: 'ASC' } } });
  }

  /**
   * Courier tracking update for one parcel. Updates the shipment (and its stock), then
   * advances the order to the status implied by ALL its parcels, emailing the customer
   * only when the order-level status actually moves forward.
   */
  async handleLogisticsEvent(dto: LogisticsWebhookDto) {
    if (!dto.awbNumber && !dto.shipmentNumber) {
      throw new BadRequestException('awbNumber or shipmentNumber is required');
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const { shipment, changed } = await this.shipmentLifecycle.applyCarrierEvent(manager, dto);
      if (!changed) {
        const order = await manager.findOneOrFail(Order, { where: { id: shipment.orderId } });
        return { shipment, order, changed, newOrderStatus: null as OrderStatus | null, parcels: 0 };
      }
      return { shipment, changed, ...(await this.rollUpOrderFromShipments(manager, shipment)) };
    });

    if (result.changed) {
      await this.recordShipmentProgress(result, dto.note, dto.location);
    }

    return {
      received: true,
      applied: result.changed,
      shipmentNumber: result.shipment.shipmentNumber,
      shipmentStatus: result.shipment.shipmentStatus,
      orderNumber: result.order.orderNumber,
      orderStatus: result.order.status,
    };
  }

  /**
   * FR-LOG-001 manual mode: an admin enters the courier and AWB from the courier's receipt.
   * The customer sees the courier and AWB once the parcel is dispatched.
   */
  async adminSetCourier(shipmentId: string, dto: ManualCourierDto, admin: { adminId: string; name: string | null }) {
    const { shipment } = await this.dataSource.transaction((m) =>
      this.shipmentLifecycle.setManualCourier(m, shipmentId, dto, admin),
    );
    if (shipment.items?.length) delete (shipment as Partial<OrderShipment>).items;
    return shipment;
  }

  /**
   * FR-LOG-001 manual mode: an admin records a status read from the courier's own tracking.
   * Works like a courier event (stock, order roll-up, customer timeline and email), but is marked
   * as entered by an admin. Statuses that mean the courier has the parcel need its AWB first.
   */
  async adminShipmentStatus(shipmentId: string, dto: ManualShipmentStatusDto, admin: { adminId: string; name: string | null }) {
    const existing = await this.dataSource.getRepository(OrderShipment).findOne({ where: { id: shipmentId }, select: ['id', 'shipmentNumber'] });
    if (!existing) throw new NotFoundException('Shipment not found');
    const result = await this.dataSource.transaction(async (manager) => {
      const { shipment, changed } = await this.shipmentLifecycle.applyCarrierEvent(
        manager,
        { shipmentNumber: existing.shipmentNumber, status: dto.status, note: dto.note, location: dto.location, eventTime: dto.eventTime },
        'ADMIN',
        admin,
      );
      if (!changed) {
        throw new ConflictException(`${shipment.shipmentNumber} is ${shipment.shipmentStatus.replace(/_/g, ' ').toLowerCase()}: a status can only move forward`);
      }
      return { shipment, changed, ...(await this.rollUpOrderFromShipments(manager, shipment)) };
    });
    await this.recordShipmentProgress(result, dto.note, dto.location);
    return {
      shipmentNumber: result.shipment.shipmentNumber,
      shipmentStatus: result.shipment.shipmentStatus,
      orderNumber: result.order.orderNumber,
      orderStatus: result.order.status,
    };
  }

  /**
   * Inside the caller's transaction, after a parcel changed: move the order forward to the
   * status implied by ALL its parcels (never backwards, never out of CANCELLED).
   */
  async rollUpOrderFromShipments(manager: EntityManager, shipment: OrderShipment): Promise<ShipmentRollUp> {
    const order = await manager.findOne(Order, {
      where: { id: shipment.orderId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) throw new NotFoundException('Order not found for shipment');

    const parcels = await manager.find(OrderShipment, { where: { orderId: order.id } });
    const rolled = ShipmentLifecycleService.rollUpOrderStatus(parcels);
    let newOrderStatus: OrderStatus | null = null;
    if (rolled && order.status !== OrderStatus.CANCELLED && ORDER_STAGE[rolled] > ORDER_STAGE[order.status]) {
      order.status = rolled;
      newOrderStatus = rolled;
    }
    if (parcels.length === 1) {
      order.courierName = shipment.courierName ?? order.courierName;
      order.trackingNumber = shipment.awbNumber ?? order.trackingNumber;
    }
    await manager.save(Order, order);
    return { order, newOrderStatus, parcels: parcels.length };
  }

  /**
   * After commit: add a customer-visible timeline entry for the parcel step and email the
   * customer when the ORDER status moved (e.g. all parcels packed, first parcel shipped).
   */
  async recordShipmentProgress(
    r: ShipmentRollUp & { shipment: OrderShipment },
    note?: string,
    location?: string,
  ) {
    const label = r.shipment.shipmentStatus.replace(/_/g, ' ').toLowerCase();
    const text =
      r.parcels > 1
        ? `Package ${r.shipment.shipmentNumber.split('-').pop()} ${label}${note ? `: ${note}` : ''}`
        : note ?? `Shipment ${label}`;
    const emailSent = r.newOrderStatus
      ? await this.notifier.sendStatusEmail(r.order, r.newOrderStatus, text)
      : false;
    await this.dataSource.getRepository(OrderStatusHistory).save(
      this.dataSource.getRepository(OrderStatusHistory).create({
        orderId: r.order.id,
        status: r.order.status,
        note: text.slice(0, 255),
        location: location?.slice(0, 160) ?? null,
        notifiedEmail: emailSent,
      }),
    );
  }

  /**
   * Strip internals before a customer sees the order: warehouse details, which employee
   * did what, and in-warehouse steps (picking) that mean nothing to the customer.
   */
  private toCustomerView(order: Order): Order {
    const internal = new Set<ShipmentStatus>([ShipmentStatus.PICKING, ShipmentStatus.PICKED]);
    for (const s of order.shipments ?? []) {
      if (s.warehouse) {
        s.warehouse = { name: s.warehouse.name, city: s.warehouse.city, state: s.warehouse.state } as typeof s.warehouse;
      }
      s.trackingEvents = (s.trackingEvents ?? [])
        .filter((e) => !internal.has(e.status))
        .map(({ actorName: _actor, ...e }) => e);
      if (internal.has(s.shipmentStatus)) s.shipmentStatus = ShipmentStatus.PENDING;
      for (const k of ['pickedByAdminId', 'packedByAdminId', 'dispatchedByAdminId', 'pickedBy', 'packedBy', 'dispatchedBy', 'boxSize', 'packageWeightGrams'] as const) {
        (s as unknown as Record<string, unknown>)[k] = undefined;
      }
    }
    return order;
  }

  /** ORD-YYYYMMDD-XXXXXXX: 7 characters from a 32-letter alphabet (no 0/O/1/I), cryptographic source (FR-ORD-004). */
  private generateOrderNumber(): string {
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let randPart = '';
    for (let i = 0; i < 7; i++) randPart += alphabet[randomInt(alphabet.length)];
    return `ORD-${datePart}-${randPart}`;
  }
}
