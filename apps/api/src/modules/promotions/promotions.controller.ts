import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { PromotionInput } from './promotions.dto';
import { PromotionsService } from './promotions.service';

@ApiTags('Promotions')
@Controller('api/v1')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get('promotions/product/:idOrSlug')
  @ApiOperation({ summary: 'Live automatic offers for a product and the price each SKU gets (coupon codes are never listed)' })
  productOffers(@Param('idOrSlug') idOrSlug: string) {
    return this.promotions.productOffers(idOrSlug);
  }

  @Get('admin/promotions')
  @CentralAdminOnly()
  list() {
    return this.promotions.listAdmin();
  }

  @Get('admin/promotions/:id')
  @CentralAdminOnly()
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotions.getAdmin(id);
  }

  @Post('admin/promotions')
  @CentralAdminOnly()
  create(@Body() dto: PromotionInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.promotions.create(dto, admin?.sub ?? null);
  }

  @Put('admin/promotions/:id')
  @CentralAdminOnly()
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PromotionInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.promotions.update(id, dto, admin?.sub ?? null);
  }

  @Delete('admin/promotions/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Delete an unused promotion (used ones are paused instead)' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotions.remove(id);
  }
}
