import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Order,
  Product,
  User,
  UserAddress,
  UserGiftCard,
  UserPaymentMethod,
  UserProductActivity,
  WishlistItem,
} from '../../database/entities';
import { CustomerController } from './customer.controller';
import { CustomerService } from './customer.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserAddress,
      UserPaymentMethod,
      UserGiftCard,
      UserProductActivity,
      Order,
      Product,
      WishlistItem,
    ]),
  ],
  controllers: [CustomerController],
  providers: [CustomerService],
})
export class CustomerModule {}
