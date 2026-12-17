import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import {
  CreateProductDto,
  CreateQuestionDto,
  CreateReviewDto,
  ProductQueryDto,
  UpdateProductDto,
} from './dto/product.dto';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { UserRole } from '../../database/entities/enums';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Products')
@Controller('api/v1')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get('products')
  @ApiOperation({ summary: 'Search and filter active catalog products' })
  search(@Query() query: ProductQueryDto) {
    return this.productsService.search(query);
  }

  @Get('products/suggestions')
  @ApiOperation({ summary: 'Instant search autocomplete suggestions' })
  suggestions(@Query('q') q = '') {
    return this.productsService.suggestions(q);
  }

  @Get('products/:slug')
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
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: list all products across statuses' })
  findAllAdmin() {
    return this.productsService.findAllAdmin();
  }

  @Get('admin/products/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: get product by ID for editing' })
  findByIdAdmin(@Param('id') id: string) {
    return this.productsService.findByIdAdmin(id);
  }

  @Post('admin/products')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: create product with dynamic specs and bulk SKUs' })
  create(@Body() dto: CreateProductDto, @CurrentUser() user: AuthUserPayload) {
    return this.productsService.create(dto, user.sub);
  }

  @Patch('admin/products/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: update product and bulk variant inventory' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.productsService.update(id, dto, user.sub);
  }

  @Delete('admin/products/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: delete a product and its variants/images' })
  remove(@Param('id') id: string) {
    return this.productsService.remove(id);
  }
}
