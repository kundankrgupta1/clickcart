import { Body, Controller, Delete, Get, Param, Patch, Post, Query, UseGuards, UseInterceptors } from '@nestjs/common';
import { SellableStockInterceptor } from '../fulfillment/sellable-stock';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import {
  CreateProductDto,
  CreateQuestionDto,
  CreateReviewDto,
  ProductQueryDto,
  UpdateProductDto,
  VariantCombinationsDto,
} from './dto/product.dto';
import { OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Products')
@Controller('api/v1')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('products')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'Search and filter active catalog products' })
  search(@Query() query: ProductQueryDto) {
    return this.productsService.search(query);
  }

  @Get('products/suggestions')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'Instant search autocomplete suggestions' })
  suggestions(@Query('q') q = '') {
    return this.productsService.suggestions(q);
  }

  @Get('products/filters')
  @ApiOperation({ summary: 'Attribute filters for a category or subcategory listing (only values that products have)' })
  filters(@Query('category') category?: string, @Query('subcategory') subcategory?: string) {
    return this.productsService.listingFilters(category, subcategory);
  }

  @Get('products/:slug')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'Get full product details (specs, variants, A+, reviews, Q&A)' })
  findBySlug(@Param('slug') slug: string) {
    return this.productsService.findBySlug(slug);
  }

  @Post('products/:slug/reviews')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Submit a product review' })
  addReview(
    @Param('slug') slug: string,
    @Body() dto: CreateReviewDto,
    @CurrentUser() user?: AuthUserPayload,
  ) {
    return this.productsService.addReview(slug, dto, user?.sub);
  }

  @Post('products/:slug/questions')
  @ApiOperation({ summary: 'Ask a customer question on a product' })
  addQuestion(@Param('slug') slug: string, @Body() dto: CreateQuestionDto) {
    return this.productsService.addQuestion(slug, dto);
  }

  @Get('admin/products')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: list all products across statuses' })
  findAllAdmin() {
    return this.productsService.findAllAdmin();
  }

  @Get('admin/products/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: get product by ID for editing' })
  findByIdAdmin(@Param('id') id: string) {
    return this.productsService.findByIdAdmin(id);
  }

  @Post('admin/products/variant-combinations')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: preview SKU combinations for chosen option values (saves nothing)' })
  previewCombinations(@Body() dto: VariantCombinationsDto) {
    return this.productsService.previewCombinations(dto);
  }

  @Post('admin/products')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: create product with dynamic specs and bulk SKUs' })
  create(@Body() dto: CreateProductDto) {
    return this.productsService.create(dto);
  }

  @Patch('admin/products/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: update product and SKUs (stock is managed in the WMS)' })
  update(@Param('id') id: string, @Body() dto: UpdateProductDto) {
    return this.productsService.update(id, dto);
  }

  @Delete('admin/products/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: delete a product and its variants/images' })
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}
