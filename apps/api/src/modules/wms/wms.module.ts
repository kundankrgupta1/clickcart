import { Module } from '@nestjs/common';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { OrdersModule } from '../orders/orders.module';
import { StockTransfersModule } from '../stock-transfers/stock-transfers.module';
import { WmsAccessGuard } from './wms-access.guard';
import { WmsAdminController } from './wms-admin.controller';
import { WmsController } from './wms.controller';
import { WmsFulfilmentService } from './wms-fulfilment.service';
import { WmsInventoryService } from './wms-inventory.service';
import { WmsStaffService } from './wms-staff.service';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { ReturnsModule } from '../returns/returns.module';

/** Per-warehouse operations (receiving → stock → pick → pack → dispatch) and staff. */
@Module({
  imports: [FulfillmentModule, OrdersModule, StockTransfersModule, InvoicingModule, ReturnsModule],
  controllers: [WmsController, WmsAdminController],
  providers: [WmsAccessGuard, WmsFulfilmentService, WmsInventoryService, WmsStaffService],
})
export class WmsModule {}
