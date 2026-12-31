import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { InventoryLog, ProductVariant } from '../../database/entities';
import { InventoryService } from './inventory.service';
import { InventoryController } from './inventory.controller';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';

@Module({
  imports: [TypeOrmModule.forFeature([ProductVariant, InventoryLog]), FulfillmentModule],
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
