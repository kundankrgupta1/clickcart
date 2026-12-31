import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { WarehousesService } from '../fulfillment/warehouses.service';
import { WarehouseStockQueryDto } from '../fulfillment/dto/fulfillment.dto';

/**
 * Admin inventory is READ-ONLY. Every stock change (receiving, adjustments, cycle counts)
 * happens in the warehouse's WMS so it is attributed to a warehouse and an employee.
 */
@ApiTags('Admin Inventory')
@Controller('api/v1/admin/inventory')
@CentralAdminOnly()
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly warehousesService: WarehousesService,
  ) {}

  @Get('stock')
  @ApiOperation({ summary: 'Per-warehouse stock rows (filter by warehouse, product, variant or search)' })
  listWarehouseStock(@Query() query: WarehouseStockQueryDto) {
    return this.warehousesService.listStock(query);
  }

  @Get('low-stock')
  @ApiOperation({ summary: 'Get automated low-stock and out-of-stock SKU alerts' })
  getLowStockAlerts() {
    return this.inventoryService.getLowStockAlerts();
  }

  @Get('logs')
  @ApiOperation({ summary: 'View recent inventory audit logs' })
  getLogs(@Query('limit') limit?: string) {
    return this.inventoryService.getRecentLogs(limit ? Number(limit) : 50);
  }
}
