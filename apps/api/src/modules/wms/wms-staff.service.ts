import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DataSource, EntityManager, QueryFailedError } from 'typeorm';
import { Admin, AdminRole, isWarehouseRole, Warehouse } from '../../database/entities';
import { CreateStaffDto, ResetStaffPasswordDto, UpdateStaffDto } from './dto/wms.dto';
import { WmsContext } from './wms-access.guard';
import { normalizeIndianMobile } from '../verification/identity-rules';

const PHONE_TAKEN = 'This mobile number is already used by another staff account';
/** One stored form (+91XXXXXXXXXX) so the unique index sees duplicates however they are typed. */
function staffPhone(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  const p = normalizeIndianMobile(raw);
  if (!p) throw new BadRequestException('Mobile number must be a 10-digit Indian mobile number');
  return p;
}
const isUnique = (err: unknown) => err instanceof QueryFailedError && (err as QueryFailedError & { code?: string }).code === '23505';
const uniqueMessage = (err: unknown, fallback: string) =>
  String((err as { constraint?: string }).constraint ?? '').includes('phone') ? PHONE_TAKEN : fallback;

export interface StaffView {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/** Actor of a staff change: a central admin (any warehouse) or a manager (own warehouse only). */
export type StaffActor = { kind: 'ADMIN'; adminId: string } | { kind: 'MANAGER'; ctx: WmsContext };

const EMAIL_TAKEN = 'A staff account with this email already exists';

/**
 * Warehouse team accounts, stored in `admins` with a warehouse role and warehouse_id.
 * Central admins appoint MANAGERs; a manager then creates INVENTORY / PICKER / PACKER /
 * DISPATCHER accounts for their own warehouse. Email is unique within `admins` only, so a
 * person can also keep a storefront customer account with the same email in `users`.
 */
@Injectable()
export class WmsStaffService {
  constructor(private readonly dataSource: DataSource) {}

  async list(warehouseId: string): Promise<StaffView[]> {
    const rows = await this.dataSource.getRepository(Admin).find({
      where: { warehouseId },
      order: { role: 'ASC', createdAt: 'ASC' },
    });
    return rows.map((r) => this.toView(r));
  }

  async create(warehouseId: string, dto: CreateStaffDto, actor: StaffActor): Promise<StaffView> {
    this.assertAssignable(dto.role, actor);
    const passwordHash = await bcrypt.hash(dto.password, 10);
    const email = dto.email.trim().toLowerCase();
    const phone = staffPhone(dto.phone);

    try {
      return await this.dataSource.transaction(async (manager) => {
        const warehouse = await manager.findOne(Warehouse, { where: { id: warehouseId } });
        if (!warehouse) throw new NotFoundException('Warehouse not found');

        // Uniqueness is checked against `admins` ONLY; a customer account in `users` is irrelevant.
        if (await manager.exists(Admin, { where: { email } })) throw new ConflictException(EMAIL_TAKEN);
        if (phone && (await manager.exists(Admin, { where: { phone } }))) throw new ConflictException(PHONE_TAKEN);

        const admin = await manager.save(
          Admin,
          manager.create(Admin, {
            name: dto.fullName,
            email,
            passwordHash,
            phone,
            role: dto.role,
            warehouseId,
            isActive: true,
            createdByAdminId: actor.kind === 'ADMIN' ? actor.adminId : actor.ctx.adminId,
          }),
        );
        return this.toView(admin);
      });
    } catch (err) {
      // Two simultaneous creates with the same email: the unique index decides.
      if (isUnique(err)) throw new ConflictException(uniqueMessage(err, EMAIL_TAKEN));
      throw err;
    }
  }

  async update(warehouseId: string, staffId: string, dto: UpdateStaffDto, actor: StaffActor): Promise<StaffView> {
    if (dto.role !== undefined) this.assertAssignable(dto.role, actor);
    const phone = dto.phone !== undefined ? staffPhone(dto.phone) : undefined;
    return this.dataSource.transaction(async (manager) => {
      const admin = await this.loadForChange(manager, warehouseId, staffId, actor);
      const patch: Partial<Admin> = {};
      if (dto.role !== undefined) patch.role = dto.role;
      if (dto.isActive !== undefined) patch.isActive = dto.isActive;
      if (dto.fullName !== undefined) patch.name = dto.fullName;
      if (phone !== undefined) {
        if (phone && (await manager.exists(Admin, { where: { phone } })) && phone !== admin.phone) throw new ConflictException(PHONE_TAKEN);
        patch.phone = phone;
      }
      if (Object.keys(patch).length) await manager.update(Admin, admin.id, patch);
      return this.toView({ ...admin, ...patch } as Admin);
    });
  }

  async resetPassword(warehouseId: string, staffId: string, dto: ResetStaffPasswordDto, actor: StaffActor) {
    const passwordHash = await bcrypt.hash(dto.password, 10);
    await this.dataSource.transaction(async (manager) => {
      const admin = await this.loadForChange(manager, warehouseId, staffId, actor);
      await manager.update(Admin, admin.id, { passwordHash, passwordChangedAt: new Date() });
    });
    return { reset: true };
  }

  // ---------------------------------------------------------------- internals

  /** Only warehouse roles can be given here; only a central admin may appoint a MANAGER. */
  private assertAssignable(role: AdminRole, actor: StaffActor) {
    if (!isWarehouseRole(role)) {
      throw new BadRequestException('Warehouse staff must have a warehouse role');
    }
    if (actor.kind === 'MANAGER' && role === AdminRole.MANAGER) {
      throw new ForbiddenException('Only an admin can appoint a warehouse manager');
    }
  }

  private async loadForChange(manager: EntityManager, warehouseId: string, staffId: string, actor: StaffActor) {
    const admin = await manager.findOne(Admin, {
      where: { id: staffId, warehouseId },
      lock: { mode: 'pessimistic_write' },
    });
    if (!admin) throw new NotFoundException('Employee not found in this warehouse');

    if (actor.kind === 'MANAGER') {
      if (admin.id === actor.ctx.adminId) {
        throw new BadRequestException('You cannot change your own account here; ask an admin');
      }
      if (admin.role === AdminRole.MANAGER) {
        throw new ForbiddenException('Only an admin can change another manager');
      }
    }
    return admin;
  }

  private toView(a: Admin): StaffView {
    return {
      id: a.id,
      name: a.name,
      email: a.email,
      phone: a.phone,
      role: a.role,
      isActive: a.isActive,
      lastLoginAt: a.lastLoginAt ?? null,
      createdAt: a.createdAt,
    };
  }
}
