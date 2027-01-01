import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { DataSource, In } from 'typeorm';
import { Admin, AdminRole } from '../../database/entities';
import { PASSWORD_MESSAGE, PASSWORD_RULE } from '../wms/dto/wms.dto';

export const CENTRAL_ROLES = [AdminRole.SUPER_ADMIN, AdminRole.ADMIN];

export interface AdminAccountView {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/** Hash a new password after checking the shared password rule. */
export async function hashNewPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || !PASSWORD_RULE.test(password)) {
    throw new BadRequestException(PASSWORD_MESSAGE);
  }
  return bcrypt.hash(password, 10);
}

/** Central admin accounts (SUPER_ADMIN, ADMIN). Warehouse staff are managed per warehouse. */
@Injectable()
export class AdminAccountsService {
  constructor(private readonly dataSource: DataSource) {}

  async list(): Promise<AdminAccountView[]> {
    const rows = await this.dataSource.getRepository(Admin).find({
      where: { role: In(CENTRAL_ROLES) },
      order: { createdAt: 'ASC' },
    });
    return rows.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      role: a.role,
      isActive: a.isActive,
      lastLoginAt: a.lastLoginAt ?? null,
      createdAt: a.createdAt,
    }));
  }

  async resetPassword(targetId: string, password: string, actorAdminId: string) {
    if (targetId === actorAdminId) {
      throw new BadRequestException('Use "Change password" on your profile to change your own password');
    }
    const passwordHash = await hashNewPassword(password);
    await this.dataSource.transaction(async (m) => {
      const target = await m.findOne(Admin, {
        where: { id: targetId, role: In(CENTRAL_ROLES) },
        lock: { mode: 'pessimistic_write' },
      });
      if (!target) throw new NotFoundException('Admin account not found');
      // Sessions signed in with the old password stop working.
      await m.update(Admin, target.id, { passwordHash, passwordChangedAt: new Date() });
    });
    return { reset: true };
  }
}
