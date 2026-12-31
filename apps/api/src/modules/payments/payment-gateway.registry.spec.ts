import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ServiceUnavailableException } from '@nestjs/common';
import { createHmac } from 'crypto';
import { PaymentGatewayRegistry } from './payment-gateway.registry';
import { RazorpayGateway } from './razorpay.gateway';
import { PaymentProvider } from '../../database/entities/enums';

const configWith = (env: Record<string, string>) => ({ get: (k: string) => env[k] ?? '' }) as unknown as ConfigService;
const intentInput = { orderNumber: 'ORD-TEST-1', amountCents: 249900, currency: 'INR', customerEmail: 'buyer@example.com' };

describe('PaymentGatewayRegistry', () => {
  it('resolves the Razorpay gateway', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [PaymentGatewayRegistry, RazorpayGateway, { provide: ConfigService, useValue: configWith({ PAYMENTS_SANDBOX: 'true' }) }],
    }).compile();
    const gw = moduleRef.get(PaymentGatewayRegistry).getGateway(PaymentProvider.RAZORPAY);
    expect(gw.provider).toBe(PaymentProvider.RAZORPAY);
  });
});

describe('RazorpayGateway modes (FR-PAY-003)', () => {
  it('without keys and without PAYMENTS_SANDBOX it is unavailable and refuses to create intents', async () => {
    const gw = new RazorpayGateway(configWith({}));
    expect(gw.mode).toBe('unavailable');
    await expect(gw.createPaymentIntent(intentInput)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(await gw.verifyPayment({ sandboxVerified: 'true' }, 'rzp_sandbox_ord-test-1')).toBe(false);
  });

  it('never allows sandbox in production, even with PAYMENTS_SANDBOX=true', () => {
    expect(new RazorpayGateway(configWith({ PAYMENTS_SANDBOX: 'true', NODE_ENV: 'production' })).mode).toBe('unavailable');
  });

  it('sandbox creates an INR test intent and accepts only an explicit confirmation for that order', async () => {
    const gw = new RazorpayGateway(configWith({ PAYMENTS_SANDBOX: 'true' }));
    expect(gw.mode).toBe('sandbox');
    const intent = await gw.createPaymentIntent(intentInput);
    expect(intent.mode).toBe('sandbox');
    expect(intent.clientPayload.currency).toBe('INR');
    const ref = intent.referenceId;
    expect(await gw.verifyPayment({ sandboxVerified: 'true', razorpayOrderId: ref }, ref)).toBe(true);
    expect(await gw.verifyPayment({ sandboxVerified: 'true', razorpayOrderId: 'rzp_sandbox_other' }, ref)).toBe(false);
    expect(await gw.verifyPayment({ razorpayPaymentId: 'pay_anything', razorpayOrderId: ref }, ref)).toBe(false);
  });
});

describe('RazorpayGateway live verification (FR-PAY-001)', () => {
  const secret = 'test_secret_value';
  const gw = new RazorpayGateway(configWith({ RAZORPAY_KEY_ID: 'rzp_test_key', RAZORPAY_KEY_SECRET: secret }));
  const sign = (orderId: string, paymentId: string) => createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');

  it('is live when keys are set', () => expect(gw.mode).toBe('live'));

  it('accepts a valid signature for this order', async () => {
    const p = { razorpayOrderId: 'order_A', razorpayPaymentId: 'pay_1', razorpaySignature: sign('order_A', 'pay_1') };
    expect(await gw.verifyPayment(p, 'order_A')).toBe(true);
  });

  it("rejects a valid signature from a different order (replay onto someone else's order)", async () => {
    const p = { razorpayOrderId: 'order_B', razorpayPaymentId: 'pay_2', razorpaySignature: sign('order_B', 'pay_2') };
    expect(await gw.verifyPayment(p, 'order_A')).toBe(false);
  });

  it('rejects a bad signature, missing fields and the sandbox flag', async () => {
    expect(await gw.verifyPayment({ razorpayOrderId: 'order_A', razorpayPaymentId: 'pay_1', razorpaySignature: 'f'.repeat(64) }, 'order_A')).toBe(false);
    expect(await gw.verifyPayment({ razorpayOrderId: 'order_A', razorpayPaymentId: 'pay_1', razorpaySignature: 'short' }, 'order_A')).toBe(false);
    expect(await gw.verifyPayment({ razorpayOrderId: 'order_A' }, 'order_A')).toBe(false);
    expect(await gw.verifyPayment({ sandboxVerified: 'true', razorpayOrderId: 'order_A' }, 'order_A')).toBe(false);
    expect(await gw.verifyPayment({ razorpayOrderId: 'order_A', razorpayPaymentId: 'pay_1', razorpaySignature: sign('order_A', 'pay_1') }, '')).toBe(false);
  });
});
