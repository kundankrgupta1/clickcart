import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { DataSource, QueryFailedError } from 'typeorm';
import { BusinessSettings } from '../../database/entities';
import { BusinessDetailsDto } from './business-profile.dto';
import { checkBusinessDetails, CONSTITUTIONS, ensureGstRegistration } from './business-profile.rules';
import { BusinessSettingsService } from './business-settings.service';

/** Postgres unique violation → a message naming the field. */
export function uniqueViolation(err: unknown): string | null {
  if (!(err instanceof QueryFailedError)) return null;
  const e = err as QueryFailedError & { code?: string; constraint?: string };
  if (e.code !== '23505') return null;
  const c = e.constraint ?? '';
  if (c.includes('username')) return 'This business username is already taken';
  if (c.includes('gstin') || c.startsWith('UQ_89fac')) return 'This GSTIN is already registered';
  if (c.includes('phone')) return 'This mobile number is already used by another account';
  if (c.includes('email')) return 'This email is already used by another account';
  return 'This value is already used';
}

/** FR-BIZ-002: the business's own details, edited in Business Settings after onboarding. */
@Injectable()
export class BusinessProfileService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly business: BusinessSettingsService,
  ) {}

  async view() {
    const s = await this.dataSource.getRepository(BusinessSettings).findOne({ where: { id: 1 } });
    return {
      registered: Boolean(s?.registeredAt),
      registeredAt: s?.registeredAt ?? null,
      businessName: s?.businessName ?? null,
      legalName: s?.legalName ?? null,
      username: s?.username ?? null,
      constitution: s?.constitution ?? null,
      contactEmail: s?.contactEmail ?? null,
      contactPhone: s?.contactPhone ?? null,
      address: s?.registeredAddress ?? null,
      gstin: s?.gstin ?? null,
      pan: s?.pan ?? null,
      website: s?.website ?? null,
      constitutions: CONSTITUTIONS,
    };
  }

  async update(dto: BusinessDetailsDto, adminId: string) {
    const checked = checkBusinessDetails(dto);
    if (!checked.ok) throw new BadRequestException(checked.problems);
    const d = checked.value;
    try {
      await this.dataSource.transaction(async (m) => {
        const s = await m.findOne(BusinessSettings, { where: { id: 1 }, lock: { mode: 'pessimistic_write' } });
        if (!s) throw new BadRequestException('Business settings are missing');
        await ensureGstRegistration(m, d, adminId);
        Object.assign(s, {
          businessName: d.businessName,
          legalName: d.legalName,
          username: d.username,
          constitution: d.constitution,
          contactEmail: d.contactEmail,
          contactPhone: d.contactPhone,
          registeredAddress: d.address,
          gstin: d.gstin,
          pan: d.pan,
          website: d.website,
          updatedByAdminId: adminId,
        });
        await m.save(BusinessSettings, s);
      });
    } catch (err) {
      const msg = uniqueViolation(err);
      if (msg) throw new ConflictException(msg);
      throw err;
    }
    this.business.invalidate();
    return this.view();
  }
}
