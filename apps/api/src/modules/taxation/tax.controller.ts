import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import { AuthAdminPayload, CurrentAdmin } from '../../common/decorators/current-user.decorator';
import { TaxAdminService } from './tax-admin.service';
import { EndTaxRuleInput, GstRegistrationInput, HsnInput, TaxRuleInput, VerifyTaxRuleInput, WarehouseRegistrationInput } from './tax.dto';

@ApiTags('GST and tax')
@Controller('api/v1')
export class TaxController {
  constructor(private readonly tax: TaxAdminService) {}

  @Get('tax/states')
  @ApiOperation({ summary: 'States and union territories with their GST state codes (for address forms)' })
  states() {
    return this.tax.states();
  }

  // ----- registrations
  @Get('admin/tax/registrations')
  @CentralAdminOnly()
  listRegistrations() {
    return this.tax.listRegistrations();
  }

  @Post('admin/tax/registrations')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Add a GST registration (format and check digit are checked; not verified with the GST portal)' })
  createRegistration(@Body() dto: GstRegistrationInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.createRegistration(dto, admin?.sub ?? null);
  }

  @Put('admin/tax/registrations/:id')
  @CentralAdminOnly()
  updateRegistration(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GstRegistrationInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.updateRegistration(id, dto, admin?.sub ?? null);
  }

  @Put('admin/warehouses/:id/gst-registration')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Link a warehouse to the GST registration of its state (null to unlink)' })
  setWarehouseRegistration(@Param('id', ParseUUIDPipe) id: string, @Body() dto: WarehouseRegistrationInput) {
    return this.tax.setWarehouseRegistration(id, dto.gstRegistrationId ?? null);
  }

  // ----- HSN master
  @Get('admin/tax/hsn')
  @CentralAdminOnly()
  listHsn() {
    return this.tax.listHsn();
  }

  @Post('admin/tax/hsn')
  @CentralAdminOnly()
  createHsn(@Body() dto: HsnInput) {
    return this.tax.createHsn(dto);
  }

  @Put('admin/tax/hsn/:code')
  @CentralAdminOnly()
  updateHsn(@Param('code') code: string, @Body() dto: HsnInput) {
    return this.tax.updateHsn(code, dto);
  }

  // ----- rules
  @Get('admin/tax/rules')
  @CentralAdminOnly()
  listRules(@Query('hsn') hsn?: string) {
    return this.tax.listRules(hsn);
  }

  @Post('admin/tax/rules')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Add a draft tax rule. Drafts are never used for orders.' })
  createRule(@Body() dto: TaxRuleInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.createRule(dto, admin?.sub ?? null);
  }

  @Put('admin/tax/rules/:id')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Edit a draft rule (verified rules cannot be edited)' })
  updateRule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: TaxRuleInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.updateRule(id, dto, admin?.sub ?? null);
  }

  @Post('admin/tax/rules/:id/verify')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Record the tax professional who checked a draft rule; it is then used for orders' })
  verifyRule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: VerifyTaxRuleInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.verifyRule(id, dto, admin?.sub ?? null);
  }

  @Post('admin/tax/rules/:id/end')
  @CentralAdminOnly()
  endRule(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EndTaxRuleInput, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.endRule(id, dto, admin?.sub ?? null);
  }

  @Post('admin/tax/rules/:id/retire')
  @CentralAdminOnly()
  retireRule(@Param('id', ParseUUIDPipe) id: string, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.tax.retireRule(id, admin?.sub ?? null);
  }

  @Get('admin/tax/rules/:id/audit')
  @CentralAdminOnly()
  ruleAudit(@Param('id', ParseUUIDPipe) id: string) {
    return this.tax.ruleAudit(id);
  }

  @Get('admin/tax/coverage')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Products, HSN codes and warehouses not yet ready for verified GST' })
  coverage() {
    return this.tax.coverage();
  }
}
