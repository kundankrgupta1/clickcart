import { Module } from '@nestjs/common';
import { InvoiceService } from './invoice.service';
import { AdminInvoicesController, CustomerInvoicesController } from './invoicing.controller';

/** FR-INVC-001: GST tax invoices per parcel, B2B details, e-invoice (manual IRP upload). */
@Module({
  controllers: [AdminInvoicesController, CustomerInvoicesController],
  providers: [InvoiceService],
  exports: [InvoiceService],
})
export class InvoicingModule {}
