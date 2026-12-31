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

export interface PaymentGateway {
  readonly provider: PaymentProvider;
  readonly mode: PaymentGatewayMode;
  createPaymentIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult>;
  /**
   * True only when the payload proves payment of THIS order: the signature must be valid and
   * the gateway order id inside it must equal `expectedReference` (the order's paymentReference).
   */
  verifyPayment(payload: Record<string, string>, expectedReference: string): Promise<boolean>;
}
