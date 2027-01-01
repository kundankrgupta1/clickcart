import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import Razorpay from 'razorpay';
import { PaymentProvider } from '../../database/entities/enums';
import {
  CreatePaymentIntentInput,
  GatewayPayment,
  GatewayRefund,
  PaymentGateway,
  PaymentGatewayMode,
  PaymentIntentResult,
} from './payment-gateway.interface';

const SANDBOX_PREFIX = 'rzp_sandbox_';

@Injectable()
export class RazorpayGateway implements PaymentGateway {
  readonly provider = PaymentProvider.RAZORPAY;
  readonly mode: PaymentGatewayMode;
  private readonly logger = new Logger(RazorpayGateway.name);
  private readonly client: Razorpay | null;
  private readonly keyId: string;
  private readonly keySecret: string;

  constructor(private readonly config: ConfigService) {
    this.keyId = this.config.get<string>('RAZORPAY_KEY_ID') || '';
    this.keySecret = this.config.get<string>('RAZORPAY_KEY_SECRET') || '';

    if (this.keyId && this.keySecret) {
      this.client = new Razorpay({ key_id: this.keyId, key_secret: this.keySecret });
      this.mode = 'live';
      return;
    }

    this.client = null;
    const production = this.config.get<string>('NODE_ENV') === 'production';
    const sandboxAllowed = this.config.get<string>('PAYMENTS_SANDBOX') === 'true' && !production;
    this.mode = sandboxAllowed ? 'sandbox' : 'unavailable';
    if (sandboxAllowed) {
      this.logger.warn('Razorpay keys not set: SANDBOX payments are enabled (PAYMENTS_SANDBOX=true). Orders can be marked paid without money.');
    } else {
      this.logger.warn(
        production
          ? 'Razorpay keys not set: checkout is disabled. Sandbox payments are never allowed in production.'
          : 'Razorpay keys not set: checkout is disabled. Set PAYMENTS_SANDBOX=true for simulated test payments.',
      );
    }
  }

  async createPaymentIntent(input: CreatePaymentIntentInput): Promise<PaymentIntentResult> {
    if (this.mode === 'unavailable') {
      throw new ServiceUnavailableException('Online payment is not configured. Please try again later.');
    }
    if (this.mode === 'sandbox') {
      const simId = `${SANDBOX_PREFIX}${input.orderNumber.toLowerCase()}`;
      return {
        provider: PaymentProvider.RAZORPAY,
        referenceId: simId,
        mode: 'sandbox',
        clientPayload: {
          razorpayOrderId: simId,
          amount: input.amountCents,
          currency: input.currency.toUpperCase(),
        },
      };
    }

    const rzpOrder = await this.client!.orders.create({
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
        amount: Number(rzpOrder.amount),
        currency: rzpOrder.currency,
      },
    };
  }

  intentFor(reference: string, amountCents: number, currency: string): PaymentIntentResult {
    const sandbox = reference.startsWith(SANDBOX_PREFIX);
    return {
      provider: PaymentProvider.RAZORPAY,
      referenceId: reference,
      mode: sandbox ? 'sandbox' : 'live',
      clientPayload: sandbox
        ? { razorpayOrderId: reference, amount: amountCents, currency: currency.toUpperCase() }
        : { razorpayOrderId: reference, keyId: this.keyId, amount: amountCents, currency: currency.toUpperCase() },
    };
  }

  /** Razorpay GET /v1/orders/:id/payments (SDK orders.fetchPayments). Live keys only. */
  async fetchOrderPayments(reference: string): Promise<GatewayPayment[]> {
    if (this.mode !== 'live' || !this.client) throw new ServiceUnavailableException('Razorpay live keys are not configured');
    if (reference.startsWith(SANDBOX_PREFIX)) return [];
    const res = await this.client.orders.fetchPayments(reference);
    return (res.items ?? []).map((p) => ({
      id: String(p.id),
      status: String(p.status),
      amountCents: Number(p.amount),
      amountRefundedCents: Number(p.amount_refunded ?? 0),
      currency: String(p.currency),
    }));
  }

  /**
   * Razorpay POST /v1/payments/:id/refund (SDK payments.refund), normal speed, to the original
   * payment method. `receipt` is our refund number. Live keys only: nothing is simulated here.
   */
  async refundPayment(paymentId: string, amountCents: number, opts: { receipt: string; notes?: Record<string, string> }): Promise<GatewayRefund> {
    if (this.mode !== 'live' || !this.client) throw new ServiceUnavailableException('Razorpay live keys are not configured, so refunds cannot be sent');
    const r = await this.client.payments.refund(paymentId, { amount: amountCents, speed: 'normal', receipt: opts.receipt, notes: opts.notes ?? {} });
    return { id: String(r.id), paymentId: String(r.payment_id), amountCents: Number(r.amount ?? amountCents), status: String(r.status) };
  }

  /** Razorpay GET /v1/payments/:id/refunds/:refund_id (SDK payments.fetchRefund). */
  async fetchRefund(paymentId: string, refundId: string): Promise<GatewayRefund> {
    if (this.mode !== 'live' || !this.client) throw new ServiceUnavailableException('Razorpay live keys are not configured');
    const r = await this.client.payments.fetchRefund(paymentId, refundId);
    return { id: String(r.id), paymentId: String(r.payment_id), amountCents: Number(r.amount ?? 0), status: String(r.status) };
  }

  /**
   * Live: HMAC-SHA256(order_id|payment_id) with the key secret, compared in constant time, and
   * order_id must be this order's Razorpay order. The Razorpay order was created server-side
   * with the server-computed amount, so a valid signature also proves the amount.
   * Sandbox: an explicit test confirmation for this order's sandbox reference only.
   */
  async verifyPayment(payload: Record<string, string>, expectedReference: string): Promise<boolean> {
    if (!expectedReference) return false;
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = payload ?? {};

    if (this.mode === 'sandbox') {
      return (
        payload?.sandboxVerified === 'true' &&
        expectedReference.startsWith(SANDBOX_PREFIX) &&
        razorpayOrderId === expectedReference
      );
    }
    if (this.mode !== 'live') return false;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) return false;
    if (razorpayOrderId !== expectedReference) return false;
    const expected = createHmac('sha256', this.keySecret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(String(razorpaySignature), 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
