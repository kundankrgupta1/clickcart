import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Admin, AdminRole, CENTRAL_ADMIN_ROLES, Warehouse, WAREHOUSE_ROLES } from '../../database/entities';
import { AuthAdminPayload } from '../../common/decorators/current-user.decorator';
import { AdminChangePasswordDto, LoginDto, UpdateAdminProfileDto } from './dto/auth.dto';

export type StaffPortal = 'admin' | 'wms';

/**
 * Sign-in for the `admins` table. Each portal only admits its own roles:
 *   admin panel → SUPER_ADMIN / ADMIN
 *   WMS         → MANAGER / INVENTORY / PICKER / PACKER / DISPATCHER (active warehouse required)
 */
@Injectable()
export class AdminAuthService {
  constructor(
    @InjectRepository(Admin)
    private readonly adminsRepo: Repository<Admin>,
    @InjectRepository(Warehouse)
    private readonly warehousesRepo: Repository<Warehouse>,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto, portal: StaffPortal) {
    const email = dto.email.trim().toLowerCase();
    const admin = await this.adminsRepo
      .createQueryBuilder('a')
      .addSelect('a.passwordHash')
      .where('a.email = :email', { email })
      .getOne();

    // Same message for unknown email, wrong password and deactivated accounts.
    if (!admin || !admin.isActive || !(await bcrypt.compare(dto.password, admin.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const allowed: readonly AdminRole[] = portal === 'admin' ? CENTRAL_ADMIN_ROLES : WAREHOUSE_ROLES;
    if (!allowed.includes(admin.role)) {
      throw new ForbiddenException(
        portal === 'admin'
          ? 'This is a warehouse team account. Please sign in to the WMS instead.'
          : 'This is a central admin account. Please sign in to the admin panel instead.',
      );
    }

    let warehouse: Warehouse | null = null;
    if (portal === 'wms') {
      warehouse = admin.warehouseId ? await this.warehousesRepo.findOne({ where: { id: admin.warehouseId } }) : null;
      if (!warehouse) throw new ForbiddenException('This account is not assigned to a warehouse');
      if (!warehouse.isActive) throw new ForbiddenException(`${warehouse.name} is currently deactivated`);
    }

    await this.adminsRepo.update(admin.id, { lastLoginAt: new Date() });

    const payload: AuthAdminPayload = {
      accountType: 'admin',
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      warehouseId: admin.warehouseId,
    };
    return {
      accessToken: this.jwtService.sign(payload),
      admin: {
        id: admin.id,
        email: admin.email,
        name: admin.name,
        role: admin.role,
        warehouseId: admin.warehouseId,
        warehouse: warehouse ? { id: warehouse.id, code: warehouse.code, name: warehouse.name, city: warehouse.city } : null,
      },
    };
  }

  async me(adminId: string) {
    const admin = await this.adminsRepo.findOne({ where: { id: adminId }, relations: ['warehouse'] });
    if (!admin) throw new UnauthorizedException();
    return {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      phone: admin.phone,
      role: admin.role,
      warehouseId: admin.warehouseId,
      warehouse: admin.warehouse
        ? { id: admin.warehouse.id, code: admin.warehouse.code, name: admin.warehouse.name, city: admin.warehouse.city }
        : null,
      isActive: admin.isActive,
      lastLoginAt: admin.lastLoginAt,
      createdAt: admin.createdAt,
    };
  }

  /** Own profile: name and phone only. Email, role and warehouse are set by an admin or manager. */
  async updateProfile(adminId: string, dto: UpdateAdminProfileDto) {
    const changes: Partial<Admin> = {};
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (name.length < 2) throw new BadRequestException('Name must be at least 2 characters');
      changes.name = name;
    }
    if (dto.phone !== undefined) {
      changes.phone = dto.phone?.trim() || null;
    }
    if (Object.keys(changes).length) await this.adminsRepo.update(adminId, changes);
    return this.me(adminId);
  }

  async changePassword(adminId: string, dto: AdminChangePasswordDto) {
    const admin = await this.adminsRepo
      .createQueryBuilder('a')
      .addSelect('a.passwordHash')
      .where('a.id = :id', { id: adminId })
      .getOne();
    if (!admin || !admin.isActive) throw new UnauthorizedException();

    if (!(await bcrypt.compare(dto.currentPassword, admin.passwordHash))) {
      throw new BadRequestException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('New password must differ from current password');
    }
    await this.adminsRepo.update(adminId, { passwordHash: await bcrypt.hash(dto.newPassword, 10) });
    return { updated: true };
  }
}
