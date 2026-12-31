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
  ProductVariant,
} from '../../database/entities';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { LogisticsWebhookController } from './logistics-webhook.controller';
import { PaymentsModule } from '../payments/payments.module';
import { OrdersService } from './orders.service';
import { UnpaidOrderExpiryService } from './unpaid-order-expiry.service';
import { OrdersController } from './orders.controller';
import { OrderNotificationService } from './order-notification.service';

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
    ]),
    PaymentsModule,
    FulfillmentModule,
  ],
  controllers: [OrdersController, LogisticsWebhookController],
  providers: [OrdersService, OrderNotificationService, UnpaidOrderExpiryService],
  exports: [OrdersService],
})
export class OrdersModule {}
