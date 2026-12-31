import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { InventoryReconciliationService } from './inventory-reconciliation.service';
import {
  CloseTransferDto,
  CreateTransferDto,
  DispatchTransferDto,
  ReceiveTransferDto,
  TransferNoteDto,
  TransferQueryDto,
} from './stock-transfers.dto';
import { StockTransfersService, TransferActor } from './stock-transfers.service';

const actor = (a: AuthAdminPayload): TransferActor => ({ adminId: a?.sub ?? null, name: a?.name || a?.email || 'Admin' });
const KEY = { name: 'Idempotency-Key', required: false, description: 'Send the same key when retrying; the step is applied once' };

@ApiTags('Admin Stock Transfers')
@Controller('api/v1/admin')
@CentralAdminOnly()
export class StockTransfersController {
  constructor(
    private readonly transfers: StockTransfersService,
    private readonly reconciliation: InventoryReconciliationService,
  ) {}

  @Get('stock-transfers')
  list(@Query() q: TransferQueryDto) {
    return this.transfers.list(q);
  }

  @Get('stock-transfers/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.transfers.get(id);
  }

  @Post('stock-transfers')
  @ApiHeader(KEY)
  @ApiOperation({ summary: 'Request a transfer between two warehouses' })
  create(@Body() dto: CreateTransferDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.create(dto, actor(a), key);
  }

  @Post('stock-transfers/:id/approve')
  @ApiHeader(KEY)
  @ApiOperation({ summary: 'Approve: reserves the units at the source' })
  approve(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferNoteDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.approve(id, dto, actor(a), key);
  }

  @Post('stock-transfers/:id/reject')
  @ApiHeader(KEY)
  reject(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferNoteDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.reject(id, dto, actor(a), key);
  }

  @Post('stock-transfers/:id/cancel')
  @ApiHeader(KEY)
  cancel(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TransferNoteDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.cancel(id, dto, actor(a), key);
  }

  @Post('stock-transfers/:id/dispatch')
  @ApiHeader(KEY)
  @ApiOperation({ summary: 'Record dispatch with the document issued; units become in transit' })
  dispatch(@Param('id', ParseUUIDPipe) id: string, @Body() dto: DispatchTransferDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.dispatch(id, dto, actor(a), key);
  }

  @Post('stock-transfers/:id/receive')
  @ApiHeader(KEY)
  @ApiOperation({ summary: 'Record units received at the destination (partial receipts allowed)' })
  receive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReceiveTransferDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.receive(id, dto, actor(a), key);
  }

  @Post('stock-transfers/:id/close')
  @ApiHeader(KEY)
  @ApiOperation({ summary: 'Close: units still in transit are recorded as short' })
  close(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CloseTransferDto, @CurrentAdmin() a: AuthAdminPayload, @Headers('idempotency-key') key?: string) {
    return this.transfers.close(id, dto, actor(a), key);
  }

  @Get('inventory/reconciliation')
  @ApiOperation({ summary: 'Compare stock quantities with movement history (read-only)' })
  reconcile(@Query('warehouseId') warehouseId?: string) {
    return this.reconciliation.report(warehouseId || undefined);
  }
}
