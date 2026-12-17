import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { HeroBanner, Product } from '../../database/entities';
import { HeroBannersService } from './hero-banners.service';
import { HeroBannersController } from './hero-banners.controller';

@Module({
  imports: [TypeOrmModule.forFeature([HeroBanner, Product])],
  controllers: [HeroBannersController],
  providers: [HeroBannersService],
  exports: [HeroBannersService],
})
export class HeroBannersModule {}
