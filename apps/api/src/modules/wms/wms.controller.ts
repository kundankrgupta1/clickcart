import { Body, Controller, Get, Headers, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { InvoiceService } from '../invoicing/invoice.service';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminRole as R } from '../../database/entities/enums';
import { DispatchTransferDto, ReceiveTransferDto, TransferQueryDto } from '../stock-transfers/stock-transfers.dto';
import { StockTransfersService } from '../stock-transfers/stock-transfers.service';
import {
  AdjustStockDto,
  BucketMoveDto,
  InspectStockDto,
  CatalogSearchDto,
  CreateStaffDto,
  CycleCountDto,
  DispatchShipmentDto,
  InventoryLogQueryDto,
  PackShipmentDto,
  ReceiveStockDto,
  ResetStaffPasswordDto,
  ShipmentQueryDto,
  UpdateStaffDto,
  UpdateStockRowDto,
  WmsStockQueryDto,
} from './dto/wms.dto';
import { CurrentStaff, WmsAccessGuard, WmsContext, WmsRoles } from './wms-access.guard';
import { WmsFulfilmentService } from './wms-fulfilment.service';
import { WmsInventoryService } from './wms-inventory.service';
import { WmsStaffService } from './wms-staff.service';
import { ReturnsService } from '../returns/returns.service';
import { InspectReturnDto, ReturnQueryDto } from '../returns/returns.dto';

/**
 * Warehouse Management System API. Every route is scoped to the caller's own warehouse
 * (taken from their active `admins` row, never from the request).
 * MANAGER may call everything; other roles only what @WmsRoles lists.
 */
@ApiTags('WMS')
@Controller('api/v1/wms')
@UseGuards(AdminJwtAuthGuard, WmsAccessGuard)
@ApiBearerAuth()
export class WmsController {
  constructor(
    private readonly fulfilment: WmsFulfilmentService,
    private readonly inventory: WmsInventoryService,
    private readonly staff: WmsStaffService,
    private readonly transfers: StockTransfersService,
    private readonly invoices: InvoiceService,
    private readonly returns: ReturnsService,
  ) {}

  // FR-RET-001: returns coming back to this warehouse (approved or with a pickup booked).
  @Get('returns')
  @WmsRoles(R.INVENTORY)
  listReturns(@CurrentStaff() ctx: WmsContext, @Query() q: ReturnQueryDto) {
    return this.returns.list({ ...q, status: q.status ?? 'APPROVED,PICKUP_SCHEDULED', warehouseId: ctx.warehouseId });
  }

  @Get('returns/:id')
  @WmsRoles(R.INVENTORY)
  async getReturn(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string) {
    const r = await this.returns.detail(id);
    if (r.warehouseId !== ctx.warehouseId) throw new NotFoundException('Return not found in this warehouse');
    return r;
  }

  @Post('returns/:id/inspect')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Receive and check a return: every unit restocked, damaged or rejected' })
  inspectReturn(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: InspectReturnDto) {
    return this.returns.inspect(id, dto, { adminId: ctx.adminId, warehouseId: ctx.warehouseId });
  }

  @Get('me')
  @ApiOperation({ summary: 'Signed-in employee, role and warehouse' })
  me(@CurrentStaff() ctx: WmsContext) {
    return ctx;
  }

  @Get('dashboard')
  dashboard(@CurrentStaff() ctx: WmsContext) {
    return this.fulfilment.dashboard(ctx);
  }

  // ------------------------------------------------------------ outbound

  @Get('shipments')
  @ApiOperation({ summary: 'Parcels of paid orders routed to this warehouse' })
  listShipments(@CurrentStaff() ctx: WmsContext, @Query() query: ShipmentQueryDto) {
    return this.fulfilment.listShipments(ctx, query);
  }

  @Get('shipments/:id')
  getShipment(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.fulfilment.getShipment(ctx, id);
  }

  @Get('picklist')
  @WmsRoles(R.PICKER)
  @ApiOperation({ summary: 'Units to pick across all pending parcels, in shelf order' })
  picklist(@CurrentStaff() ctx: WmsContext) {
    return this.fulfilment.picklist(ctx);
  }

  @Post('shipments/:id/start-picking')
  @WmsRoles(R.PICKER)
  startPicking(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.fulfilment.startPicking(ctx, id);
  }

  @Post('shipments/:id/picked')
  @WmsRoles(R.PICKER)
  markPicked(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.fulfilment.markPicked(ctx, id);
  }

  @Post('shipments/:id/pack')
  @WmsRoles(R.PACKER)
  pack(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: PackShipmentDto) {
    return this.fulfilment.pack(ctx, id, dto);
  }

  @Post('shipments/:id/dispatch')
  @WmsRoles(R.DISPATCHER)
  @ApiOperation({ summary: 'Hand over to courier: records courier + AWB and commits stock' })
  dispatch(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: DispatchShipmentDto) {
    return this.fulfilment.dispatch(ctx, id, dto);
  }

  @Get('shipments/:id/invoice.pdf')
  @WmsRoles(R.DISPATCHER, R.PACKER)
  @ApiOperation({ summary: 'Tax invoice of a dispatched parcel, to print and put in the box' })
  async invoicePdf(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const inv = await this.invoices.findForWarehouse(ctx.warehouseId, id);
    const pdf = await this.invoices.pdf(inv);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="Invoice_${inv.invoiceNumber.replace(/[^A-Za-z0-9-]+/g, '_')}.pdf"`);
    res.setHeader('Cache-Control', 'private, no-store');
    res.end(pdf);
  }

  // ------------------------------------------------------------ inventory

  @Get('inventory')
  listStock(@CurrentStaff() ctx: WmsContext, @Query() query: WmsStockQueryDto) {
    return this.inventory.list(ctx, query);
  }

  @Get('inventory/catalog')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Find catalogue SKUs this warehouse may stock (for receiving)' })
  catalog(@CurrentStaff() ctx: WmsContext, @Query() query: CatalogSearchDto) {
    return this.inventory.catalogSearch(ctx, query);
  }

  @Get('inventory/logs')
  @WmsRoles(R.INVENTORY)
  logs(@CurrentStaff() ctx: WmsContext, @Query() query: InventoryLogQueryDto) {
    return this.inventory.logs(ctx, query);
  }

  @Post('inventory/receive')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Goods receipt (GRN): add units and shelve them' })
  receive(@CurrentStaff() ctx: WmsContext, @Body() dto: ReceiveStockDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.receive(ctx, dto, key);
  }

  @Post('inventory/adjust')
  @WmsRoles(R.INVENTORY)
  adjust(@CurrentStaff() ctx: WmsContext, @Body() dto: AdjustStockDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.adjust(ctx, dto, key);
  }

  @Post('inventory/count')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Cycle count: set on-hand to the counted quantity' })
  count(@CurrentStaff() ctx: WmsContext, @Body() dto: CycleCountDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.count(ctx, dto, key);
  }

  @Post('inventory/damage')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Move sellable units to damaged stock' })
  damage(@CurrentStaff() ctx: WmsContext, @Body() dto: BucketMoveDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.markDamaged(ctx, dto, key);
  }

  @Post('inventory/quarantine')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Hold sellable units for inspection' })
  quarantine(@CurrentStaff() ctx: WmsContext, @Body() dto: BucketMoveDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.quarantine(ctx, dto, key);
  }

  @Post('inventory/inspect')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Inspect quarantined units (returns): restock or mark damaged' })
  inspect(@CurrentStaff() ctx: WmsContext, @Body() dto: InspectStockDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.inspect(ctx, dto, key);
  }

  @Post('inventory/write-off')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Remove damaged units from the warehouse' })
  writeOff(@CurrentStaff() ctx: WmsContext, @Body() dto: BucketMoveDto, @Headers('idempotency-key') key?: string) {
    return this.inventory.writeOff(ctx, dto, key);
  }

  // ------------------------------------------------------------ stock transfers (this warehouse's side)

  @Get('transfers')
  @WmsRoles(R.INVENTORY, R.DISPATCHER)
  listTransfers(@CurrentStaff() ctx: WmsContext, @Query() q: TransferQueryDto) {
    return this.transfers.list(q, ctx.warehouseId);
  }

  @Get('transfers/:id')
  @WmsRoles(R.INVENTORY, R.DISPATCHER)
  getTransfer(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.transfers.get(id, ctx.warehouseId);
  }

  @Post('transfers/:id/dispatch')
  @WmsRoles(R.DISPATCHER)
  @ApiOperation({ summary: 'Source warehouse: record dispatch with the document issued' })
  async dispatchTransfer(
    @CurrentStaff() ctx: WmsContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DispatchTransferDto,
    @Headers('idempotency-key') key?: string,
  ) {
    await this.transfers.get(id, ctx.warehouseId);
    return this.transfers.dispatch(id, dto, { adminId: ctx.adminId, name: ctx.name, warehouseId: ctx.warehouseId }, key);
  }

  @Post('transfers/:id/receive')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Destination warehouse: record units received (partial allowed)' })
  async receiveTransfer(
    @CurrentStaff() ctx: WmsContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceiveTransferDto,
    @Headers('idempotency-key') key?: string,
  ) {
    await this.transfers.get(id, ctx.warehouseId);
    return this.transfers.receive(id, dto, { adminId: ctx.adminId, name: ctx.name, warehouseId: ctx.warehouseId }, key);
  }

  @Patch('inventory/:variantId')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Shelf location / reorder level' })
  updateRow(
    @CurrentStaff() ctx: WmsContext,
    @Param('variantId', ParseUUIDPipe) variantId: string,
    @Body() dto: UpdateStockRowDto,
  ) {
    return this.inventory.updateRow(ctx, variantId, dto);
  }

  // ------------------------------------------------------------ staff (manager)

  @Get('staff')
  @WmsRoles(R.MANAGER)
  listStaff(@CurrentStaff() ctx: WmsContext) {
    return this.staff.list(ctx.warehouseId);
  }

  @Post('staff')
  @WmsRoles(R.MANAGER)
  @ApiOperation({ summary: 'Create an employee account (inventory / picker / packer / dispatcher)' })
  createStaff(@CurrentStaff() ctx: WmsContext, @Body() dto: CreateStaffDto) {
    return this.staff.create(ctx.warehouseId, dto, { kind: 'MANAGER', ctx });
  }

  @Patch('staff/:id')
  @WmsRoles(R.MANAGER)
  updateStaff(@CurrentStaff() ctx: WmsContext, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStaffDto) {
    return this.staff.update(ctx.warehouseId, id, dto, { kind: 'MANAGER', ctx });
  }

  @Post('staff/:id/reset-password')
  @WmsRoles(R.MANAGER)
  resetPassword(
    @CurrentStaff() ctx: WmsContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetStaffPasswordDto,
  ) {
    return this.staff.resetPassword(ctx.warehouseId, id, dto, { kind: 'MANAGER', ctx });
  }
}
