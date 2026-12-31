import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeliveryService } from './delivery.service';
import { CartDeliveryEstimateDto, DeliveryCheckDto } from './dto/fulfillment.dto';

@ApiTags('Delivery & Serviceability')
@Controller('api/v1')
export class DeliveryController {
  constructor(private readonly deliveryService: DeliveryService) {}

  @Post('delivery/check')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Check if a product can be delivered to a PIN code: ETA, COD and shipping charge',
  })
  check(@Body() dto: DeliveryCheckDto) {
    return this.deliveryService.checkProduct(dto);
  }

  @Post('cart/estimate-delivery')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Split a cart into per-warehouse shipments with delivery dates and total shipping fee',
  })
  estimateCart(@Body() dto: CartDeliveryEstimateDto) {
    return this.deliveryService.estimateCart(dto);
  }
}
