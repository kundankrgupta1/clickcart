import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, IsNull, Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { Admin, AdminRole, AuthOtp, CENTRAL_ADMIN_ROLES, Warehouse, WAREHOUSE_ROLES } from '../../database/entities';
import { AuthAdminPayload } from '../../common/decorators/current-user.decorator';
import {
  AdminChangePasswordDto,
  EmailChangeConfirmDto,
  EmailChangeOtpDto,
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  UpdateAdminProfileDto,
  VerifyResetOtpDto,
} from './dto/auth.dto';
import { OtpService, OTP_RESEND_SECONDS, OTP_TTL_MINUTES } from '../verification/otp.service';
import { MailService } from '../verification/mail.service';
import { RateLimiterService } from '../verification/rate-limiter.service';
import { isValidEmail, normalizeIndianMobile, PASSWORD_MESSAGE, PASSWORD_RULE } from '../verification/identity-rules';
import { uniqueViolation } from '../business/business-profile.service';

export type StaffPortal = 'admin' | 'wms';

const FIFTEEN_MIN = 15 * 60_000;
const HOUR = 60 * 60_000;
const FORGOT_MESSAGE = 'If an admin account uses this email, a 6-digit code has been sent to it.';

/**
 * Sign-in for the `admins` table. Each portal only admits its own roles:
 *   admin panel → SUPER_ADMIN / ADMIN
 *   WMS         → MANAGER / INVENTORY / PICKER / PACKER / DISPATCHER (active warehouse required)
 *
 * Password reset by email code (FR-AUTH-003) is for the admin panel only. Changing or resetting
 * a password sets `passwordChangedAt`, which ends every session signed in before it.
 */
@Injectable()
export class AdminAuthService {
  private readonly logger = new Logger(AdminAuthService.name);

  constructor(
    @InjectRepository(Admin)
    private readonly adminsRepo: Repository<Admin>,
    @InjectRepository(Warehouse)
    private readonly warehousesRepo: Repository<Warehouse>,
    private readonly jwtService: JwtService,
    private readonly dataSource: DataSource,
    private readonly otp: OtpService,
    private readonly mail: MailService,
    private readonly limiter: RateLimiterService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto, portal: StaffPortal, ip?: string | null) {
    const email = dto.email.trim().toLowerCase();
    const slow = 'Too many sign-in attempts. Please wait 15 minutes and try again, or reset your password.';
    this.limiter.hit(`login-ip:${ip ?? '-'}`, 30, FIFTEEN_MIN, slow);
    this.limiter.hit(`login-email:${email}`, 10, FIFTEEN_MIN, slow);

    const admin = await this.adminsRepo
      .createQueryBuilder('a')
      .addSelect('a.passwordHash')
      .where('a.email = :email', { email })
      .getOne();

    // Same message for unknown email, wrong password and deactivated accounts.
    if (!admin || !admin.isActive || !(await bcrypt.compare(dto.password, admin.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    this.limiter.reset(`login-email:${email}`);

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

    return {
      accessToken: this.sign(admin),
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
      emailVerifiedAt: admin.emailVerifiedAt,
      name: admin.name,
      phone: admin.phone,
      role: admin.role,
      warehouseId: admin.warehouseId,
      warehouse: admin.warehouse
        ? { id: admin.warehouse.id, code: admin.warehouse.code, name: admin.warehouse.name, city: admin.warehouse.city }
        : null,
      isActive: admin.isActive,
      lastLoginAt: admin.lastLoginAt,
      passwordChangedAt: admin.passwordChangedAt,
      createdAt: admin.createdAt,
    };
  }

  /** Own profile: name and mobile. Email changes go through a code (requestEmailChange). */
  async updateProfile(adminId: string, dto: UpdateAdminProfileDto) {
    const changes: Partial<Admin> = {};
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (name.length < 2) throw new BadRequestException('Name must be at least 2 characters');
      changes.name = name;
    }
    if (dto.phone !== undefined) {
      const raw = dto.phone?.trim() ?? '';
      if (!raw) {
        changes.phone = null;
      } else {
        const phone = normalizeIndianMobile(raw);
        if (!phone) throw new BadRequestException('Mobile number must be a 10-digit Indian mobile number');
        const other = await this.adminsRepo.findOne({ where: { phone }, select: ['id'] });
        if (other && other.id !== adminId) throw new ConflictException('This mobile number is already used by another account');
        changes.phone = phone;
      }
    }
    if (Object.keys(changes).length) {
      try {
        await this.adminsRepo.update(adminId, changes);
      } catch (err) {
        const msg = uniqueViolation(err);
        if (msg) throw new ConflictException(msg);
        throw err;
      }
    }
    return this.me(adminId);
  }

  /** Returns a fresh token: the one used for this request stops working once the password changes. */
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
    if (!PASSWORD_RULE.test(dto.newPassword)) throw new BadRequestException(PASSWORD_MESSAGE);
    const passwordChangedAt = new Date();
    await this.adminsRepo.update(adminId, { passwordHash: await bcrypt.hash(dto.newPassword, 10), passwordChangedAt });
    this.notifyPasswordChanged(admin.email, admin.name);
    return { updated: true, accessToken: this.sign(admin) };
  }

  // ------------------------------------------------------------ forgot password (admin panel)

  /**
   * Step 1. Always the same answer, so the form does not reveal which emails have accounts.
   * Only active SUPER_ADMIN / ADMIN accounts get a code.
   */
  async forgotPassword(dto: ForgotPasswordDto, ip?: string | null) {
    const email = dto.email.trim().toLowerCase();
    this.limiter.hit(`forgot-ip:${ip ?? '-'}`, 10, HOUR, 'Too many reset requests from this network. Please try again later.');
    const answer = { sent: true, message: FORGOT_MESSAGE, expiresInSeconds: OTP_TTL_MINUTES * 60, resendAfterSeconds: OTP_RESEND_SECONDS };

    const admin = await this.adminsRepo.findOne({ where: { email }, select: ['id', 'email', 'isActive', 'role'] });
    if (!admin || !admin.isActive || !CENTRAL_ADMIN_ROLES.includes(admin.role)) return answer;

    try {
      await this.otp.issue({ purpose: 'PASSWORD_RESET', email, adminId: admin.id, ip });
    } catch (err) {
      // Cool-down and hourly limits are not shown: they would confirm the account exists.
      const status = err instanceof HttpException ? err.getStatus() : 500;
      if (status === 429) return answer;
      this.logger.error(`Password reset code could not be sent: ${(err as Error).message}`);
      // Outside production a broken mail setup should be visible to the developer.
      if (this.config.get<string>('NODE_ENV') !== 'production') throw err;
    }
    return answer;
  }

  /** Step 2. A right code gives a reset token valid for 15 minutes. */
  async verifyResetOtp(dto: VerifyResetOtpDto, ip?: string | null) {
    this.limiter.hit(`reset-verify-ip:${ip ?? '-'}`, 30, FIFTEEN_MIN);
    const email = dto.email.trim().toLowerCase();
    const result = await this.otp.verify({ purpose: 'PASSWORD_RESET', email, code: dto.code });
    return { verified: true, resetToken: result.proof, expiresInSeconds: result.expiresInSeconds };
  }

  /** Step 3. Uses up the code, sets the new password and ends every existing session. */
  async resetPassword(dto: ResetPasswordDto, ip?: string | null) {
    this.limiter.hit(`reset-ip:${ip ?? '-'}`, 20, FIFTEEN_MIN);
    const proof = this.otp.readProof(dto.resetToken, 'PASSWORD_RESET');
    if (!PASSWORD_RULE.test(dto.newPassword)) throw new BadRequestException(PASSWORD_MESSAGE);
    if (!proof.adminId) throw new BadRequestException('This reset code is not valid. Please ask for a new one.');
    const passwordHash = await bcrypt.hash(dto.newPassword, 10);

    const admin = await this.dataSource.transaction(async (m) => {
      const target = await m.findOne(Admin, { where: { id: proof.adminId! }, lock: { mode: 'pessimistic_write' } });
      if (!target || !target.isActive || !CENTRAL_ADMIN_ROLES.includes(target.role) || target.email !== proof.email) {
        return null;
      }
      if (!(await this.otp.consume(m, proof.otpId))) return 'USED' as const;
      const now = new Date();
      await m.update(Admin, target.id, { passwordHash, passwordChangedAt: now });
      // Any other code still out for this address is cancelled.
      await m.update(AuthOtp, { purpose: 'PASSWORD_RESET', email: proof.email, consumedAt: IsNull() }, { consumedAt: now });
      return target;
    });
    if (admin === 'USED') throw new BadRequestException('This reset code has already been used. Please ask for a new one.');
    if (!admin) throw new BadRequestException('This account cannot be reset here. Please contact your Super Admin.');

    this.limiter.reset(`login-email:${admin.email}`);
    this.notifyPasswordChanged(admin.email, admin.name);
    return { reset: true, email: admin.email };
  }

  // ------------------------------------------------------------ change of sign-in email

  async requestEmailChange(adminId: string, dto: EmailChangeOtpDto, ip?: string | null) {
    const newEmail = dto.newEmail.trim().toLowerCase();
    if (!isValidEmail(newEmail)) throw new BadRequestException('Enter a valid email address');
    const me = await this.adminsRepo.findOne({ where: { id: adminId }, select: ['id', 'email'] });
    if (!me) throw new UnauthorizedException();
    if (me.email === newEmail) throw new BadRequestException('This is already your sign-in email');
    if (await this.adminsRepo.exists({ where: { email: newEmail } })) {
      throw new ConflictException('This email is already used by another account');
    }
    this.limiter.hit(`email-change:${adminId}`, 10, HOUR);
    return this.otp.issue({ purpose: 'EMAIL_CHANGE', email: newEmail, adminId, ip });
  }

  async confirmEmailChange(adminId: string, dto: EmailChangeConfirmDto) {
    const newEmail = dto.newEmail.trim().toLowerCase();
    const { otp } = await this.otp.verify({ purpose: 'EMAIL_CHANGE', email: newEmail, code: dto.code, adminId });
    let oldEmail = '';
    let name = '';
    try {
      await this.dataSource.transaction(async (m) => {
        const me = await m.findOne(Admin, { where: { id: adminId }, lock: { mode: 'pessimistic_write' } });
        if (!me || !me.isActive) throw new UnauthorizedException();
        if (await m.exists(Admin, { where: { email: newEmail } })) {
          throw new ConflictException('This email is already used by another account');
        }
        if (!(await this.otp.consume(m, otp.id))) throw new BadRequestException('This code has already been used');
        oldEmail = me.email;
        name = me.name;
        await m.update(Admin, adminId, { email: newEmail, emailVerifiedAt: new Date() });
      });
    } catch (err) {
      const msg = uniqueViolation(err);
      if (msg) throw new ConflictException(msg);
      throw err;
    }
    void this.mail
      .send({
        to: oldEmail,
        subject: 'Your sign-in email was changed',
        text: `Hello ${name},\n\nThe sign-in email of your admin account was changed to ${newEmail}. If you did not do this, contact your Super Admin straight away.`,
        html: `<p>Hello ${escapeHtml(name)},</p><p>The sign-in email of your admin account was changed to <b>${escapeHtml(newEmail)}</b>. If you did not do this, contact your Super Admin straight away.</p>`,
      })
      .catch((e) => this.logger.warn(`Email-change notice not sent: ${(e as Error).message}`));
    return this.me(adminId);
  }

  // ------------------------------------------------------------ internals

  private sign(admin: Pick<Admin, 'id' | 'email' | 'name' | 'role' | 'warehouseId'>) {
    const payload: AuthAdminPayload = {
      accountType: 'admin',
      sub: admin.id,
      email: admin.email,
      name: admin.name,
      role: admin.role,
      warehouseId: admin.warehouseId,
    };
    return this.jwtService.sign(payload);
  }

  /** Best effort: the password is already changed whether or not this arrives. */
  private notifyPasswordChanged(email: string, name: string) {
    void this.mail
      .send({
        to: email,
        subject: 'Your password was changed',
        text: `Hello ${name},\n\nThe password of your account was just changed and you were signed out everywhere else. If you did not do this, reset your password straight away and tell your Super Admin.`,
        html: `<p>Hello ${escapeHtml(name)},</p><p>The password of your account was just changed and you were signed out everywhere else. If you did not do this, reset your password straight away and tell your Super Admin.</p>`,
      })
      .catch((e) => this.logger.warn(`Password-change notice not sent: ${(e as Error).message}`));
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
