import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Category,
  InventoryLog,
  Product,
  ProductImage,
  ProductQuestion,
  ProductReview,
  ProductVariant,
  Subcategory,
} from '../../database/entities';
import { ProductsService } from './products.service';
import { ProductsController } from './products.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Product,
      ProductImage,
      ProductVariant,
      ProductReview,
      ProductQuestion,
      InventoryLog,
      Category,
      Subcategory,
    ]),
  ],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
