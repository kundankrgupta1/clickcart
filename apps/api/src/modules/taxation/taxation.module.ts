import { Global, Module } from '@nestjs/common';
import { TaxAdminService } from './tax-admin.service';
import { TaxController } from './tax.controller';
import { TaxService } from './tax.service';

/** FR-TAX-001: GST registrations, HSN master, verified tax rules and the GST engine. */
@Global()
@Module({
  controllers: [TaxController],
  providers: [TaxService, TaxAdminService],
  exports: [TaxService],
})
export class TaxationModule {}
