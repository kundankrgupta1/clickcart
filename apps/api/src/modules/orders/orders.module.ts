import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Cart,
  CartItem,
  InventoryLog,
  Order,
  OrderItem,
  OrderShipment,
  OrderStatusHistory,
  PaymentEvent,
  CheckoutRequest,
  ProductVariant,
} from '../../database/entities';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { ReturnsModule } from '../returns/returns.module';
import { LogisticsWebhookController } from './logistics-webhook.controller';
import { PaymentsModule } from '../payments/payments.module';
import { OrdersService } from './orders.service';
import { UnpaidOrderExpiryService } from './unpaid-order-expiry.service';
import { OrdersController } from './orders.controller';
import { OrderNotificationService } from './order-notification.service';
import { PaymentConfirmationService } from './payment-confirmation.service';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PaymentWebhookController } from './payment-webhook.controller';
import { PaymentsAdminController } from './payments-admin.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order,
      OrderItem,
      OrderStatusHistory,
      ProductVariant,
      InventoryLog,
      Cart,
      CartItem,
      OrderShipment,
      PaymentEvent,
      CheckoutRequest,
    ]),
    PaymentsModule,
    FulfillmentModule,
    ReturnsModule,
  ],
  controllers: [OrdersController, LogisticsWebhookController, PaymentWebhookController, PaymentsAdminController],
  providers: [OrdersService, OrderNotificationService, UnpaidOrderExpiryService, PaymentConfirmationService, PaymentReconciliationService],
  exports: [OrdersService],
})
export class OrdersModule {}
