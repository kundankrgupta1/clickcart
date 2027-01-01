import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { createHash, timingSafeEqual } from 'crypto';
import { DataSource } from 'typeorm';
import { Admin, AdminRole, BusinessSettings } from '../../database/entities';
import { checkBusinessDetails, CONSTITUTIONS, ensureGstRegistration } from '../business/business-profile.rules';
import { uniqueViolation } from '../business/business-profile.service';
import { BusinessSettingsService } from '../business/business-settings.service';
import { isVerticalKey, VERTICALS } from '../business/verticals';
import {
  isValidEmail,
  normalizeIndianMobile,
  PASSWORD_MESSAGE,
  PASSWORD_RULE,
  suggestUsername,
  usernameProblem,
} from '../verification/identity-rules';
import { MailService } from '../verification/mail.service';
import { OtpService } from '../verification/otp.service';
import { RateLimiterService } from '../verification/rate-limiter.service';
import { CompleteOnboardingDto } from './onboarding.dto';

const ONBOARDING_LOCK = 'clickcart:business-onboarding';
export const ALREADY_REGISTERED =
  'This installation is already registered to a business. Each business needs its own installation and database.';

/**
 * FR-BIZ-002: first-run registration of the one business this installation serves (single tenant).
 * Open only while business_settings.registered_at is empty; completing it sets that, in the same
 * transaction that creates the first Super Admin, under an advisory lock, so two registrations can
 * never both succeed. With SETUP_TOKEN set, every step also needs that token.
 */
@Injectable()
export class OnboardingService {
  private readonly logger = new Logger(OnboardingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly business: BusinessSettingsService,
    private readonly otp: OtpService,
    private readonly mail: MailService,
    private readonly limiter: RateLimiterService,
    private readonly config: ConfigService,
  ) {}

  private async settings() {
    return this.dataSource.getRepository(BusinessSettings).findOne({ where: { id: 1 } });
  }

  private setupToken() {
    return this.config.get<string>('SETUP_TOKEN')?.trim() || '';
  }

  async status() {
    const s = await this.settings();
    const registered = Boolean(s?.registeredAt);
    return {
      registered,
      businessName: registered ? s?.businessName ?? null : null,
      setupTokenRequired: !registered && Boolean(this.setupToken()),
      emailDelivery: this.mail.mode,
      verticals: registered ? [] : VERTICALS.map((v) => ({ key: v.key, name: v.name })),
      constitutions: CONSTITUTIONS,
    };
  }

  /** Closed once registered (409), and guarded by SETUP_TOKEN when one is configured (403). */
  async assertOpen(setupToken: string | undefined) {
    if ((await this.settings())?.registeredAt) throw new ConflictException(ALREADY_REGISTERED);
    const expected = this.setupToken();
    if (!expected) return;
    const digest = (v: string) => createHash('sha256').update(v).digest();
    if (!setupToken || !timingSafeEqual(digest(setupToken.trim()), digest(expected))) {
      throw new ForbiddenException('Enter the setup key given to you with this installation.');
    }
  }

  async sendEmailOtp(emailRaw: string, ip: string, setupToken?: string) {
    this.limiter.hit(`setup-otp:${ip}`, 10, 3_600_000);
    await this.assertOpen(setupToken);
    const email = emailRaw.trim().toLowerCase();
    if (!isValidEmail(email)) throw new BadRequestException('Enter a valid email address');
    if (await this.dataSource.getRepository(Admin).exist({ where: { email } })) {
      throw new ConflictException('An account with this email already exists');
    }
    return this.otp.issue({ purpose: 'ONBOARDING_EMAIL', email, ip });
  }

  async verifyEmailOtp(emailRaw: string, code: string, ip: string, setupToken?: string) {
    this.limiter.hit(`setup-verify:${ip}`, 30, 900_000);
    await this.assertOpen(setupToken);
    const r = await this.otp.verify({ purpose: 'ONBOARDING_EMAIL', email: emailRaw, code });
    return { verified: true, verificationToken: r.proof, expiresInSeconds: r.expiresInSeconds };
  }

  async usernameSuggestion(name: string) {
    const taken = async (u: string) => Boolean(await this.dataSource.getRepository(BusinessSettings).exist({ where: { username: u } }));
    return { username: await suggestUsername(name ?? '', taken) };
  }

  async usernameCheck(usernameRaw: string) {
    const username = String(usernameRaw ?? '').trim().toLowerCase();
    const problem = usernameProblem(username);
    if (problem) return { username, available: false, problem };
    const taken = await this.dataSource.getRepository(BusinessSettings).exist({ where: { username } });
    return { username, available: !taken, problem: taken ? 'This username is already taken' : null };
  }

  async complete(dto: CompleteOnboardingDto, ip: string, setupToken?: string) {
    this.limiter.hit(`setup-complete:${ip}`, 10, 3_600_000);
    await this.assertOpen(setupToken);

    const problems: string[] = [];
    const name = dto.admin.name.trim().replace(/\s+/g, ' ');
    const email = dto.admin.email.trim().toLowerCase();
    const phone = normalizeIndianMobile(dto.admin.phone);
    if (name.length < 2) problems.push('Your name must be at least 2 characters');
    if (!isValidEmail(email)) problems.push('Enter a valid email address');
    if (!phone) problems.push('Mobile number must be a 10-digit Indian mobile number');
    if (!PASSWORD_RULE.test(dto.admin.password ?? '')) problems.push(PASSWORD_MESSAGE);
    const checked = checkBusinessDetails(dto.business);
    if (!checked.ok) problems.push(...checked.problems);
    const verticals = [...new Set(dto.enabledVerticals)];
    const unknown = verticals.filter((v) => !isVerticalKey(v));
    if (unknown.length) problems.push(`Unknown business category: ${unknown.join(', ')}`);
    if (!verticals.length) problems.push('Choose at least one business category');
    if (problems.length) throw new BadRequestException(problems);
    const d = (checked as Extract<typeof checked, { ok: true }>).value;

    const proof = this.otp.readProof(dto.emailVerificationToken, 'ONBOARDING_EMAIL');
    if (proof.email !== email) throw new BadRequestException('The verified email does not match. Verify the email you entered.');
    const passwordHash = await bcrypt.hash(dto.admin.password, 10);
    const now = new Date();

    let admin: Admin;
    try {
      admin = await this.dataSource.transaction(async (m) => {
        await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [ONBOARDING_LOCK]);
        let s = await m.findOne(BusinessSettings, { where: { id: 1 }, lock: { mode: 'pessimistic_write' } });
        if (s?.registeredAt) throw new ConflictException(ALREADY_REGISTERED);
        if (await m.exists(Admin, { where: { email } })) throw new ConflictException('An account with this email already exists');
        if (await m.exists(Admin, { where: { phone: phone! } })) throw new ConflictException('This mobile number is already used by another account');
        if (!(await this.otp.consume(m, proof.otpId, now))) {
          throw new BadRequestException('This email verification was already used. Verify your email again.');
        }

        const created = await m.save(
          Admin,
          m.create(Admin, { name, email, phone, passwordHash, role: AdminRole.SUPER_ADMIN, warehouseId: null, isActive: true, emailVerifiedAt: now }),
        );
        await ensureGstRegistration(m, d, created.id);
        s ??= m.create(BusinessSettings, { id: 1, enabledVerticals: [], onboardingCompletedAt: null });
        Object.assign(s, {
          businessName: d.businessName,
          legalName: d.legalName,
          username: d.username,
          constitution: d.constitution,
          contactEmail: d.contactEmail ?? email,
          contactPhone: d.contactPhone ?? phone,
          registeredAddress: d.address,
          gstin: d.gstin,
          pan: d.pan,
          website: d.website,
          enabledVerticals: VERTICALS.map((v) => v.key).filter((k) => verticals.includes(k)),
          onboardingCompletedAt: now,
          registeredAt: now,
          registeredByAdminId: created.id,
          updatedByAdminId: created.id,
        });
        await m.save(BusinessSettings, s);
        return created;
      });
    } catch (err) {
      const msg = uniqueViolation(err);
      if (msg) throw new ConflictException(msg);
      throw err;
    }

    this.business.invalidate();
    this.logger.log(`Business "${d.businessName}" registered (username ${d.username}); Super Admin ${admin.id}`);
    await this.mail
      .send({
        to: email,
        subject: `${d.businessName} is registered`,
        text: `Hi ${name},\n\n${d.businessName} is registered. Sign in to the admin panel with ${email} and the password you chose.\n\nUsername: ${d.username}`,
        html: `<div style="font-family:system-ui,sans-serif;color:#0F172A;max-width:520px"><p>Hi ${escapeHtml(name)},</p><p><strong>${escapeHtml(d.businessName)}</strong> is registered. Sign in to the admin panel with <strong>${escapeHtml(email)}</strong> and the password you chose.</p><p>Business username: <strong>${d.username}</strong></p></div>`,
      })
      .catch(() => null);
    return { registered: true, email, username: d.username, businessName: d.businessName };
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
