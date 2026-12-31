import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { CreateStaffDto, ResetStaffPasswordDto, UpdateStaffDto } from './dto/wms.dto';
import { WmsStaffService } from './wms-staff.service';

/** Admin: appoint warehouse managers (and fix any employee account) for any warehouse. */
@ApiTags('Admin Warehouses')
@Controller('api/v1/admin/warehouses/:warehouseId/staff')
@CentralAdminOnly()
export class WmsAdminController {
  constructor(private readonly staff: WmsStaffService) {}

  @Get()
  list(@Param('warehouseId', ParseUUIDPipe) warehouseId: string) {
    return this.staff.list(warehouseId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a WMS account for this warehouse (usually the MANAGER)' })
  create(
    @Param('warehouseId', ParseUUIDPipe) warehouseId: string,
    @Body() dto: CreateStaffDto,
    @CurrentAdmin() admin: AuthAdminPayload,
  ) {
    return this.staff.create(warehouseId, dto, { kind: 'ADMIN', adminId: admin.sub });
  }

  @Patch(':id')
  update(
    @Param('warehouseId', ParseUUIDPipe) warehouseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentAdmin() admin: AuthAdminPayload,
  ) {
    return this.staff.update(warehouseId, id, dto, { kind: 'ADMIN', adminId: admin.sub });
  }

  @Post(':id/reset-password')
  resetPassword(
    @Param('warehouseId', ParseUUIDPipe) warehouseId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetStaffPasswordDto,
    @CurrentAdmin() admin: AuthAdminPayload,
  ) {
    return this.staff.resetPassword(warehouseId, id, dto, { kind: 'ADMIN', adminId: admin.sub });
  }
}
