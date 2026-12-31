import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { ProductImportDto } from './product-import.dto';
import { ProductImportService } from './product-import.service';

@ApiTags('Admin / Product import')
@Controller('api/v1/admin/products/import')
@CentralAdminOnly()
export class ProductImportController {
  constructor(private readonly imports: ProductImportService) {}

  @Get('template')
  @ApiOperation({ summary: 'Import template columns and an example row' })
  template() {
    return this.imports.template();
  }

  @Post('validate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check import rows and preview the products; saves nothing' })
  validate(@Body() dto: ProductImportDto) {
    return this.imports.validate(dto);
  }

  @Post('commit')
  @ApiOperation({ summary: 'Create the valid rows (drafts when incomplete); rows with errors are skipped' })
  commit(@Body() dto: ProductImportDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.imports.commit(dto, admin?.sub ?? null);
  }
}
