import { Module } from '@nestjs/common';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { ProductImportController } from './product-import.controller';
import { ProductImportService } from './product-import.service';

/** FR-CAT-IMPORT: bulk product import from Excel, CSV or reviewed PDF rows. */
@Module({
  imports: [FulfillmentModule],
  controllers: [ProductImportController],
  providers: [ProductImportService],
})
export class ProductImportModule {}
