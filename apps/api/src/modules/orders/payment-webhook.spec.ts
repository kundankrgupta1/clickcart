import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { Order, OrderStatus, PaymentStatus } from '../../database/entities';
import { canonicalJson, normalizeRazorpayEvent, verifyRazorpayWebhookSignature } from '../payments/razorpay-webhook';
import { PaymentConfirmationService } from './payment-confirmation.service';
import { compareWithGateway } from './payment-reconciliation.service';

const SECRET = 'whsec_test_only';
const sign = (body: Buffer, secret = SECRET) => createHmac('sha256', secret).update(body).digest('hex');

function capturedEvent(over: { orderId?: string; amount?: number; currency?: string; payId?: string; event?: string; status?: string } = {}) {
  return {
    entity: 'event',
    event: over.event ?? 'payment.captured',
    payload: {
      payment: {
        entity: {
          id: over.payId ?? 'pay_1',
          order_id: over.orderId ?? 'order_A',
          amount: over.amount ?? 118000,
          currency: over.currency ?? 'INR',
          status: over.status ?? 'captured',
          email: 'someone@example.invalid',
          contact: '+910000000000',
          error_description: over.event === 'payment.failed' ? 'Card declined by bank' : undefined,
        },
      },
    },
  };
}

/** One orders table, an event table with a unique event id, transactions that just run. */
function harness(orders: Partial<Order>[]) {
  const rows = orders.map((o) => ({ currency: 'INR', paymentProvider: 'RAZORPAY', ...o })) as Order[];
  const events = new Map<string, Record<string, unknown>>();
  const history: Array<{ status: string; note: string }> = [];
  const manager = {
    findOne: jest.fn(async (_e: unknown, opts: { where: Record<string, unknown> }) =>
      rows.find((o) => Object.entries(opts.where).every(([k, v]) => (o as unknown as Record<string, unknown>)[k] === v)) ?? null,
    ),
    save: jest.fn(async (_e: unknown, v: Record<string, unknown>) => {
      if (v.orderId && v.note) history.push(v as never);
      return v;
    }),
    create: jest.fn((_e: unknown, v: unknown) => v),
    update: jest.fn(async (_e: unknown, where: { id: string }, patch: Record<string, unknown>) => {
      const e = [...events.values()].find((x) => x.id === where.id);
      if (e) Object.assign(e, patch);
    }),
    createQueryBuilder: jest.fn(() => {
      let vals: Record<string, unknown> = {};
      const qb = {
        insert: () => qb,
        into: () => qb,
        values: (v: Record<string, unknown>) => ((vals = v), qb),
        orIgnore: () => qb,
        returning: () => qb,
        execute: async () => {
          const key = `${vals.provider}:${vals.gatewayEventId}`;
          if (events.has(key)) return { raw: [] };
          const id = `evt${events.size + 1}`;
          events.set(key, { ...vals, id });
          return { raw: [{ id }] };
        },
      };
      return qb;
    }),
  };
  const dataSource = { transaction: jest.fn(async (cb: (m: typeof manager) => unknown) => cb(manager)) };
  const notifier = { sendStatusEmail: jest.fn(async () => true) };
  const config = { get: jest.fn(() => SECRET) };
  const svc = new PaymentConfirmationService(dataSource as never, notifier as never, config as never);
  const send = (body: unknown, eventId = 'evt_header_1', signature?: string) => {
    const raw = Buffer.from(JSON.stringify(body));
    return svc.handleRazorpayWebhook(raw, signature ?? sign(raw), eventId);
  };
  return { svc, rows, events, history, notifier, config, send };
}

const pending = (): Partial<Order> => ({
  id: 'o1',
  orderNumber: 'ORD-1',
  status: OrderStatus.PAYMENT_PENDING,
  paymentStatus: PaymentStatus.PENDING,
  paymentReference: 'order_A',
  totalCents: 118000,
  gatewayPaymentId: null,
});

describe('Razorpay webhook signature and parsing (FR-PAY-006)', () => {
  const body = Buffer.from(JSON.stringify(capturedEvent()));

  it('accepts the HMAC-SHA256 of the exact body and rejects any change, another secret or a malformed signature', () => {
    expect(verifyRazorpayWebhookSignature(body, sign(body), SECRET)).toBe(true);
    expect(verifyRazorpayWebhookSignature(Buffer.from(body.toString().replace('118000', '100')), sign(body), SECRET)).toBe(false);
    expect(verifyRazorpayWebhookSignature(body, sign(body, 'other'), SECRET)).toBe(false);
    expect(verifyRazorpayWebhookSignature(body, 'abc', SECRET)).toBe(false);
    expect(verifyRazorpayWebhookSignature(body, undefined, SECRET)).toBe(false);
    expect(verifyRazorpayWebhookSignature(body, sign(body), '')).toBe(false);
  });

  it('keeps only reconciliation fields (no email or phone)', () => {
    const ev = normalizeRazorpayEvent(capturedEvent())!;
    expect(ev).toEqual(expect.objectContaining({ eventType: 'payment.captured', gatewayOrderId: 'order_A', gatewayPaymentId: 'pay_1', amountCents: 118000, currency: 'INR' }));
    expect(JSON.stringify(ev)).not.toMatch(/example\.invalid|\+91/);
    expect(normalizeRazorpayEvent({ event: 'payment.captured' })).toBeNull();
    expect(normalizeRazorpayEvent('x')).toBeNull();
  });

  it('reads order.paid and refund.processed events', () => {
    const orderPaid = normalizeRazorpayEvent({ entity: 'event', event: 'order.paid', payload: { order: { entity: { id: 'order_B', amount_paid: 5000, currency: 'INR' } } } })!;
    expect(orderPaid).toEqual(expect.objectContaining({ gatewayOrderId: 'order_B', amountCents: 5000 }));
    const refund = normalizeRazorpayEvent({
      entity: 'event',
      event: 'refund.processed',
      payload: { refund: { entity: { id: 'rfnd_1', payment_id: 'pay_1', amount: 2000 } }, payment: { entity: { id: 'pay_1', order_id: 'order_A', amount: 118000, amount_refunded: 2000 } } },
    })!;
    expect(refund).toEqual(expect.objectContaining({ refundCents: 2000, amountRefundedCents: 2000, gatewayOrderId: 'order_A' }));
  });

  it('canonical JSON ignores key order, so a retried checkout body hashes the same', () => {
    expect(canonicalJson({ b: 1, a: { d: [1, { y: 2, x: 1 }], c: undefined } })).toBe(canonicalJson({ a: { d: [1, { x: 1, y: 2 }] }, b: 1 }));
  });
});

describe('PaymentConfirmationService.handleRazorpayWebhook (FR-PAY-005/006)', () => {
  it('payment.captured pays and confirms the order once, records the event and emails the customer', async () => {
    const h = harness([pending()]);
    const r = await h.send(capturedEvent());
    expect(r.outcome).toBe('APPLIED');
    expect(h.rows[0]).toEqual(expect.objectContaining({ paymentStatus: PaymentStatus.PAID, status: OrderStatus.ORDER_PLACED, gatewayPaymentId: 'pay_1', paymentConfirmedVia: 'WEBHOOK' }));
    expect(h.rows[0].paidAt).toBeInstanceOf(Date);
    expect([...h.events.values()][0]).toEqual(expect.objectContaining({ outcome: 'APPLIED', orderId: 'o1', source: 'WEBHOOK' }));
    expect(h.notifier.sendStatusEmail).toHaveBeenCalledTimes(1);
  });

  it('a redelivery with the same event id changes nothing', async () => {
    const h = harness([pending()]);
    await h.send(capturedEvent());
    const again = await h.send(capturedEvent());
    expect(again.outcome).toBe('DUPLICATE');
    expect(h.events.size).toBe(1);
    expect(h.notifier.sendStatusEmail).toHaveBeenCalledTimes(1);
    expect(h.history).toHaveLength(1);
  });

  it('order.paid after payment.captured (another event id) is a no-op on an already paid order', async () => {
    const h = harness([pending()]);
    await h.send(capturedEvent());
    const r = await h.send(
      { entity: 'event', event: 'order.paid', payload: { order: { entity: { id: 'order_A', amount_paid: 118000, currency: 'INR' } }, payment: { entity: { id: 'pay_1', order_id: 'order_A', amount: 118000, currency: 'INR', status: 'captured' } } } },
      'evt_header_2',
    );
    expect(r.outcome).toBe('DUPLICATE');
    expect(h.notifier.sendStatusEmail).toHaveBeenCalledTimes(1);
  });

  it('a wrong amount or currency flags the order and does not mark it paid', async () => {
    const h = harness([pending()]);
    const r = await h.send(capturedEvent({ amount: 100 }));
    expect(r.outcome).toBe('AMOUNT_MISMATCH');
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.PENDING);
    expect(h.rows[0].status).toBe(OrderStatus.PAYMENT_PENDING);
    expect(h.rows[0].paymentIssue).toBe('AMOUNT_MISMATCH');
    const h2 = harness([pending()]);
    expect((await h2.send(capturedEvent({ currency: 'USD' }))).outcome).toBe('AMOUNT_MISMATCH');
  });

  it('a capture for an order that already expired keeps it cancelled and flags a refund', async () => {
    const h = harness([{ ...pending(), status: OrderStatus.CANCELLED }]);
    const r = await h.send(capturedEvent());
    expect(r.outcome).toBe('LATE_PAYMENT');
    expect(h.rows[0].status).toBe(OrderStatus.CANCELLED);
    expect(h.rows[0].paymentIssue).toBe('PAID_AFTER_CANCELLATION');
    expect(h.notifier.sendStatusEmail).not.toHaveBeenCalled();
  });

  it('payment.failed marks the attempt failed; a later capture still pays the order', async () => {
    const h = harness([pending()]);
    expect((await h.send(capturedEvent({ event: 'payment.failed', status: 'failed' }), 'evt_f')).outcome).toBe('APPLIED');
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.FAILED);
    expect(h.history[0].note).toMatch(/Card declined/);
    expect((await h.send(capturedEvent({ payId: 'pay_2' }), 'evt_c')).outcome).toBe('APPLIED');
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.PAID);
  });

  it('payment.captured whose payment is not captured, and unknown event types, are recorded and ignored', async () => {
    const h = harness([pending()]);
    expect((await h.send(capturedEvent({ status: 'authorized' }), 'e1')).outcome).toBe('IGNORED');
    expect((await h.send({ ...capturedEvent(), event: 'payment.dispute.created' }, 'e2')).outcome).toBe('IGNORED');
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.PENDING);
    expect(h.events.size).toBe(2);
  });

  it('an event for an unknown Razorpay order is recorded as NO_ORDER', async () => {
    const h = harness([pending()]);
    const r = await h.send(capturedEvent({ orderId: 'order_ZZZ' }));
    expect(r.outcome).toBe('NO_ORDER');
    expect([...h.events.values()][0].outcome).toBe('NO_ORDER');
  });

  it('a full refund marks the order REFUNDED; a partial one is only noted', async () => {
    const refund = (amount: number, total: number, id: string) => ({
      entity: 'event',
      event: 'refund.processed',
      payload: { refund: { entity: { id, payment_id: 'pay_1', amount } }, payment: { entity: { id: 'pay_1', order_id: 'order_A', amount: 118000, amount_refunded: total } } },
    });
    const h = harness([{ ...pending(), status: OrderStatus.DELIVERED, paymentStatus: PaymentStatus.PAID }]);
    await h.send(refund(18000, 18000, 'r1'), 'er1');
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.PAID);
    expect(h.history[0].note).toMatch(/Partial refund/);
    await h.send(refund(100000, 118000, 'r2'), 'er2');
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.REFUNDED);
  });

  it('rejects a bad signature without recording anything, and refuses to run without a secret', async () => {
    const h = harness([pending()]);
    await expect(h.send(capturedEvent(), 'e1', 'f'.repeat(64))).rejects.toBeInstanceOf(BadRequestException);
    expect(h.events.size).toBe(0);
    expect(h.rows[0].paymentStatus).toBe(PaymentStatus.PENDING);
    h.config.get.mockReturnValue('' as never);
    await expect(h.send(capturedEvent())).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('without an event id header the body hash is the idempotency key', async () => {
    const h = harness([pending()]);
    const raw = Buffer.from(JSON.stringify(capturedEvent()));
    const a = await h.svc.handleRazorpayWebhook(raw, sign(raw), undefined);
    const b = await h.svc.handleRazorpayWebhook(raw, sign(raw), undefined);
    expect(a.eventId).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(b.outcome).toBe('DUPLICATE');
  });
});

describe('compareWithGateway (FR-PAY-007)', () => {
  const pay = (amount: number, status = 'captured', refunded = 0) => ({ id: 'p', status, amountCents: amount, amountRefundedCents: refunded, currency: 'INR' });
  const order = (paymentStatus: PaymentStatus, status = OrderStatus.ORDER_PLACED) => ({ paymentStatus, status, totalCents: 1000 });

  it('agrees when one captured payment matches a paid order', () => {
    expect(compareWithGateway(order(PaymentStatus.PAID), [pay(1000), pay(1000, 'failed')])).toEqual([]);
  });

  it('finds money captured for an unpaid or cancelled order', () => {
    const r = compareWithGateway(order(PaymentStatus.PENDING, OrderStatus.CANCELLED), [pay(1000)]);
    expect(r.map((i) => i.kind)).toEqual(['CAPTURED_NOT_RECORDED']);
    expect(r[0].message).toMatch(/refund/);
  });

  it('finds a paid order with nothing captured, and a double payment', () => {
    expect(compareWithGateway(order(PaymentStatus.PAID), [pay(1000, 'failed')]).map((i) => i.kind)).toEqual(['PAID_NOT_CAPTURED']);
    expect(compareWithGateway(order(PaymentStatus.PAID), [pay(1000), pay(1000)]).map((i) => i.kind)).toEqual(['CAPTURED_AMOUNT_DIFFERS']);
  });
});
