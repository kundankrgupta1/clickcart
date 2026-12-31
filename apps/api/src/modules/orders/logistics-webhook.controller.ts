import {
  Body,
  Controller,
  Headers,
  HttpCode,
  Post,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'crypto';
import { LogisticsWebhookDto } from '../fulfillment/dto/fulfillment.dto';
import { OrdersService } from './orders.service';

const WEBHOOK_SECRET_HEADER = 'x-logistics-webhook-secret';

/**
 * Courier / aggregator tracking callbacks (PICKED_UP, IN_TRANSIT, OUT_FOR_DELIVERY,
 * DELIVERED, RTO). Authenticated with a shared secret header. When a real aggregator is
 * connected, map its payload (and its signature scheme) onto LogisticsWebhookDto here.
 */
@ApiTags('Logistics Webhooks')
@Controller('api/v1/webhooks')
export class LogisticsWebhookController {
  constructor(
    private readonly ordersService: OrdersService,
    private readonly config: ConfigService,
  ) {}

  @Post('logistics')
  @HttpCode(200)
  @ApiHeader({ name: WEBHOOK_SECRET_HEADER, required: true, description: 'Must equal LOGISTICS_WEBHOOK_SECRET' })
  @ApiOperation({ summary: 'Receive a courier tracking event and update the shipment / order' })
  receive(
    @Headers(WEBHOOK_SECRET_HEADER) secret: string | undefined,
    @Body() dto: LogisticsWebhookDto,
  ) {
    this.assertAuthorised(secret);
    return this.ordersService.handleLogisticsEvent(dto);
  }

  private assertAuthorised(provided: string | undefined) {
    const expected = this.config.get<string>('LOGISTICS_WEBHOOK_SECRET');
    if (!expected) {
      throw new ServiceUnavailableException('Logistics webhook is not configured (set LOGISTICS_WEBHOOK_SECRET)');
    }
    // Compare fixed-length digests so neither content nor length leaks through timing.
    const digest = (v: string) => createHash('sha256').update(v).digest();
    if (!provided || !timingSafeEqual(digest(provided), digest(expected))) {
      throw new UnauthorizedException('Invalid webhook secret');
    }
  }
}
