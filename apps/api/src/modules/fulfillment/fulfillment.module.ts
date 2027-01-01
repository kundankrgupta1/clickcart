import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  OrderShipment,
  PincodeServiceabilityCache,
  Warehouse,
  WarehouseInventory,
} from '../../database/entities';
import { ServiceabilityCacheService } from './cache/serviceability-cache.service';
import { DeliveryController } from './delivery.controller';
import { DeliveryService } from './delivery.service';
import { LogisticsController } from './logistics/logistics.controller';
import { LogisticsSettingsService } from './logistics/logistics-settings.service';
import { ServiceabilityService } from './serviceability.service';
import { ShipmentLifecycleService } from './shipment-lifecycle.service';
import { ShipmentPlannerService } from './shipment-planner.service';
import { WarehouseSelectorService } from './warehouse-selector.service';
import { WarehouseStockService } from './warehouse-stock.service';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';
import { InvoicingModule } from '../invoicing/invoicing.module';

/**
 * Multi-warehouse inventory, PIN-code serviceability, delivery estimation (TAT) and
 * split-order routing.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Warehouse, WarehouseInventory, PincodeServiceabilityCache, OrderShipment]),
    InvoicingModule,
  ],
  controllers: [DeliveryController, WarehousesController, LogisticsController],
  providers: [
    // FR-LOG-001: settings and the provider registry (MANUAL only until a courier API is built and tested).
    LogisticsSettingsService,
    ServiceabilityCacheService,
    ServiceabilityService,
    WarehouseSelectorService,
    ShipmentPlannerService,
    WarehouseStockService,
    ShipmentLifecycleService,
    WarehousesService,
    DeliveryService,
  ],
  exports: [
    LogisticsSettingsService,
    ShipmentPlannerService,
    WarehouseStockService,
    ShipmentLifecycleService,
    WarehousesService,
  ],
})
export class FulfillmentModule {}
