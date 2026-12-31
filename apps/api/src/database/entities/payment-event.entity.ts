import { Check, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

export type PaymentEventSource = 'WEBHOOK' | 'CLIENT_CALLBACK';

/**
 * What processing an event did. APPLIED changed the order; the others are recorded and left alone.
 * - DUPLICATE: the order already had this outcome (a repeat or a second event for the same payment),
 * - NO_ORDER: no order has this gateway order id,
 * - AMOUNT_MISMATCH: the amount or currency is not the order's; the order is flagged, not paid,
 * - LATE_PAYMENT: paid after the order was cancelled; flagged for a refund,
 * - IGNORED: an event type we do not act on, or one that cannot change this order now.
 */
export type PaymentEventOutcome = 'APPLIED' | 'DUPLICATE' | 'NO_ORDER' | 'AMOUNT_MISMATCH' | 'LATE_PAYMENT' | 'IGNORED';

/**
 * FR-PAY-006: every payment signal the API receives, verified or not acted on. The unique
 * (provider, gateway_event_id) makes webhook processing exactly-once: a redelivery finds the row.
 * Only the fields needed to reconcile are kept, never the raw payload (it holds the customer's
 * email, phone and card or VPA details); payload_sha256 identifies the exact body received.
 */
@Entity('payment_events')
@Index('uq_payment_events_gateway_event', ['provider', 'gatewayEventId'], { unique: true })
@Index('idx_payment_events_order', ['orderId'])
@Index('idx_payment_events_received', ['receivedAt'])
@Check('chk_payment_events_source', "\"source\" IN ('WEBHOOK', 'CLIENT_CALLBACK')")
@Check(
  'chk_payment_events_outcome',
  "\"outcome\" IN ('APPLIED', 'DUPLICATE', 'NO_ORDER', 'AMOUNT_MISMATCH', 'LATE_PAYMENT', 'IGNORED')",
)
export class PaymentEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 20 })
  provider: string;

  @Column({ type: 'varchar', length: 20 })
  source: PaymentEventSource;

  /** Razorpay's x-razorpay-event-id (or a hash of the body when absent). */
  @Column({ name: 'gateway_event_id', type: 'varchar', length: 100 })
  gatewayEventId: string;

  @Column({ name: 'event_type', type: 'varchar', length: 60 })
  eventType: string;

  @Column({ name: 'order_id', type: 'uuid', nullable: true })
  orderId: string | null;

  @Column({ name: 'gateway_order_id', type: 'varchar', length: 80, nullable: true })
  gatewayOrderId: string | null;

  @Column({ name: 'gateway_payment_id', type: 'varchar', length: 80, nullable: true })
  gatewayPaymentId: string | null;

  @Column({ name: 'amount_cents', type: 'int', nullable: true })
  amountCents: number | null;

  @Column({ type: 'varchar', length: 3, nullable: true })
  currency: string | null;

  @Column({ type: 'varchar', length: 20 })
  outcome: PaymentEventOutcome;

  @Column({ type: 'varchar', length: 300, nullable: true })
  message: string | null;

  @Column({ name: 'payload_sha256', type: 'char', length: 64, nullable: true })
  payloadSha256: string | null;

  @CreateDateColumn({ name: 'received_at', type: 'timestamptz' })
  receivedAt: Date;
}

/**
 * FR-ORD-004: one row per (customer, Idempotency-Key) sent to checkout. Written in the same
 * transaction as the order, so a retried or doubled request either waits for the first and gets
 * its order back, or (if the first failed and rolled back) is processed as new.
 */
@Entity('checkout_requests')
@Index('uq_checkout_requests_scope_key', ['scope', 'idempotencyKey'], { unique: true })
export class CheckoutRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** user:<id>. */
  @Column({ type: 'varchar', length: 80 })
  scope: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 100 })
  idempotencyKey: string;

  /** SHA-256 of the canonical request body: the same key with a different body is refused. */
  @Column({ name: 'request_sha256', type: 'char', length: 64 })
  requestSha256: string;

  @Column({ name: 'order_id', type: 'uuid', nullable: true })
  orderId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
