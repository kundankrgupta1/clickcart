import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AdminRole, isWarehouseRole, Warehouse } from '../../database/entities';
import { AuthAdminPayload } from '../../common/decorators/current-user.decorator';

/** The signed-in warehouse employee and the ONE warehouse every WMS query is scoped to. */
export interface WmsContext {
  adminId: string;
  name: string;
  email: string;
  role: AdminRole;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseCity: string;
}

export const WMS_ROLES_KEY = 'wmsRoles';

/** Restrict a WMS route to these warehouse roles. MANAGER is always allowed. */
export const WmsRoles = (...roles: AdminRole[]) => SetMetadata(WMS_ROLES_KEY, roles);

export const CurrentStaff = createParamDecorator((_data: unknown, ctx: ExecutionContext): WmsContext => {
  return ctx.switchToHttp().getRequest().wms;
});

/**
 * Use after AdminJwtAuthGuard (which already re-read the `admins` row: active, current role
 * and warehouse). Requires a warehouse role bound to an active warehouse, checks @WmsRoles
 * and attaches `req.wms`. Services take the warehouse id ONLY from here.
 */
@Injectable()
export class WmsAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly dataSource: DataSource,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const admin = req.user as AuthAdminPayload | undefined;
    if (!admin || admin.accountType !== 'admin') throw new UnauthorizedException();

    if (!isWarehouseRole(admin.role) || !admin.warehouseId) {
      throw new ForbiddenException('This account is not assigned to a warehouse');
    }
    const warehouse = await this.dataSource.getRepository(Warehouse).findOne({ where: { id: admin.warehouseId } });
    if (!warehouse) throw new ForbiddenException('This account is not assigned to a warehouse');
    if (!warehouse.isActive) throw new ForbiddenException(`${warehouse.name} is currently deactivated`);

    const allowed = this.reflector.getAllAndOverride<AdminRole[]>(WMS_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed?.length && admin.role !== AdminRole.MANAGER && !allowed.includes(admin.role)) {
      throw new ForbiddenException(`This action needs the ${allowed.map((r) => r.toLowerCase()).join(' or ')} role`);
    }

    req.wms = {
      adminId: admin.sub,
      name: admin.name,
      email: admin.email,
      role: admin.role,
      warehouseId: warehouse.id,
      warehouseCode: warehouse.code,
      warehouseName: warehouse.name,
      warehouseCity: warehouse.city,
    } satisfies WmsContext;
    return true;
  }
}
