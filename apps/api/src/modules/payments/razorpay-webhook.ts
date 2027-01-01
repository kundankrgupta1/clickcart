import { createHash, createHmac, timingSafeEqual } from 'crypto';

/**
 * Razorpay webhooks (FR-PAY-006). Razorpay signs the exact request body with the webhook secret
 * set in its dashboard: X-Razorpay-Signature = hex(HMAC-SHA256(rawBody, secret)). The body must be
 * checked byte for byte, before any JSON parsing. X-Razorpay-Event-Id is the same on every
 * redelivery of one event, so it is the idempotency key.
 */
export function verifyRazorpayWebhookSignature(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
  if (!secret || !signature || !/^[0-9a-f]{64}$/i.test(signature.trim())) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  const given = Buffer.from(signature.trim(), 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** The webhook event types this API acts on; everything else is recorded as IGNORED. */
export const PAID_EVENTS = new Set(['payment.captured', 'order.paid']);
export const FAILED_EVENTS = new Set(['payment.failed']);
export const REFUND_EVENTS = new Set(['refund.processed', 'refund.failed']);

/** The fields of a Razorpay event that reconciliation needs. Nothing personal is kept. */
export interface NormalizedPaymentEvent {
  eventType: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  /** Payment amount, paise. */
  amountCents: number | null;
  currency: string | null;
  /** payment.entity.status: created | authorized | captured | refunded | failed. */
  paymentStatus: string | null;
  /** Total refunded so far on this payment, paise. */
  amountRefundedCents: number | null;
  /** refund.processed: this refund's amount, paise. */
  refundCents: number | null;
  /** refund.*: Razorpay refund id (rfnd_...) and its status. */
  refundId: string | null;
  refundStatus: string | null;
  /** payment.failed: Razorpay's short reason, for the timeline. */
  errorDescription: string | null;
}

const str = (v: unknown, max = 80): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);

/** Reads a parsed webhook body. Returns null if it is not a Razorpay event. */
export function normalizeRazorpayEvent(body: unknown): NormalizedPaymentEvent | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, any>;
  const eventType = str(b.event, 60);
  if (!eventType || b.entity !== 'event') return null;
  const payment = b.payload?.payment?.entity ?? null;
  const order = b.payload?.order?.entity ?? null;
  const refund = b.payload?.refund?.entity ?? null;
  return {
    eventType,
    gatewayOrderId: str(payment?.order_id) ?? str(order?.id),
    gatewayPaymentId: str(payment?.id) ?? str(refund?.payment_id),
    amountCents: int(payment?.amount) ?? int(order?.amount_paid),
    currency: str(payment?.currency, 3) ?? str(order?.currency, 3),
    paymentStatus: str(payment?.status, 20),
    amountRefundedCents: int(payment?.amount_refunded),
    refundCents: int(refund?.amount),
    refundId: str(refund?.id),
    refundStatus: str(refund?.status, 20),
    errorDescription: str(payment?.error_description, 200),
  };
}

/** Stable JSON (sorted keys) so the same request always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
