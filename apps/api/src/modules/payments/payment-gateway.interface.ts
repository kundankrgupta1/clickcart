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

export interface PaymentGateway {
  readonly provider: PaymentProvider;
  createPaymentIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult>;
  verifyPayment(payload: Record<string, string>): Promise<boolean>;
}
