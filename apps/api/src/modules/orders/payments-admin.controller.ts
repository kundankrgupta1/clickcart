import { Controller, DefaultValuePipe, Get, ParseIntPipe, Query } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { PaymentReconciliationService } from './payment-reconciliation.service';

/** FR-PAY-007: payment reconciliation and the payment signal log (central admin only). */
@ApiTags('Admin / Payments')
@Controller('api/v1/admin/payments')
@CentralAdminOnly()
export class PaymentsAdminController {
  constructor(private readonly reconciliation: PaymentReconciliationService) {}

  @Get('reconciliation')
  @ApiQuery({ name: 'days', required: false, description: 'Orders created in the last N days (1–90, default 7)' })
  @ApiOperation({ summary: 'Compare orders with payment signals and, with live keys, Razorpay. Reports only; changes nothing.' })
  report(@Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number) {
    return this.reconciliation.report({ days });
  }

  @Get('events')
  @ApiQuery({ name: 'limit', required: false })
  @ApiOperation({ summary: 'Latest payment signals (webhooks and checkout callbacks) and what each did' })
  events(@Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number) {
    return this.reconciliation.recentEvents(limit);
  }
}
