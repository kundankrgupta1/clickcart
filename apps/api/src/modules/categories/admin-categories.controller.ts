import { Body, Controller, Get, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { CategoriesService } from './categories.service';
import { UpdateAttributesDto } from './dto/attributes.dto';

/** FR-CAT-001: central admins manage the attribute definitions of each category and subcategory. */
@ApiTags('Admin: Categories')
@Controller('api/v1/admin/categories')
export class AdminCategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  @Get()
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: all categories (active or not) with subcategories and attributes' })
  list() {
    return this.categories.findAllAdmin();
  }

  @Put(':id/attributes')
  @CentralAdminOnly()
  @ApiOperation({ summary: "Admin: replace a category's attribute definitions" })
  updateCategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAttributesDto) {
    return this.categories.updateAttributes('category', id, dto.attributes);
  }

  @Put('subcategories/:id/attributes')
  @CentralAdminOnly()
  @ApiOperation({ summary: "Admin: replace a subcategory's attribute definitions" })
  updateSubcategory(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAttributesDto) {
    return this.categories.updateAttributes('subcategory', id, dto.attributes);
  }
}
