import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';
import Razorpay from 'razorpay';
import { PaymentProvider } from '../../database/entities/enums';
import {
  CreatePaymentIntentInput,
  PaymentGateway,
  PaymentIntentResult,
} from './payment-gateway.interface';

@Injectable()
export class RazorpayGateway implements PaymentGateway {
  readonly provider = PaymentProvider.RAZORPAY;
  private readonly logger = new Logger(RazorpayGateway.name);
  private readonly client: Razorpay | null;
  private readonly keyId: string;
  private readonly keySecret: string;

  constructor(private readonly config: ConfigService) {
    this.keyId = this.config.get<string>('RAZORPAY_KEY_ID') || '';
    this.keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET') || '';

    if (this.keyId && this.keySecret) {
      this.client = new Razorpay({
        key_id: this.keyId,
        key_secret: this.keySecret,
      });
    } else {
      this.client = null;
      this.logger.warn('Razorpay keys not configured; operating in sandbox simulation mode.');
    }
  }

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult> {
    if (!this.client) {
      const simId = `rzp_test_${input.orderNumber.toLowerCase()}`;
      return {
        provider: PaymentProvider.RAZORPAY,
        referenceId: simId,
        mode: 'sandbox',
        clientPayload: {
          razorpayOrderId: simId,
          keyId: 'rzp_test_sandbox',
          amount: input.amountCents,
          currency: input.currency.toUpperCase(),
        },
      };
    }

    const rzpOrder = await this.client.orders.create({
      amount: input.amountCents,
      currency: input.currency.toUpperCase(),
      receipt: input.orderNumber,
      notes: { customerEmail: input.customerEmail },
    });

    return {
      provider: PaymentProvider.RAZORPAY,
      referenceId: rzpOrder.id,
      mode: 'live',
      clientPayload: {
        razorpayOrderId: rzpOrder.id,
        keyId: this.keyId,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency,
      },
    };
  }

  async verifyPayment(payload: Record<string, string>): Promise<boolean> {
    if (!this.keySecret) {
      return payload.sandboxVerified === 'true' || Boolean(payload.razorpayPaymentId);
    }
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = payload;
    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return false;
    }
    const expected = createHmac('sha256', this.keySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');
    return expected === razorpaySignature;
  }
}
