import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { buildTypeOrmConfig } from './config/typeorm.config';
import { AuthModule } from './modules/auth/auth.module';
import { CategoriesModule } from './modules/categories/categories.module';
import { ProductsModule } from './modules/products/products.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { StorageModule } from './modules/storage/storage.module';
import { CartModule } from './modules/cart/cart.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { OrdersModule } from './modules/orders/orders.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { HeroBannersModule } from './modules/hero-banners/hero-banners.module';
import { WishlistModule } from './modules/wishlist/wishlist.module';
import { CustomerModule } from './modules/customer/customer.module';
import { FulfillmentModule } from './modules/fulfillment/fulfillment.module';
import { WmsModule } from './modules/wms/wms.module';
import { HealthModule } from './modules/health/health.module';
import { BusinessModule } from './modules/business/business.module';
import { VerificationModule } from './modules/verification/verification.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { InvoicingModule } from './modules/invoicing/invoicing.module';
import { MerchandisingModule } from './modules/merchandising/merchandising.module';
import { TaxationModule } from './modules/taxation/taxation.module';
import { PromotionsModule } from './modules/promotions/promotions.module';
import { StockTransfersModule } from './modules/stock-transfers/stock-transfers.module';
import { ProductImportModule } from './modules/product-import/product-import.module';
import { ReturnsModule } from './modules/returns/returns.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: buildTypeOrmConfig,
    }),
    HealthModule,
    BusinessModule,
    VerificationModule,
    OnboardingModule,
    InvoicingModule,
    MerchandisingModule,
    TaxationModule,
    PromotionsModule,
    StockTransfersModule,
    ProductImportModule,
    ReturnsModule,
    AuthModule,
    CategoriesModule,
    ProductsModule,
    InventoryModule,
    StorageModule,
    CartModule,
    PaymentsModule,
    OrdersModule,
    AnalyticsModule,
    HeroBannersModule,
    WishlistModule,
    CustomerModule,
    FulfillmentModule,
    WmsModule,
  ],
})
export class AppModule {}
