import { ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Storefront customers only: accepts tokens issued from the `users` table
 * (accountType 'user'). Admin / WMS tokens are rejected with 401.
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}

/** Like JwtAuthGuard, but anonymous (or non-customer) callers continue as guests. */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest<TUser = unknown>(_err: unknown, user: TUser): TUser | null {
    return user || null;
  }

  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }
}

/**
 * Admin panel and WMS: accepts tokens issued from the `admins` table
 * (accountType 'admin'). Customer tokens are rejected with 401.
 */
@Injectable()
export class AdminJwtAuthGuard extends AuthGuard('admin-jwt') {}
