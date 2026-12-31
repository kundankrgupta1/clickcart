import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AdminRole } from '../../database/entities/enums';

/** Storefront customer token (`users` table). */
export interface AuthUserPayload {
  accountType: 'user';
  sub: string;
  email: string;
  fullName: string;
}

/** Admin-panel / WMS token (`admins` table). role & warehouseId are re-read from the DB on every request. */
export interface AuthAdminPayload {
  accountType: 'admin';
  sub: string;
  email: string;
  name: string;
  role: AdminRole;
  warehouseId: string | null;
}

/** The signed-in storefront customer (routes guarded by JwtAuthGuard / OptionalJwtAuthGuard). */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUserPayload | undefined => {
    return ctx.switchToHttp().getRequest().user;
  },
);

/** The signed-in admin or warehouse employee (routes guarded by AdminJwtAuthGuard). */
export const CurrentAdmin = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthAdminPayload => {
    return ctx.switchToHttp().getRequest().user;
  },
);
