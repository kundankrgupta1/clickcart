import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { CodRemittanceDto, CreateOrderDto, QuoteDto, UpdateOrderStatusDto, VerifyPaymentDto } from './dto/order.dto';
import { ManualCourierDto, ManualShipmentStatusDto } from './dto/shipment-admin.dto';
import { JwtAuthGuard, OptionalJwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CentralAdminOnly } from '../../common/decorators/roles.decorator';
import {
  AuthAdminPayload,
  AuthUserPayload,
  CurrentAdmin,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';

@ApiTags('Orders & Tracking')
@Controller('api/v1')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('orders/quote')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Price a cart on the server: offers, coupon, shipping and the GST included' })
  quote(@Body() dto: QuoteDto, @CurrentUser() user: AuthUserPayload | null) {
    return this.ordersService.quote(dto, { userId: user?.sub ?? null, email: dto.customerEmail ?? user?.email ?? null });
  }

  @Post('orders/checkout')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Same key and body again returns the first order instead of a new one' })
  @ApiOperation({ summary: 'Create order for authenticated customer and initialize Razorpay payment' })
  checkout(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: AuthUserPayload,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.ordersService.createOrder(dto, user.sub, idempotencyKey);
  }

  @Post('orders/:orderNumber/verify-payment')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Verify the gateway's payment signature for the customer's own order and mark it paid" })
  verifyPayment(
    @Param('orderNumber') orderNumber: string,
    @Body() dto: VerifyPaymentDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.ordersService.verifyPayment(orderNumber, dto, user.sub);
  }

  @Get('orders/track/:orderNumber')
  @ApiOperation({ summary: 'Public order-tracking timeline by order number (no personal details)' })
  trackOrder(@Param('orderNumber') orderNumber: string) {
    return this.ordersService.trackOrder(orderNumber);
  }

  @Get('orders/my')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List authenticated customer orders' })
  myOrders(@CurrentUser() user: AuthUserPayload) {
    return this.ordersService.findMyOrders(user.sub);
  }

  @Get('orders/my/:orderNumber')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Full details of one of the authenticated customer's orders" })
  myOrder(@Param('orderNumber') orderNumber: string, @CurrentUser() user: AuthUserPayload) {
    return this.ordersService.findOrderForCustomer(orderNumber, user.sub);
  }

  @Get('admin/orders')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: list all incoming orders' })
  findAllAdmin() {
    return this.ordersService.findAllAdmin();
  }

  @Patch('admin/orders/:id/status')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: update order shipping status, courier, tracking #, and send email' })
  updateStatus(
    @Param('id') id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentAdmin() admin: AuthAdminPayload,
  ) {
    return this.ordersService.updateStatus(id, dto, admin.sub);
  }

  @Post('admin/orders/:id/cod-remittance')
  @CentralAdminOnly()
  @ApiOperation({ summary: 'Admin: record the cash the courier collected and paid over for a delivered COD order' })
  codRemittance(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CodRemittanceDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.ordersService.recordCodRemittance(id, dto, admin.sub);
  }

  @Put('admin/shipments/:id/courier')
  @CentralAdminOnly()
  @ApiOperation({ summary: "Admin (manual logistics): enter the courier and the AWB from the courier's receipt" })
  setCourier(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ManualCourierDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.ordersService.adminSetCourier(id, dto, { adminId: admin.sub, name: admin.name ?? null });
  }

  @Post('admin/shipments/:id/status')
  @CentralAdminOnly()
  @ApiOperation({ summary: "Admin (manual logistics): record a status from the courier's tracking (forward only)" })
  shipmentStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ManualShipmentStatusDto, @CurrentAdmin() admin: AuthAdminPayload) {
    return this.ordersService.adminShipmentStatus(id, dto, { adminId: admin.sub, name: admin.name ?? null });
  }
}
