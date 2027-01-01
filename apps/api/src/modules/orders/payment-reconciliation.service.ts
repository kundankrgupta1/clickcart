import { Injectable } from '@nestjs/common';
import { DataSource, MoreThanOrEqual } from 'typeorm';
import { Order, OrderStatus, PaymentEvent, PaymentProvider, PaymentStatus, Refund } from '../../database/entities';
import { ORDER_STAGE } from '../fulfillment/shipment-lifecycle.service';
import { GatewayPayment } from '../payments/payment-gateway.interface';
import { PaymentGatewayRegistry } from '../payments/payment-gateway.registry';
import { UnpaidOrderExpiryService } from './unpaid-order-expiry.service';

export type ReconciliationIssueKind =
  | 'PAID_AFTER_CANCELLATION'
  | 'AMOUNT_MISMATCH'
  | 'STUCK_PAYMENT_PENDING'
  | 'FULFILLED_WITHOUT_PAYMENT'
  | 'PAID_BUT_PAYMENT_PENDING'
  | 'UNMATCHED_WEBHOOK'
  | 'CAPTURED_NOT_RECORDED'
  | 'PAID_NOT_CAPTURED'
  | 'CAPTURED_AMOUNT_DIFFERS'
  | 'GATEWAY_LOOKUP_FAILED'
  | 'COD_NOT_REMITTED'
  | 'REFUND_PENDING';

export interface ReconciliationIssue {
  kind: ReconciliationIssueKind;
  severity: 'action' | 'check';
  orderNumber: string | null;
  orderId: string | null;
  message: string;
}

export interface ReconciliationReport {
  generatedAt: string;
  window: { from: string; to: string; days: number };
  gateway: { mode: string; checked: boolean; ordersLookedUp: number; note: string };
  ordersInWindow: number;
  paidOrders: number;
  webhookEvents: Record<string, number>;
  issues: ReconciliationIssue[];
}

const MAX_GATEWAY_LOOKUPS = 100;
const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

/**
 * FR-PAY-007: compares our orders with what the payment signals and (with live keys) Razorpay
 * itself say. It only reports; it never changes an order, so a person decides every fix.
 */
@Injectable()
export class PaymentReconciliationService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly registry: PaymentGatewayRegistry,
    private readonly expiry: UnpaidOrderExpiryService,
  ) {}

  async report(opts: { days?: number; now?: Date } = {}): Promise<ReconciliationReport> {
    const days = Math.min(Math.max(Math.trunc(opts.days ?? 7), 1), 90);
    const now = opts.now ?? new Date();
    const from = new Date(now.getTime() - days * 86_400_000);
    const issues: ReconciliationIssue[] = [];
    const orders = await this.dataSource.getRepository(Order).find({
      where: { createdAt: MoreThanOrEqual(from) },
      order: { createdAt: 'ASC' },
    });
    const add = (o: Order | null, kind: ReconciliationIssueKind, severity: 'action' | 'check', message: string) =>
      issues.push({ kind, severity, orderNumber: o?.orderNumber ?? null, orderId: o?.id ?? null, message });

    const ttl = this.expiry.ttlMinutes;
    // FR-RET-001: refunds not yet with the customer (any age), and which orders already have one.
    const openRefunds = await this.dataSource.getRepository(Refund).find({ where: {}, order: { createdAt: 'ASC' } });
    const refundedOrders = new Set(openRefunds.filter((r) => r.status !== 'CANCELLED').map((r) => r.orderId));
    for (const o of orders) {
      if (o.paymentIssue === 'PAID_AFTER_CANCELLATION' && !refundedOrders.has(o.id)) {
        add(o, 'PAID_AFTER_CANCELLATION', 'action', `Paid ${rupees(o.totalCents)} after the order was cancelled: refund the customer.`);
      }
      if (o.paymentIssue === 'AMOUNT_MISMATCH') {
        add(o, 'AMOUNT_MISMATCH', 'action', 'Razorpay reported a different amount for this order. Check the payment in Razorpay.');
      }
      if (o.status === OrderStatus.PAYMENT_PENDING && o.paymentStatus === PaymentStatus.PAID) {
        add(o, 'PAID_BUT_PAYMENT_PENDING', 'action', 'Marked paid but still waiting for payment: confirm the order.');
      }
      if (
        o.status === OrderStatus.PAYMENT_PENDING &&
        o.paymentStatus !== PaymentStatus.PAID &&
        ttl > 0 &&
        o.createdAt < new Date(now.getTime() - (ttl + 10) * 60_000)
      ) {
        add(o, 'STUCK_PAYMENT_PENDING', 'check', `Unpaid for more than ${ttl + 10} minutes but not expired: is the expiry job running?`);
      }
      // FR-PAY-008: Cash on Delivery is collected on delivery and recorded when the courier remits it.
      if (o.paymentProvider === PaymentProvider.COD && o.status === OrderStatus.DELIVERED && o.paymentStatus !== PaymentStatus.PAID && o.paymentStatus !== PaymentStatus.REFUNDED) {
        add(o, 'COD_NOT_REMITTED', o.updatedAt < new Date(now.getTime() - 10 * 86_400_000) ? 'action' : 'check', `Delivered with Cash on Delivery (${rupees(o.totalCents)}), but the courier's remittance is not recorded yet.`);
      }
      if (
        o.paymentProvider !== PaymentProvider.COD &&
        o.status !== OrderStatus.CANCELLED &&
        ORDER_STAGE[o.status] > ORDER_STAGE[OrderStatus.ORDER_PLACED] &&
        o.paymentStatus !== PaymentStatus.PAID &&
        o.paymentStatus !== PaymentStatus.REFUNDED
      ) {
        add(o, 'FULFILLED_WITHOUT_PAYMENT', 'action', `Order is ${o.status.replace(/_/g, ' ').toLowerCase()} but payment is ${o.paymentStatus.toLowerCase()}.`);
      }
    }

    for (const r of openRefunds) {
      if (['PROCESSED', 'CANCELLED'].includes(r.status)) continue;
      const o = orders.find((x) => x.id === r.orderId) ?? null;
      const what = r.status === 'AWAITING_BANK_DETAILS' ? 'waiting for the customer\'s bank details' : r.status === 'SENDING' ? 'sent, Razorpay\'s answer not known: check Razorpay before anything else' : r.status.toLowerCase();
      issues.push({ kind: 'REFUND_PENDING', severity: r.status === 'SENDING' || r.status === 'FAILED' ? 'action' : 'check', orderNumber: o?.orderNumber ?? null, orderId: r.orderId, message: `Refund ${r.refundNumber} of ${rupees(r.amountCents)} is ${what}.` });
    }

    const events = await this.dataSource.getRepository(PaymentEvent).find({ where: { receivedAt: MoreThanOrEqual(from) } });
    const byOutcome: Record<string, number> = {};
    for (const e of events) {
      byOutcome[e.outcome] = (byOutcome[e.outcome] ?? 0) + 1;
      if (e.outcome === 'NO_ORDER' && e.source === 'WEBHOOK') {
        add(null, 'UNMATCHED_WEBHOOK', 'check', `Razorpay ${e.eventType} for ${e.gatewayOrderId ?? 'no order id'} matched no order.`);
      }
    }

    const gateway = this.registry.getGateway(PaymentProvider.RAZORPAY);
    const gatewayInfo = { mode: gateway.mode, checked: false, ordersLookedUp: 0, note: '' };
    if (gateway.mode === 'live' && gateway.fetchOrderPayments) {
      const candidates = orders.filter((o) => o.paymentReference && !o.paymentReference.startsWith('rzp_sandbox_')).slice(-MAX_GATEWAY_LOOKUPS);
      for (const o of candidates) {
        let payments: GatewayPayment[];
        try {
          payments = await gateway.fetchOrderPayments(o.paymentReference!);
        } catch (err) {
          add(o, 'GATEWAY_LOOKUP_FAILED', 'check', `Could not read payments from Razorpay: ${(err as Error).message}`);
          continue;
        }
        gatewayInfo.ordersLookedUp++;
        for (const i of compareWithGateway(o, payments)) add(o, i.kind, i.severity, i.message);
      }
      gatewayInfo.checked = true;
      gatewayInfo.note =
        candidates.length < orders.filter((o) => o.paymentReference && !o.paymentReference.startsWith('rzp_sandbox_')).length
          ? `Only the latest ${MAX_GATEWAY_LOOKUPS} orders were looked up in Razorpay.`
          : 'Every order with a Razorpay order id was looked up in Razorpay.';
    } else {
      gatewayInfo.note =
        gateway.mode === 'sandbox'
          ? 'Sandbox payments: there is nothing at Razorpay to compare with. Only the checks on our own records ran.'
          : 'Razorpay live keys are not configured. Only the checks on our own records ran.';
    }

    return {
      generatedAt: now.toISOString(),
      window: { from: from.toISOString(), to: now.toISOString(), days },
      gateway: gatewayInfo,
      ordersInWindow: orders.length,
      paidOrders: orders.filter((o) => o.paymentStatus === PaymentStatus.PAID).length,
      webhookEvents: byOutcome,
      issues,
    };
  }

  /** Recent payment signals for the admin page (no personal data is stored in them). */
  recentEvents(limit = 50) {
    return this.dataSource.getRepository(PaymentEvent).find({ order: { receivedAt: 'DESC' }, take: Math.min(Math.max(limit, 1), 200) });
  }
}

/** One order against Razorpay's payments for it. Exported for tests. */
export function compareWithGateway(
  o: Pick<Order, 'paymentStatus' | 'totalCents' | 'status'>,
  payments: GatewayPayment[],
): Array<{ kind: ReconciliationIssueKind; severity: 'action' | 'check'; message: string }> {
  const out: Array<{ kind: ReconciliationIssueKind; severity: 'action' | 'check'; message: string }> = [];
  const captured = payments.filter((p) => p.status === 'captured' || p.status === 'refunded');
  const capturedCents = captured.reduce((t, p) => t + p.amountCents, 0);
  const refundedCents = captured.reduce((t, p) => t + p.amountRefundedCents, 0);
  if (capturedCents > 0 && o.paymentStatus !== PaymentStatus.PAID && o.paymentStatus !== PaymentStatus.REFUNDED) {
    out.push({
      kind: 'CAPTURED_NOT_RECORDED',
      severity: 'action',
      message: `Razorpay captured ${rupees(capturedCents)} but the order shows payment ${o.paymentStatus.toLowerCase()}${o.status === OrderStatus.CANCELLED ? ' and is cancelled: refund it' : ''}.`,
    });
  }
  if (o.paymentStatus === PaymentStatus.PAID && capturedCents === 0) {
    out.push({ kind: 'PAID_NOT_CAPTURED', severity: 'action', message: 'The order is marked paid but Razorpay has no captured payment for it.' });
  }
  if (capturedCents > 0 && capturedCents !== o.totalCents) {
    out.push({
      kind: 'CAPTURED_AMOUNT_DIFFERS',
      severity: 'action',
      message: `Razorpay captured ${rupees(capturedCents)} in ${captured.length} payment(s) for an order of ${rupees(o.totalCents)}${refundedCents ? ` (refunded ${rupees(refundedCents)})` : ''}.`,
    });
  }
  return out;
}

