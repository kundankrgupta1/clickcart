import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Cart,
  CartItem,
  InventoryLog,
  Order,
  OrderItem,
  OrderStatusHistory,
  ProductVariant,
} from '../../database/entities';
import { PaymentsModule } from '../payments/payments.module';
import { OrdersService } from './orders.service';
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
    ]),
    PaymentsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService, OrderNotificationService],
  exports: [OrdersService],
})
export class OrdersModule {}
