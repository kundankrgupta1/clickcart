import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Collection, CollectionProduct, StorefrontPage, StorefrontSection } from '../../database/entities';
import { HeroBannersModule } from '../hero-banners/hero-banners.module';
import { CollectionsService } from './collections.service';
import { MerchandisingController } from './merchandising.controller';
import { StorefrontService } from './storefront.service';

/** FR-MER-001 collections and FR-STF-001 landing pages (master brief §8 and §9). */
@Module({
  imports: [TypeOrmModule.forFeature([Collection, CollectionProduct, StorefrontPage, StorefrontSection]), HeroBannersModule],
  controllers: [MerchandisingController],
  providers: [CollectionsService, StorefrontService],
  exports: [CollectionsService, StorefrontService],
})
export class MerchandisingModule {}
