import { BadRequestException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import {
  Order,
  OrderStatus,
  OrderStatusHistory,
  PaymentConfirmedVia,
  PaymentEvent,
  PaymentEventOutcome,
  PaymentEventSource,
  PaymentProvider,
  PaymentStatus,
  Refund,
  ReturnRequest,
} from '../../database/entities';
import {
  FAILED_EVENTS,
  NormalizedPaymentEvent,
  PAID_EVENTS,
  REFUND_EVENTS,
  normalizeRazorpayEvent,
  sha256Hex,
  verifyRazorpayWebhookSignature,
} from '../payments/razorpay-webhook';
import { OrderNotificationService } from './order-notification.service';

export interface PaidResult {
  outcome: PaymentEventOutcome;
  /** PAYMENT_PENDING → ORDER_PLACED happened now: send the confirmation email after commit. */
  confirmed: boolean;
  message: string;
}

export interface WebhookResult {
  outcome: PaymentEventOutcome;
  eventId: string;
  eventType: string;
  orderNumber: string | null;
  message: string;
}

const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

/**
 * FR-PAY-005/006: the one place an order becomes paid, whichever signal arrives first: the
 * customer's browser (signed checkout callback) or Razorpay's webhook. Both lock the order row,
 * so they cannot race each other or the unpaid-order expiry job, and the second is a no-op.
 */
@Injectable()
export class PaymentConfirmationService {
  private readonly logger = new Logger(PaymentConfirmationService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly notifier: OrderNotificationService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Marks a locked order paid.
   * - already PAID: nothing changes (a second, different payment id is reported for a refund check),
   * - REFUNDED: ignored,
   * - CANCELLED (expired before the money came): stays cancelled, flagged PAID_AFTER_CANCELLATION,
   * - PAYMENT_PENDING: becomes ORDER_PLACED, with a timeline entry.
   */
  async applyPaid(
    manager: EntityManager,
    order: Order,
    opts: { gatewayPaymentId: string | null; via: PaymentConfirmedVia; now?: Date },
  ): Promise<PaidResult> {
    if (order.paymentStatus === PaymentStatus.PAID) {
      if (opts.gatewayPaymentId && order.gatewayPaymentId && opts.gatewayPaymentId !== order.gatewayPaymentId) {
        return {
          outcome: 'DUPLICATE',
          confirmed: false,
          message: `A second payment ${opts.gatewayPaymentId} was reported for an order already paid by ${order.gatewayPaymentId}. Check whether it must be refunded.`,
        };
      }
      if (opts.gatewayPaymentId && !order.gatewayPaymentId) {
        order.gatewayPaymentId = opts.gatewayPaymentId;
        await manager.save(Order, order);
      }
      return { outcome: 'DUPLICATE', confirmed: false, message: 'Order is already paid' };
    }
    if (order.paymentStatus === PaymentStatus.REFUNDED) {
      return { outcome: 'IGNORED', confirmed: false, message: 'Order has been refunded' };
    }

    order.paymentStatus = PaymentStatus.PAID;
    order.gatewayPaymentId = opts.gatewayPaymentId ?? order.gatewayPaymentId;
    order.paidAt = opts.now ?? new Date();
    order.paymentConfirmedVia = opts.via;
    const how = opts.via === 'WEBHOOK' ? 'confirmed by Razorpay' : 'confirmed at checkout';

    if (order.status === OrderStatus.CANCELLED) {
      // Paid after the payment window closed and the reservation was released: money is
      // captured but the order stays cancelled. Flag it for a refund instead of reviving it.
      order.paymentIssue = 'PAID_AFTER_CANCELLATION';
      await manager.save(Order, order);
      await this.history(manager, order, OrderStatus.CANCELLED, `Payment received after the order was cancelled (${how}). A refund is required.`);
      this.logger.warn(`Order ${order.orderNumber} was paid after cancellation: refund required (ref ${order.paymentReference})`);
      return { outcome: 'LATE_PAYMENT', confirmed: false, message: 'Paid after cancellation: refund required' };
    }

    let confirmed = false;
    if (order.status === OrderStatus.PAYMENT_PENDING) {
      order.status = OrderStatus.ORDER_PLACED;
      confirmed = true;
    }
    await manager.save(Order, order);
    await this.history(manager, order, order.status, `Payment of ${rupees(order.totalCents)} received (${how}). Order confirmed.`, confirmed);
    return { outcome: 'APPLIED', confirmed, message: confirmed ? 'Paid; order confirmed' : 'Paid' };
  }

  /** Inserts the event unless (provider, event id) exists. False means it was seen before. */
  async recordEvent(
    manager: EntityManager,
    row: {
      source: PaymentEventSource;
      gatewayEventId: string;
      eventType: string;
      payloadSha256?: string | null;
      ev?: Partial<NormalizedPaymentEvent>;
    },
  ): Promise<string | null> {
    const res = await manager
      .createQueryBuilder()
      .insert()
      .into(PaymentEvent)
      .values({
        provider: PaymentProvider.RAZORPAY,
        source: row.source,
        gatewayEventId: row.gatewayEventId.slice(0, 100),
        eventType: row.eventType.slice(0, 60),
        gatewayOrderId: row.ev?.gatewayOrderId ?? null,
        gatewayPaymentId: row.ev?.gatewayPaymentId ?? null,
        amountCents: row.ev?.amountCents ?? null,
        currency: row.ev?.currency ?? null,
        outcome: 'IGNORED',
        payloadSha256: row.payloadSha256 ?? null,
      })
      .orIgnore()
      .returning(['id'])
      .execute();
    const raw = res.raw as Array<{ id: string }>;
    return raw.length ? raw[0].id : null;
  }

  async finishEvent(manager: EntityManager, id: string, outcome: PaymentEventOutcome, orderId: string | null, message: string) {
    await manager.update(PaymentEvent, { id }, { outcome, orderId, message: message.slice(0, 300) });
  }

  /**
   * POST /payments/razorpay/webhook. Verifies the signature over the raw body, then records and
   * applies the event in one transaction. A redelivery (same event id) changes nothing. Any error
   * rolls the whole event back and is reported as 5xx, so Razorpay retries it later.
   */
  async handleRazorpayWebhook(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    eventIdHeader: string | undefined,
    secretOverride?: string,
  ): Promise<WebhookResult> {
    const secret = secretOverride ?? this.config.get<string>('RAZORPAY_WEBHOOK_SECRET') ?? '';
    if (!secret) {
      throw new ServiceUnavailableException('Razorpay webhook is not configured (set RAZORPAY_WEBHOOK_SECRET)');
    }
    if (!Buffer.isBuffer(rawBody) || rawBody.length === 0) {
      throw new BadRequestException('Empty webhook body');
    }
    if (!verifyRazorpayWebhookSignature(rawBody, signature, secret)) {
      // Not recorded: an unsigned body is not evidence of anything and must not fill the table.
      throw new BadRequestException('Invalid webhook signature');
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new BadRequestException('Webhook body is not JSON');
    }
    const ev = normalizeRazorpayEvent(parsed);
    if (!ev) throw new BadRequestException('Not a Razorpay event');

    const bodyHash = sha256Hex(rawBody);
    const eventId = (eventIdHeader?.trim() || `sha256:${bodyHash}`).slice(0, 100);

    const result = await this.dataSource.transaction(async (manager) => {
      const rowId = await this.recordEvent(manager, { source: 'WEBHOOK', gatewayEventId: eventId, eventType: ev.eventType, payloadSha256: bodyHash, ev });
      if (!rowId) {
        return { outcome: 'DUPLICATE' as const, order: null as Order | null, confirmed: false, message: 'Event already received' };
      }
      const r = await this.applyWebhookEvent(manager, ev);
      await this.finishEvent(manager, rowId, r.outcome, r.order?.id ?? null, r.message);
      return r;
    });

    if (result.confirmed && result.order) {
      await this.notifier.sendStatusEmail(result.order, OrderStatus.ORDER_PLACED, 'Payment received. Thank you for your order.').catch(() => false);
    }
    this.logger.log(`Razorpay ${ev.eventType} ${eventId}: ${result.outcome}${result.order ? ` (${result.order.orderNumber})` : ''}`);
    return {
      outcome: result.outcome,
      eventId,
      eventType: ev.eventType,
      orderNumber: result.order?.orderNumber ?? null,
      message: result.message,
    };
  }

  private async applyWebhookEvent(
    manager: EntityManager,
    ev: NormalizedPaymentEvent,
  ): Promise<{ outcome: PaymentEventOutcome; order: Order | null; confirmed: boolean; message: string }> {
    const known = PAID_EVENTS.has(ev.eventType) || FAILED_EVENTS.has(ev.eventType) || REFUND_EVENTS.has(ev.eventType);
    if (!known) return { outcome: 'IGNORED', order: null, confirmed: false, message: `Event type ${ev.eventType} is not acted on` };
    if (!ev.gatewayOrderId) return { outcome: 'NO_ORDER', order: null, confirmed: false, message: 'Event has no Razorpay order id' };

    const order = await manager.findOne(Order, {
      where: { paymentReference: ev.gatewayOrderId, paymentProvider: PaymentProvider.RAZORPAY },
      lock: { mode: 'pessimistic_write' },
    });
    if (!order) {
      return { outcome: 'NO_ORDER', order: null, confirmed: false, message: `No order has Razorpay order ${ev.gatewayOrderId}` };
    }

    if (PAID_EVENTS.has(ev.eventType)) {
      if (ev.eventType === 'payment.captured' && ev.paymentStatus && ev.paymentStatus !== 'captured') {
        return { outcome: 'IGNORED', order, confirmed: false, message: `Payment status is ${ev.paymentStatus}, not captured` };
      }
      const currencyOk = !ev.currency || ev.currency.toUpperCase() === order.currency.toUpperCase();
      if (ev.amountCents == null || ev.amountCents !== order.totalCents || !currencyOk) {
        if (order.paymentStatus !== PaymentStatus.PAID) {
          order.paymentIssue = 'AMOUNT_MISMATCH';
          await manager.save(Order, order);
          await this.history(
            manager,
            order,
            order.status,
            `Razorpay reported ${ev.amountCents == null ? 'no amount' : rupees(ev.amountCents)} ${ev.currency ?? ''} for an order of ${rupees(order.totalCents)}. Not marked paid; check in Razorpay.`,
          );
        }
        return { outcome: 'AMOUNT_MISMATCH', order, confirmed: false, message: `Amount ${ev.amountCents} ${ev.currency} does not match order ${order.totalCents} ${order.currency}` };
      }
      const r = await this.applyPaid(manager, order, { gatewayPaymentId: ev.gatewayPaymentId, via: 'WEBHOOK' });
      return { ...r, order };
    }

    if (FAILED_EVENTS.has(ev.eventType)) {
      if (order.paymentStatus !== PaymentStatus.PENDING) {
        return { outcome: 'IGNORED', order, confirmed: false, message: `Order payment is ${order.paymentStatus}; a failed attempt changes nothing` };
      }
      order.paymentStatus = PaymentStatus.FAILED;
      await manager.save(Order, order);
      await this.history(
        manager,
        order,
        order.status,
        `A payment attempt failed${ev.errorDescription ? `: ${ev.errorDescription}` : ''}. The customer can try again until the order expires.`,
      );
      return { outcome: 'APPLIED', order, confirmed: false, message: 'Payment attempt failed' };
    }

    // FR-RET-001: a refund we sent (matched by its Razorpay refund id) follows Razorpay's answer.
    const ours = ev.refundId
      ? await manager.findOne(Refund, { where: { gatewayRefundId: ev.refundId }, lock: { mode: 'pessimistic_write' } })
      : null;
    if (ev.eventType === 'refund.failed') {
      if (!ours) return { outcome: 'IGNORED', order, confirmed: false, message: `Refund ${ev.refundId ?? '?'} failed; it was not sent from this system` };
      if (ours.status !== 'PROCESSED' && ours.status !== 'FAILED') {
        ours.status = 'FAILED';
        ours.failureReason = 'Razorpay reported the refund as failed. Send it again or pay it by bank transfer.';
        await manager.save(Refund, ours);
        await this.history(manager, order, order.status, `Refund ${ours.refundNumber} of ${rupees(ours.amountCents)} failed at Razorpay.`);
      }
      return { outcome: 'APPLIED', order, confirmed: false, message: 'Refund failed' };
    }
    if (ours && ours.status !== 'PROCESSED') {
      ours.status = 'PROCESSED';
      ours.processedAt = new Date();
      ours.failureReason = null;
      await manager.save(Refund, ours);
      order.refundedCents = (order.refundedCents ?? 0) + ours.amountCents;
      await manager.save(Order, order);
      if (ours.returnRequestId) await manager.update(ReturnRequest, { id: ours.returnRequestId, status: 'INSPECTED' }, { status: 'COMPLETED' });
    }

    // refund.processed: the gateway's running total is recorded.
    const refunded = Math.max(ev.amountRefundedCents ?? ev.refundCents ?? 0, order.refundedCents ?? 0);
    if (order.paymentStatus !== PaymentStatus.PAID && order.paymentStatus !== PaymentStatus.REFUNDED) {
      return { outcome: 'IGNORED', order, confirmed: false, message: 'Refund for an order that is not paid' };
    }
    const full = refunded >= order.totalCents;
    if (full && order.paymentStatus !== PaymentStatus.REFUNDED) {
      order.paymentStatus = PaymentStatus.REFUNDED;
      await manager.save(Order, order);
    }
    await this.history(
      manager,
      order,
      order.status,
      full
        ? `Refunded in full by Razorpay (${rupees(refunded)}).`
        : `Partial refund processed by Razorpay: ${rupees(ev.refundCents ?? 0)} (refunded so far ${rupees(refunded)} of ${rupees(order.totalCents)}).`,
    );
    return { outcome: 'APPLIED', order, confirmed: false, message: full ? 'Refunded in full' : 'Partial refund recorded' };
  }

  private history(manager: EntityManager, order: Order, status: OrderStatus, note: string, notifiedEmail = false) {
    return manager.save(
      OrderStatusHistory,
      manager.create(OrderStatusHistory, { orderId: order.id, status, note: note.slice(0, 255), notifiedEmail }),
    );
  }
}
