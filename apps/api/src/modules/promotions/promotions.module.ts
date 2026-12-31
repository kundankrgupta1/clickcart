import { Global, Module } from '@nestjs/common';
import { PricingService } from './pricing.service';
import { PromotionsController } from './promotions.controller';
import { PromotionsService } from './promotions.service';

/** Master §10 and §11: promotions and the pricing quote that checkout uses. */
@Global()
@Module({
  controllers: [PromotionsController],
  providers: [PromotionsService, PricingService],
  exports: [PromotionsService, PricingService],
})
export class PromotionsModule {}
