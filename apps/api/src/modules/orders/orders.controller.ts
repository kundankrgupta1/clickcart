import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrdersService } from './orders.service';
import { CreateOrderDto, QuoteDto, UpdateOrderStatusDto, VerifyPaymentDto } from './dto/order.dto';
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
  @ApiOperation({ summary: 'Create order for authenticated customer and initialize Razorpay payment' })
  checkout(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: AuthUserPayload,
  ) {
    return this.ordersService.createOrder(dto, user.sub);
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
}
