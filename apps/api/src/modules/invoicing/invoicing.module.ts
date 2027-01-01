import { Module } from '@nestjs/common';
import { CreditNoteService } from './credit-note.service';
import { InvoiceService } from './invoice.service';
import { AdminCreditNotesController, AdminInvoicesController, CustomerCreditNotesController, CustomerInvoicesController } from './invoicing.controller';

/** FR-INVC-001 / FR-RET-001: GST tax invoices per parcel, credit notes, e-invoice (manual IRP upload). */
@Module({
  controllers: [AdminInvoicesController, CustomerInvoicesController, AdminCreditNotesController, CustomerCreditNotesController],
  providers: [InvoiceService, CreditNoteService],
  exports: [InvoiceService, CreditNoteService],
})
export class InvoicingModule {}
