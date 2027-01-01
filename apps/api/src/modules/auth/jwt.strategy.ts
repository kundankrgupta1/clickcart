import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Admin, User } from '../../database/entities';
import { AuthAdminPayload, AuthUserPayload } from '../../common/decorators/current-user.decorator';

export const jwtSecret = (config: ConfigService) =>
  config.get<string>('ACCESS_TOKEN_SECRET_KEY') || config.get<string>('JWT_SECRET') || 'dev-jwt-secret-change-in-prod';

/** 'jwt' — storefront customers. Only tokens with accountType 'user' that point at an active `users` row. */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), ignoreExpiration: false, secretOrKey: jwtSecret(config) });
  }

  async validate(payload: Partial<AuthUserPayload> & { accountType?: string }): Promise<AuthUserPayload> {
    if (payload.accountType !== 'user' || !payload.sub) {
      throw new UnauthorizedException('Please sign in with a customer account');
    }
    const user = await this.usersRepo.findOne({ where: { id: payload.sub }, select: ['id', 'isActive'] });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or closed');
    }
    return { accountType: 'user', sub: payload.sub, email: payload.email ?? '', fullName: payload.fullName ?? '' };
  }
}

/**
 * 'admin-jwt' — admin panel and WMS. Only tokens with accountType 'admin' that point at an
 * active `admins` row. Role and warehouse come from the DB, so a role change, warehouse
 * move or deactivation takes effect on the very next request.
 */
@Injectable()
export class AdminJwtStrategy extends PassportStrategy(Strategy, 'admin-jwt') {
  constructor(
    config: ConfigService,
    @InjectRepository(Admin)
    private readonly adminsRepo: Repository<Admin>,
  ) {
    super({ jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(), ignoreExpiration: false, secretOrKey: jwtSecret(config) });
  }

  async validate(payload: Partial<AuthAdminPayload> & { accountType?: string; iat?: number }): Promise<AuthAdminPayload> {
    if (payload.accountType !== 'admin' || !payload.sub) {
      throw new UnauthorizedException('Please sign in with a staff account');
    }
    const admin = await this.adminsRepo.findOne({
      where: { id: payload.sub },
      select: ['id', 'email', 'name', 'role', 'warehouseId', 'isActive', 'passwordChangedAt'],
    });
    if (!admin || !admin.isActive) {
      throw new UnauthorizedException('Account is inactive or has been removed');
    }
    // A password change or reset ends every session signed in before it (FR-AUTH-003).
    if (admin.passwordChangedAt && (payload.iat ?? 0) < Math.floor(admin.passwordChangedAt.getTime() / 1000)) {
      throw new UnauthorizedException('Your password was changed. Please sign in again.');
    }
    return {
      accountType: 'admin',
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      warehouseId: admin.warehouseId,
    };
  }
}
