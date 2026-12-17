import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../database/entities';
import { AuthUserPayload } from '../../common/decorators/current-user.decorator';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey:
        config.get<string>('ACCESS_TOKEN_SECRET_KEY') ||
        config.get<string>('JWT_SECRET') ||
        'dev-jwt-secret-change-in-prod',
    });
  }

  async validate(payload: AuthUserPayload): Promise<AuthUserPayload> {
    const user = await this.usersRepo.findOne({
      where: { id: payload.sub },
      select: ['id', 'isActive'],
    });
    if (!user || !user.isActive) {
      throw new UnauthorizedException('Account is inactive or closed');
    }
    return {
      sub: payload.sub,
      email: payload.email,
      role: payload.role,
      fullName: payload.fullName,
    };
  }
}
