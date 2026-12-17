import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { PaymentGatewayRegistry } from './payment-gateway.registry';
import { RazorpayGateway } from './razorpay.gateway';
import { PaymentProvider } from '../../database/entities/enums';

describe('PaymentGatewayRegistry', () => {
  let registry: PaymentGatewayRegistry;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        PaymentGatewayRegistry,
        RazorpayGateway,
        {
          provide: ConfigService,
          useValue: { get: () => '' },
        },
      ],
    }).compile();

    registry = moduleRef.get(PaymentGatewayRegistry);
  });

  it('creates sandbox Razorpay payment intent in INR when keys are unset', async () => {
    const gw = registry.getGateway(PaymentProvider.RAZORPAY);
    const result = await gw.createPaymentIntent({
      orderNumber: 'ORD-TEST-1',
      amountCents: 249900,
      currency: 'INR',
      customerEmail: 'buyer@example.com',
    });
    expect(result.provider).toBe(PaymentProvider.RAZORPAY);
    expect(result.mode).toBe('sandbox');
    expect(result.referenceId).toContain('rzp_test_');
    expect(result.clientPayload.currency).toBe('INR');
  });
});
