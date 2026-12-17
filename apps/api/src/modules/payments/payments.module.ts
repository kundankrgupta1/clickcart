import { Module } from '@nestjs/common';
import { RazorpayGateway } from './razorpay.gateway';
import { PaymentGatewayRegistry } from './payment-gateway.registry';

@Module({
  providers: [RazorpayGateway, PaymentGatewayRegistry],
  exports: [PaymentGatewayRegistry],
})
export class PaymentsModule {}
