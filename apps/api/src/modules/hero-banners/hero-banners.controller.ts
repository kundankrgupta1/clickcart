import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HeroBannersService } from './hero-banners.service';
import { CreateHeroBannerDto, UpdateHeroBannerDto } from './dto/hero-banner.dto';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';

@ApiTags('Hero Banners')
@Controller('api/v1')
export class HeroBannersController {
  constructor(private readonly service: HeroBannersService) {}

  @Get('hero-banners')
  @ApiOperation({ summary: 'Get active storefront hero slider banners with resolved product links' })
  findPublicActive() {
    return this.service.findPublicActive();
  }

  @Get('admin/hero-banners')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: list all hero slider banners' })
  findAllAdmin() {
    return this.service.findAllAdmin();
  }

  @Post('admin/hero-banners')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: create a hero slider banner linked to category, brand, or specific products' })
  create(@Body() dto: CreateHeroBannerDto) {
    return this.service.create(dto);
  }

  @Patch('admin/hero-banners/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: update a hero slider banner' })
  update(@Param('id') id: string, @Body() dto: UpdateHeroBannerDto) {
    return this.service.update(id, dto);
  }

  @Delete('admin/hero-banners/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: delete a hero slider banner' })
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
