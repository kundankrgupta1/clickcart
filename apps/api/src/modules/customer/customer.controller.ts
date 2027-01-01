import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { SellableStockInterceptor } from '../fulfillment/sellable-stock';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CustomerService } from './customer.service';
import {
  ChangePasswordDto,
  CloseAccountDto,
  CreatePaymentMethodDto,
  IssueGiftCardDto,
  RecordProductViewDto,
  RedeemGiftCardDto,
  UpdateCustomerProfileDto,
  UpsertAddressDto,
} from './dto/customer.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AuthUserPayload, CurrentUser } from '../../common/decorators/current-user.decorator';

@ApiTags('Customer Profile')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('api/v1/customer')
export class CustomerController {
  constructor(private readonly customerService: CustomerService) {}

  @Get('profile')
  @ApiOperation({ summary: 'Get authenticated customer profile & overview stats' })
  getProfile(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.getSummary(user.sub);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Update customer personal information' })
  updateProfile(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: UpdateCustomerProfileDto,
  ) {
    return this.customerService.updateProfile(user.sub, dto);
  }

  @Post('change-password')
  @ApiOperation({ summary: 'Change customer account password' })
  changePassword(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.customerService.changePassword(user.sub, dto);
  }

  @Post('close-account')
  @ApiOperation({ summary: 'Permanently close customer account and wipe saved data' })
  closeAccount(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CloseAccountDto,
  ) {
    return this.customerService.closeAccount(user.sub, dto);
  }

  @Get('addresses')
  @ApiOperation({ summary: 'List all saved customer addresses' })
  listAddresses(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.listAddresses(user.sub);
  }

  @Post('addresses')
  @ApiOperation({ summary: 'Add a new customer delivery address' })
  addAddress(@CurrentUser() user: AuthUserPayload, @Body() dto: UpsertAddressDto) {
    return this.customerService.addAddress(user.sub, dto);
  }

  @Patch('addresses/:id')
  @ApiOperation({ summary: 'Edit a saved customer address' })
  updateAddress(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
    @Body() dto: UpsertAddressDto,
  ) {
    return this.customerService.updateAddress(user.sub, id, dto);
  }

  @Patch('addresses/:id/default')
  @ApiOperation({ summary: 'Set default delivery address' })
  setDefaultAddress(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.customerService.setDefaultAddress(user.sub, id);
  }

  @Delete('addresses/:id')
  @ApiOperation({ summary: 'Remove a saved delivery address' })
  deleteAddress(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.customerService.deleteAddress(user.sub, id);
  }

  @Get('payment-methods')
  @ApiOperation({ summary: 'List saved customer payment options (Cards, UPI, NetBanking)' })
  listPaymentMethods(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.listPaymentMethods(user.sub);
  }

  @Post('payment-methods')
  @ApiOperation({ summary: 'Save a payment option (tokenized last-4 Card, UPI ID, or Bank)' })
  addPaymentMethod(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: CreatePaymentMethodDto,
  ) {
    return this.customerService.addPaymentMethod(user.sub, dto);
  }

  @Patch('payment-methods/:id/default')
  @ApiOperation({ summary: 'Set default payment option' })
  setDefaultPaymentMethod(
    @CurrentUser() user: AuthUserPayload,
    @Param('id') id: string,
  ) {
    return this.customerService.setDefaultPaymentMethod(user.sub, id);
  }

  @Delete('payment-methods/:id')
  @ApiOperation({ summary: 'Delete a saved payment option' })
  deletePaymentMethod(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) {
    return this.customerService.deletePaymentMethod(user.sub, id);
  }

  @Get('gift-cards')
  @ApiOperation({ summary: 'List customer gift card wallet balance and cards' })
  listGiftCards(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.listGiftCards(user.sub);
  }

  @Post('gift-cards/redeem')
  @ApiOperation({ summary: 'Redeem an existing Clickcart gift card code into wallet' })
  redeemGiftCard(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: RedeemGiftCardDto,
  ) {
    return this.customerService.redeemGiftCard(user.sub, dto);
  }

  @Post('gift-cards/issue')
  @ApiOperation({ summary: 'Purchase/issue a Clickcart e-gift card (INR)' })
  issueGiftCard(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: IssueGiftCardDto,
  ) {
    return this.customerService.issueGiftCard(user.sub, dto);
  }

  @Get('buy-again')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'Buy Again suggestions derived strictly from customer last 3 orders' })
  getBuyAgain(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.getBuyAgainSuggestions(user.sub);
  }

  @Get('activity')
  @UseInterceptors(SellableStockInterceptor)
  @ApiOperation({ summary: 'Get most-visited products in customer recent activity' })
  getActivity(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.getRecentActivities(user.sub);
  }

  @Post('activity/view')
  @ApiOperation({ summary: 'Record a product visit for recent activity tracking' })
  recordView(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: RecordProductViewDto,
  ) {
    return this.customerService.recordProductView(user.sub, dto.productId);
  }

  @Delete('activity')
  @ApiOperation({ summary: 'Clear customer recent browsing activity' })
  clearActivity(@CurrentUser() user: AuthUserPayload) {
    return this.customerService.clearRecentActivities(user.sub);
  }
}
