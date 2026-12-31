import 'reflect-metadata';
import { createHmac, randomUUID } from 'crypto';
import dataSource from './data-source';

/**
 * Development only: sends a Razorpay-style webhook, signed with RAZORPAY_WEBHOOK_SECRET from
 * apps/api/.env, to the LOCAL API, for an existing order. Exercises the real route (raw body,
 * signature, idempotency) before a public HTTPS address exists.
 *
 *   npm run webhook:test -- --order ORD-20261231-XXXXX                  payment.captured, full amount
 *   npm run webhook:test -- --order ORD-... --event payment.failed
 *   npm run webhook:test -- --order ORD-... --amount 100               wrong amount (flagged, not paid)
 *   npm run webhook:test -- --order ORD-... --event-id evt_same        send twice to see DUPLICATE
 *
 * It is a simulated event: no money moves and Razorpay is not contacted. Refuses NODE_ENV=production
 * and any API address other than localhost. The secret is never printed.
 */
const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run with NODE_ENV=production');
  const orderNumber = arg('order');
  if (!orderNumber) throw new Error('Usage: npm run webhook:test -- --order <order number> [--event payment.captured|payment.failed|order.paid] [--amount <paise>] [--event-id <id>]');
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET ?? '';
  if (!secret) throw new Error('RAZORPAY_WEBHOOK_SECRET is not set in apps/api/.env');
  const api = new URL(process.env.WEBHOOK_TEST_API ?? `http://localhost:${process.env.PORT || 4000}`);
  if (!['localhost', '127.0.0.1'].includes(api.hostname)) throw new Error('Only a local API can be targeted');

  await dataSource.initialize();
  const [order] = await dataSource.query(`SELECT order_number, payment_reference, total_cents, currency FROM orders WHERE order_number = $1`, [orderNumber]);
  await dataSource.destroy();
  if (!order?.payment_reference) throw new Error(`Order ${orderNumber} not found or has no payment reference`);

  const event = arg('event') ?? 'payment.captured';
  const amount = arg('amount') ? Number(arg('amount')) : Number(order.total_cents);
  const failed = event === 'payment.failed';
  const body = JSON.stringify({
    entity: 'event',
    account_id: 'acc_local_test',
    event,
    contains: ['payment'],
    created_at: Math.floor(Date.now() / 1000),
    payload: {
      payment: {
        entity: {
          id: `pay_test_${randomUUID().replace(/-/g, '').slice(0, 14)}`,
          entity: 'payment',
          amount,
          currency: order.currency,
          status: failed ? 'failed' : 'captured',
          order_id: order.payment_reference,
          error_description: failed ? 'Simulated failure (local test)' : null,
        },
      },
      ...(event === 'order.paid' ? { order: { entity: { id: order.payment_reference, amount_paid: amount, currency: order.currency } } } : {}),
    },
  });
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  const eventId = arg('event-id') ?? `evt_test_${randomUUID().replace(/-/g, '').slice(0, 14)}`;
  const res = await fetch(new URL('/api/v1/payments/razorpay/webhook', api), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature, 'X-Razorpay-Event-Id': eventId },
    body,
  });
  console.log(`${event} for ${orderNumber} (${order.payment_reference}), event id ${eventId}: HTTP ${res.status}`);
  console.log(await res.text());
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
