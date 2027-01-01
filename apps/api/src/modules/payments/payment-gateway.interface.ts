import { PaymentProvider } from '../../database/entities/enums';

export interface CreatePaymentIntentInput {
  orderNumber: string;
  amountCents: number;
  currency: string;
  customerEmail: string;
}

export interface PaymentIntentResult {
  provider: PaymentProvider;
  referenceId: string;
  clientPayload: Record<string, string | number | boolean>;
  mode: 'live' | 'sandbox';
}

/**
 * live: real keys configured.
 * sandbox: no keys, and simulated payments explicitly allowed (PAYMENTS_SANDBOX=true, never in production).
 * unavailable: neither; checkout must refuse before reserving stock.
 */
export type PaymentGatewayMode = 'live' | 'sandbox' | 'unavailable';

/** One payment the gateway holds for an order (reconciliation). */
export interface GatewayPayment {
  id: string;
  status: string;
  amountCents: number;
  amountRefundedCents: number;
  currency: string;
}

/** A refund as the gateway reports it (FR-RET-001). */
export interface GatewayRefund {
  id: string;
  paymentId: string;
  amountCents: number;
  /** Razorpay: pending | processed | failed. */
  status: string;
}

export interface PaymentGateway {
  readonly provider: PaymentProvider;
  readonly mode: PaymentGatewayMode;
  createPaymentIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult>;
  /**
   * True only when the payload proves payment of THIS order: the signature must be valid and
   * the gateway order id inside it must equal `expectedReference` (the order's paymentReference).
   */
  verifyPayment(payload: Record<string, string>, expectedReference: string): Promise<boolean>;
  /** The client payload for an order that already has a gateway reference (checkout replay). No network call. */
  intentFor(reference: string, amountCents: number, currency: string): PaymentIntentResult;
  /** Live only: the payments the gateway holds for this gateway order. */
  fetchOrderPayments?(reference: string): Promise<GatewayPayment[]>;
  /** Live only: refund part or all of a captured payment to its original method. */
  refundPayment?(paymentId: string, amountCents: number, opts: { receipt: string; notes?: Record<string, string> }): Promise<GatewayRefund>;
  /** Live only: the current state of a refund. */
  fetchRefund?(paymentId: string, refundId: string): Promise<GatewayRefund>;
}
