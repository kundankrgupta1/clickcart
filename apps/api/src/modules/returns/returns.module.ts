import { Module } from '@nestjs/common';
import { FulfillmentModule } from '../fulfillment/fulfillment.module';
import { InvoicingModule } from '../invoicing/invoicing.module';
import { PaymentsModule } from '../payments/payments.module';
import { BankAccountService } from './bank-account.service';
import { RefundService } from './refund.service';
import { AdminReturnsController, CustomerReturnsController } from './returns.controller';
import { ReturnsService } from './returns.service';

/** FR-RET-001: returns, replacements, refunds (Razorpay / bank transfer for COD) and credit notes. */
@Module({
  imports: [FulfillmentModule, InvoicingModule, PaymentsModule],
  controllers: [CustomerReturnsController, AdminReturnsController],
  providers: [BankAccountService, RefundService, ReturnsService],
  exports: [BankAccountService, RefundService, ReturnsService],
})
export class ReturnsModule {}
