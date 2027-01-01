import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, UseInterceptors } from '@nestjs/common';
import { SellableStockInterceptor } from '../fulfillment/sellable-stock';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { CollectionsService } from './collections.service';
import { StorefrontService } from './storefront.service';
import { CollectionInput, CollectionPreviewInput, PageInput, SectionInput, SectionOrderInput } from './merchandising.dto';

@ApiTags('Storefront and merchandising')
@Controller('api/v1')
export class MerchandisingController {
  constructor(
    private readonly collections: CollectionsService,
    private readonly storefront: StorefrontService,
  ) {}

  // ----- public -----

  @Get('storefront/pages/:slug')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'A landing page (home, a vertical key or a campaign) with only the sections that have content' })
  page(@Param('slug') slug: string, @Query('preview') preview?: string) {
    return this.storefront.publicPage(slug, preview);
  }

  @Get('collections/:slug')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'A live collection and its products' })
  collection(@Param('slug') slug: string, @Query('preview') preview?: string) {
    return this.collections.publicPage(slug, preview);
  }

  // ----- admin: collections -----

  @Get('admin/collections')
  @CentralAdminOnly()
  listCollections() {
    return this.collections.listAdmin();
  }

  @Post('admin/collections/preview')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: the products unsaved collection settings would show now' })
  previewCollection(@Body() dto: CollectionPreviewInput) {
    return this.collections.previewProducts(dto);
  }

  @Get('admin/collections/:id')
  @CentralAdminOnly()
  getCollection(@Param('id', ParseUUIDPipe) id: string) {
    return this.collections.getAdmin(id);
  }

  @Post('admin/collections')
  @CentralAdminOnly()
  createCollection(@Body() dto: CollectionInput) {
    return this.collections.create(dto);
  }

  @Put('admin/collections/:id')
  @CentralAdminOnly()
  updateCollection(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CollectionInput) {
    return this.collections.update(id, dto);
  }

  @Delete('admin/collections/:id')
  @CentralAdminOnly()
  deleteCollection(@Param('id', ParseUUIDPipe) id: string) {
    return this.collections.remove(id);
  }

  @Post('admin/collections/:id/preview-link')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: a 30-minute storefront link that shows the collection even as a draft' })
  collectionPreviewLink(@Param('id', ParseUUIDPipe) id: string) {
    return this.collections.previewLink(id);
  }

  // ----- admin: pages and sections -----

  @Get('admin/storefront/options')
  @CentralAdminOnly()
  options() {
    return this.storefront.options();
  }

  @Get('admin/storefront/pages')
  @CentralAdminOnly()
  listPages() {
    return this.storefront.listPagesAdmin();
  }

  @Post('admin/storefront/pages')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: create a campaign page' })
  createCampaign(@Body() dto: PageInput) {
    return this.storefront.createCampaign(dto);
  }

  @Get('admin/storefront/pages/:id')
  @CentralAdminOnly()
  getPage(@Param('id', ParseUUIDPipe) id: string) {
    return this.storefront.getPageAdmin(id);
  }

  @Put('admin/storefront/pages/:id')
  @CentralAdminOnly()
  updatePage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: PageInput) {
    return this.storefront.updatePage(id, dto);
  }

  @Delete('admin/storefront/pages/:id')
  @CentralAdminOnly()
  deletePage(@Param('id', ParseUUIDPipe) id: string) {
    return this.storefront.deleteCampaign(id);
  }

  @Post('admin/storefront/pages/:id/preview-link')
  @CentralAdminOnly()
  pagePreviewLink(@Param('id', ParseUUIDPipe) id: string) {
    return this.storefront.previewLink(id);
  }

  @Post('admin/storefront/pages/:id/sections')
  @CentralAdminOnly()
  addSection(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SectionInput) {
    return this.storefront.addSection(id, dto);
  }

  @Put('admin/storefront/pages/:id/sections/order')
  @CentralAdminOnly()
  reorder(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SectionOrderInput) {
    return this.storefront.reorder(id, dto.sectionIds);
  }

  @Put('admin/storefront/sections/:id')
  @CentralAdminOnly()
  updateSection(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SectionInput) {
    return this.storefront.updateSection(id, dto);
  }

  @Delete('admin/storefront/sections/:id')
  @CentralAdminOnly()
  deleteSection(@Param('id', ParseUUIDPipe) id: string) {
    return this.storefront.deleteSection(id);
  }
}
