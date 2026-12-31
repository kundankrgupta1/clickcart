import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { AdminRole, CENTRAL_ADMIN_ROLES, WAREHOUSE_ROLES } from '../../database/entities/enums';
import { AdminJwtAuthGuard } from '../guards/jwt-auth.guard';
import { RolesGuard } from '../guards/roles.guard';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: AdminRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Central admin panel routes: an `admins` token with role SUPER_ADMIN or ADMIN.
 * Customer tokens get 401; warehouse-team tokens get 403.
 */
export const CentralAdminOnly = () =>
  applyDecorators(UseGuards(AdminJwtAuthGuard, RolesGuard), Roles(...CENTRAL_ADMIN_ROLES), ApiBearerAuth());

/** Warehouse-team account routes that do not need the warehouse context (e.g. own profile). */
export const WarehouseTeamOnly = () =>
  applyDecorators(UseGuards(AdminJwtAuthGuard, RolesGuard), Roles(...WAREHOUSE_ROLES), ApiBearerAuth());
