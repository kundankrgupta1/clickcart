import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AdminJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminRole as R } from '../../database/entities/enums';
import {
  AdjustStockDto,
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
  ) {}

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
  receive(@CurrentStaff() ctx: WmsContext, @Body() dto: ReceiveStockDto) {
    return this.inventory.receive(ctx, dto);
  }

  @Post('inventory/adjust')
  @WmsRoles(R.INVENTORY)
  adjust(@CurrentStaff() ctx: WmsContext, @Body() dto: AdjustStockDto) {
    return this.inventory.adjust(ctx, dto);
  }

  @Post('inventory/count')
  @WmsRoles(R.INVENTORY)
  @ApiOperation({ summary: 'Cycle count: set on-hand to the counted quantity' })
  count(@CurrentStaff() ctx: WmsContext, @Body() dto: CycleCountDto) {
    return this.inventory.count(ctx, dto);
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
