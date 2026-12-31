import { Module } from '@nestjs/common';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { InventoryReconciliationService } from './inventory-reconciliation.service';
import { StockOperationsService } from './stock-operations.service';
import { StockTransfersController } from './stock-transfers.controller';
import { StockTransfersService } from './stock-transfers.service';

/** Inter-warehouse transfers, idempotent stock operations and stock reconciliation (Phase 4). */
@Module({
  imports: [FulfillmentModule],
  controllers: [StockTransfersController],
  providers: [StockTransfersService, StockOperationsService, InventoryReconciliationService],
  exports: [StockTransfersService, StockOperationsService, InventoryReconciliationService],
})
export class StockTransfersModule {}
