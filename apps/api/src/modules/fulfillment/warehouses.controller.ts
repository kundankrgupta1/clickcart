import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { CreateWarehouseDto, UpdateWarehouseDto, WarehouseHolidayDto } from './dto/fulfillment.dto';
import { WarehousesService } from './warehouses.service';

@ApiTags('Admin Warehouses')
@Controller('api/v1/admin/warehouses')
@CentralAdminOnly()
export class WarehousesController {
  constructor(private readonly warehousesService: WarehousesService) {}

  @Get()
  @ApiOperation({ summary: 'List warehouses with SKU / stock / reserved totals' })
  findAll() {
    return this.warehousesService.findAll();
  }

  @Get(':id/holidays')
  @ApiOperation({ summary: 'Holidays and closures of one warehouse' })
  holidays(@Param('id', ParseUUIDPipe) id: string) {
    return this.warehousesService.listHolidays(id);
  }

  @Post(':id/holidays')
  addHoliday(@Param('id', ParseUUIDPipe) id: string, @Body() dto: WarehouseHolidayDto) {
    return this.warehousesService.addHoliday(id, dto);
  }

  @Delete(':id/holidays/:holidayId')
  removeHoliday(@Param('id', ParseUUIDPipe) id: string, @Param('holidayId', ParseUUIDPipe) holidayId: string) {
    return this.warehousesService.removeHoliday(id, holidayId);
  }

  @Get(':id/calendar')
  @ApiOperation({ summary: 'When an order placed now starts processing and is ready for dispatch' })
  calendar(@Param('id', ParseUUIDPipe) id: string, @Query('at') at?: string) {
    return this.warehousesService.calendarPreview(id, at);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one warehouse' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.warehousesService.findOne(id);
  }

  @Post()
  @ApiOperation({ summary: 'Create a warehouse' })
  create(@Body() dto: CreateWarehouseDto) {
    return this.warehousesService.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update a warehouse (use isActive=false to stop routing to it)' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWarehouseDto) {
    return this.warehousesService.update(id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete an empty warehouse with no shipment history' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.warehousesService.remove(id);
  }
}
