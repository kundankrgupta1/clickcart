import { BadRequestException, Injectable } from '@nestjs/common';
import { PaymentProvider } from '../../database/entities/enums';
import { PaymentGateway } from './payment-gateway.interface';
import { RazorpayGateway } from './razorpay.gateway';

@Injectable()
export class PaymentGatewayRegistry {
  private readonly gateways: Map<PaymentProvider, PaymentGateway>;

  constructor(razorpay: RazorpayGateway) {
    this.gateways = new Map<PaymentProvider, PaymentGateway>([
      [PaymentProvider.RAZORPAY, razorpay],
    ]);
  }

  getGateway(provider: PaymentProvider): PaymentGateway {
    const gateway = this.gateways.get(provider);
    if (!gateway) {
      throw new BadRequestException(`Unsupported payment provider: ${provider}`);
    }
    return gateway;
  }
}
