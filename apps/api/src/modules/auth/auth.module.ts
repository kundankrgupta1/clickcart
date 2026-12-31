import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigService } from '@nestjs/config';
import { Admin, User, UserAddress, Warehouse } from '../../database/entities';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AdminJwtStrategy, JwtStrategy, jwtSecret } from './jwt.strategy';
import { AdminAuthService } from './admin-auth.service';
import { AdminAuthController, WmsAuthController } from './admin-auth.controller';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([User, UserAddress, Admin, Warehouse]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: jwtSecret(config),
        signOptions: {
          expiresIn: config.get<string>('JWT_EXPIRES_IN') || '7d',
        },
      }),
    }),
  ],
  controllers: [AuthController, AdminAuthController, WmsAuthController, AdminAccountsController],
  providers: [AuthService, AdminAuthService, JwtStrategy, AdminJwtStrategy, AdminAccountsService],
  exports: [AuthService, JwtModule],
})
export class AuthModule {}
