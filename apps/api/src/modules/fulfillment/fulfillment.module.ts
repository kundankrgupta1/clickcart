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
import { LOGISTICS_PROVIDER } from './fulfillment.constants';
import { ZoneRateCardProvider } from './logistics/zone-rate-card.provider';
import { ServiceabilityService } from './serviceability.service';
import { ShipmentLifecycleService } from './shipment-lifecycle.service';
import { ShipmentPlannerService } from './shipment-planner.service';
import { WarehouseSelectorService } from './warehouse-selector.service';
import { WarehouseStockService } from './warehouse-stock.service';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';

/**
 * Multi-warehouse inventory, PIN-code serviceability, delivery estimation (TAT) and
 * split-order routing.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([Warehouse, WarehouseInventory, PincodeServiceabilityCache, OrderShipment]),
  ],
  controllers: [DeliveryController, WarehousesController],
  providers: [
    // Swap for a real courier adapter (e.g. ShiprocketProvider) once an account exists.
    { provide: LOGISTICS_PROVIDER, useClass: ZoneRateCardProvider },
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
    ShipmentPlannerService,
    WarehouseStockService,
    ShipmentLifecycleService,
    WarehousesService,
  ],
})
export class FulfillmentModule {}
