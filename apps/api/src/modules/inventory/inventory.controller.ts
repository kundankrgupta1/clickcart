import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InventoryService } from './inventory.service';
import { RestockVariantDto } from './dto/inventory.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../database/entities/enums';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Admin Inventory')
@Controller('api/v1/admin/inventory')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth()
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('low-stock')
  @ApiOperation({ summary: 'Get automated low-stock and out-of-stock SKU alerts' })
  getLowStockAlerts() {
    return this.inventoryService.getLowStockAlerts();
  }

  @Post('restock')
  @ApiOperation({ summary: 'Restock a variant SKU and record an immutable inventory log' })
  restock(
    @Body() dto: RestockVariantDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.inventoryService.restockVariant(dto, user.sub);
  }

  @Get('logs')
  @ApiOperation({ summary: 'View recent inventory audit logs' })
  getLogs(@Query('limit') limit?: string) {
    return this.inventoryService.getRecentLogs(limit ? Number(limit) : 50);
  }
}
