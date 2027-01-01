import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthAdminPayload, AuthUserPayload, CurrentAdmin, CurrentUser } from '../../common/decorators/current-user.decorator';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { BankAccountService } from './bank-account.service';
import { RefundService } from './refund.service';
import {
  AdminCreateReturnDto,
  BankAccountDto,
  BankTransferDto,
  ConfirmRazorpayRefundDto,
  CreateReturnDto,
  InspectReturnDto,
  NoteDto,
  RefundQueryDto,
  RejectReturnDto,
  RequiredNoteDto,
  ReturnQueryDto,
  SchedulePickupDto,
} from './returns.dto';
import { ReturnsService } from './returns.service';

/** FR-RET-001: the customer's returns, replacements and refunds on their own orders. */
@ApiTags('Returns')
@Controller('api/v1')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class CustomerReturnsController {
  constructor(
    private readonly returns: ReturnsService,
    private readonly refunds: RefundService,
    private readonly bank: BankAccountService,
  ) {}

  @Get('orders/my/:orderNumber/returns')
  @ApiOperation({ summary: 'What can be returned or replaced now, with existing returns and refunds' })
  view(@Param('orderNumber') orderNumber: string, @CurrentUser() user: AuthUserPayload) {
    return this.returns.customerView(user.sub, orderNumber);
  }

  @Post('orders/my/:orderNumber/returns')
  create(@Param('orderNumber') orderNumber: string, @Body() dto: CreateReturnDto, @CurrentUser() user: AuthUserPayload) {
    return this.returns.createByCustomer(user.sub, orderNumber, dto);
  }

  @Post('orders/my/:orderNumber/returns/:id/cancel')
  cancel(@Param('orderNumber') orderNumber: string, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUserPayload) {
    return this.returns.cancelByCustomer(user.sub, orderNumber, id);
  }

  @Get('customer/bank-account')
  @ApiOperation({ summary: 'The saved refund bank account (masked)' })
  bankAccount(@CurrentUser() user: AuthUserPayload) {
    return this.bank.get(user.sub);
  }

  @Put('customer/bank-account')
  @ApiOperation({ summary: 'Save the bank account for Cash on Delivery refunds; the holder name must match the account name' })
  async saveBankAccount(@Body() dto: BankAccountDto, @CurrentUser() user: AuthUserPayload) {
    const saved = await this.bank.save(user.sub, dto);
    const id = await this.bank.idFor(user.sub);
    if (id) await this.refunds.attachBankAccount(user.sub, id);
    return saved;
  }
}

/** FR-RET-001: returns and refunds in the admin panel. */
@ApiTags('Returns')
@Controller('api/v1/admin')
export class AdminReturnsController {
  constructor(
    private readonly returns: ReturnsService,
    private readonly refunds: RefundService,
  ) {}

  @Get('returns')
  @CentralAdminOnly()
  list(@Query() q: ReturnQueryDto) {
    return this.returns.list(q);
  }

  @Get('returns/:id')
  @CentralAdminOnly()
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.returns.detail(id);
  }

  @Get('orders/:orderId/returns')
  @CentralAdminOnly()
  forOrder(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.returns.listForOrder(orderId);
  }

  @Post('orders/:orderId/returns')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Raise a return for the customer (approved at once; outside the policy needs a reason)' })
  create(@Param('orderId', ParseUUIDPipe) orderId: string, @Body() dto: AdminCreateReturnDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.returns.createByAdmin(orderId, dto, admin.sub);
  }

  @Post('returns/:id/approve')
  @CentralAdminOnly()
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.returns.approve(id, admin.sub, dto.note);
  }

  @Post('returns/:id/reject')
  @CentralAdminOnly()
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RejectReturnDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.returns.reject(id, admin.sub, dto.reason);
  }

  @Post('returns/:id/pickup')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Record the manual courier pickup and its real AWB' })
  pickup(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SchedulePickupDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.returns.schedulePickup(id, dto, admin.sub);
  }

  @Post('returns/:id/inspect')
  @CentralAdminOnly()
  inspect(@Param('id', ParseUUIDPipe) id: string, @Body() dto: InspectReturnDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.returns.inspect(id, dto, { adminId: admin.sub });
  }

  @Post('returns/:id/retry-replacement')
  @CentralAdminOnly()
  retryReplacement(@Param('id', ParseUUIDPipe) id: string) {
    return this.returns.retryReplacement(id);
  }

  @Post('returns/:id/refund-instead')
  @CentralAdminOnly()
  refundInstead(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.returns.refundInstead(id, admin.sub);
  }

  // ------------------------------------------------------------------ refunds

  @Get('refunds')
  @CentralAdminOnly()
  listRefunds(@Query() q: RefundQueryDto) {
    return this.refunds.list(q);
  }

  @Get('refunds/:id')
  @CentralAdminOnly()
  getRefund(@Param('id', ParseUUIDPipe) id: string) {
    return this.refunds.detail(id);
  }

  @Get('orders/:orderId/refunds')
  @CentralAdminOnly()
  refundsForOrder(@Param('orderId', ParseUUIDPipe) orderId: string) {
    return this.refunds.listForOrder(orderId);
  }

  @Post('orders/:orderId/refunds')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Refund a cancelled order that was paid online (once)' })
  refundCancelled(@Param('orderId', ParseUUIDPipe) orderId: string, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.refunds.createForCancelledOrder(orderId, admin.sub);
  }

  @Post('refunds/:id/send')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Send an online refund through Razorpay (admin approval)' })
  send(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.refunds.send(id, admin.sub);
  }

  @Post('refunds/:id/bank-transfer')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Record the bank transfer (UTR) that paid a Cash on Delivery refund' })
  bankTransfer(@Param('id', ParseUUIDPipe) id: string, @Body() dto: BankTransferDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.refunds.recordBankTransfer(id, dto.reference, admin.sub);
  }

  @Post('refunds/:id/confirm-razorpay')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Link a refund whose Razorpay call gave no answer to the refund id Razorpay shows (checked with Razorpay)' })
  confirmRazorpay(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ConfirmRazorpayRefundDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.refunds.confirmRazorpayRefund(id, dto.gatewayRefundId, admin.sub);
  }

  @Post('refunds/:id/mark-failed')
  @CentralAdminOnly()
  markFailed(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RequiredNoteDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.refunds.markFailed(id, admin.sub, dto.note);
  }

  @Post('refunds/:id/cancel')
  @CentralAdminOnly()
  cancelRefund(@Param('id', ParseUUIDPipe) id: string, @Body() dto: RequiredNoteDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.refunds.cancel(id, admin.sub, dto.note);
  }
}
