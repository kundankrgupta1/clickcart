import { BadRequestException, HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { DataSource, EntityManager, IsNull, MoreThan } from 'typeorm';
import { AuthOtp, OtpPurpose } from '../../database/entities';
import { jwtSecret } from '../auth/jwt.strategy';
import { MailService } from './mail.service';

export const OTP_TTL_MINUTES = 10;
export const OTP_RESEND_SECONDS = 60;
export const OTP_MAX_PER_HOUR = 5;
export const OTP_MAX_ATTEMPTS = 5;
/** After the right code, how long the next step (finish onboarding, set the password) stays open. */
export const OTP_PROOF_MINUTES = { ONBOARDING_EMAIL: 30, PASSWORD_RESET: 15, EMAIL_CHANGE: 15 } as const;

const COPY: Record<OtpPurpose, { subject: string; lead: string }> = {
  ONBOARDING_EMAIL: { subject: 'Verify your email to register your business', lead: 'Use this code to verify your email address and continue registering your business.' },
  PASSWORD_RESET: { subject: 'Your password reset code', lead: 'Use this code to reset the password of your admin account. If you did not ask for this, ignore this email: your password stays the same.' },
  EMAIL_CHANGE: { subject: 'Confirm your new email address', lead: 'Use this code to confirm this address as the new sign-in email of your admin account.' },
};

export interface OtpProof {
  purpose: OtpPurpose;
  otpId: string;
  email: string;
  adminId: string | null;
  exp: number;
}

const b64 = (s: string | Buffer) => Buffer.from(s).toString('base64url');

/**
 * Email one-time codes (FR-AUTH-002). Six digits, valid 10 minutes, one new code per minute and at
 * most five per hour per address and purpose, five wrong tries per code. A new code cancels the
 * previous one; a used code can never be used again. Codes are stored only as an HMAC.
 */
@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly secret: string;

  constructor(
    private readonly dataSource: DataSource,
    private readonly mail: MailService,
    config: ConfigService,
  ) {
    this.secret = `${jwtSecret(config)}:otp`;
  }

  private hash(id: string, code: string) {
    return createHmac('sha256', this.secret).update(`${id}:${code}`).digest('hex');
  }

  /** Sends a new code. Returns when another can be asked for; never returns the code. */
  async issue(opts: { purpose: OtpPurpose; email: string; adminId?: string | null; ip?: string | null; now?: Date }) {
    const email = opts.email.trim().toLowerCase();
    const now = opts.now ?? new Date();
    const repo = this.dataSource.getRepository(AuthOtp);
    const recent = await repo.find({
      where: { purpose: opts.purpose, email, createdAt: MoreThan(new Date(now.getTime() - 3_600_000)) },
      order: { createdAt: 'DESC' },
    });
    const last = recent[0];
    if (last && now.getTime() - last.createdAt.getTime() < OTP_RESEND_SECONDS * 1000) {
      const wait = Math.ceil((last.createdAt.getTime() + OTP_RESEND_SECONDS * 1000 - now.getTime()) / 1000);
      throw new HttpException({ message: `Please wait ${wait} seconds before asking for another code.`, retryAfterSeconds: wait }, HttpStatus.TOO_MANY_REQUESTS);
    }
    if (recent.length >= OTP_MAX_PER_HOUR) {
      const wait = Math.ceil((recent[recent.length - 1].createdAt.getTime() + 3_600_000 - now.getTime()) / 1000);
      throw new HttpException(
        { message: `Too many codes were sent to this address. Try again in ${Math.ceil(wait / 60)} minutes.`, retryAfterSeconds: wait },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const id = randomUUID();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.dataSource.transaction(async (m) => {
      // Only the newest code works.
      await m.update(AuthOtp, { purpose: opts.purpose, email, consumedAt: IsNull() }, { consumedAt: now });
      await m.insert(AuthOtp, {
        id,
        purpose: opts.purpose,
        email,
        adminId: opts.adminId ?? null,
        codeHash: this.hash(id, code),
        expiresAt: new Date(now.getTime() + OTP_TTL_MINUTES * 60_000),
        requestIp: opts.ip?.slice(0, 64) ?? null,
        createdAt: now,
      });
    });

    const copy = COPY[opts.purpose];
    try {
      const sent = await this.mail.send({
        to: email,
        subject: `${copy.subject}: ${code}`,
        text: `${copy.lead}\n\nYour code: ${code}\n\nIt expires in ${OTP_TTL_MINUTES} minutes. Never share this code with anyone.`,
        html: `<div style="font-family:system-ui,sans-serif;color:#0F172A;max-width:520px">
  <p>${copy.lead}</p>
  <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:20px 0">${code}</p>
  <p style="color:#475569">It expires in ${OTP_TTL_MINUTES} minutes. Never share this code with anyone, including our staff.</p>
</div>`,
      });
      return { sent: true, via: sent.via, expiresInSeconds: OTP_TTL_MINUTES * 60, resendAfterSeconds: OTP_RESEND_SECONDS };
    } catch (err) {
      // An undelivered code must not count against the limit or stay usable.
      await repo.delete({ id });
      throw err;
    }
  }

  /**
   * Checks a code against the newest live code for this address. Right: marks it verified and
   * returns a signed proof for the next step. Wrong: counts the try; the fifth burns the code.
   */
  async verify(opts: { purpose: OtpPurpose; email: string; code: string; adminId?: string | null; now?: Date }): Promise<{ proof: string; expiresInSeconds: number; otp: AuthOtp }> {
    const email = opts.email.trim().toLowerCase();
    const code = String(opts.code ?? '').trim();
    const now = opts.now ?? new Date();
    const wrong = 'That code is incorrect or has expired. Check the latest email or ask for a new code.';
    if (!/^\d{6}$/.test(code)) throw new BadRequestException('Enter the 6-digit code from the email.');

    // Wrong tries are saved, then the error is thrown after commit (a throw inside would roll the count back).
    const result = await this.dataSource.transaction(async (m): Promise<{ error: string } | { proof: string; expiresInSeconds: number; otp: AuthOtp }> => {
      const otp = await m.findOne(AuthOtp, {
        where: { purpose: opts.purpose, email, consumedAt: IsNull() },
        order: { createdAt: 'DESC' },
        lock: { mode: 'pessimistic_write' },
      });
      if (!otp || otp.expiresAt <= now || (opts.adminId !== undefined && otp.adminId !== opts.adminId)) {
        return { error: wrong };
      }
      const a = Buffer.from(this.hash(otp.id, code), 'hex');
      const b = Buffer.from(otp.codeHash, 'hex');
      if (a.length !== b.length || !timingSafeEqual(a, b)) {
        otp.attempts += 1;
        const left = OTP_MAX_ATTEMPTS - otp.attempts;
        if (left <= 0) otp.consumedAt = now;
        await m.save(AuthOtp, otp);
        return { error: left <= 0 ? 'Too many wrong codes. Ask for a new code.' : `${wrong} ${left} attempt${left === 1 ? '' : 's'} left.` };
      }
      if (!otp.verifiedAt) {
        otp.verifiedAt = now;
        await m.save(AuthOtp, otp);
      }
      const minutes = OTP_PROOF_MINUTES[opts.purpose];
      return { proof: this.sign({ purpose: opts.purpose, otpId: otp.id, email, adminId: otp.adminId, exp: now.getTime() + minutes * 60_000 }), expiresInSeconds: minutes * 60, otp };
    });
    if ('error' in result) throw new BadRequestException(result.error);
    return result;
  }

  /** Reads a proof from verify(). Throws 400 if forged, expired or for another purpose. */
  readProof(token: string, purpose: OtpPurpose, now = Date.now()): OtpProof {
    const bad = new BadRequestException(
      purpose === 'PASSWORD_RESET'
        ? 'This password reset has expired. Ask for a new code.'
        : 'This verification has expired. Please verify your email again.',
    );
    const [body, sig] = String(token ?? '').split('.');
    if (!body || !sig) throw bad;
    const expected = createHmac('sha256', this.secret).update(`proof:${body}`).digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw bad;
    let p: OtpProof;
    try {
      p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    } catch {
      throw bad;
    }
    if (p.purpose !== purpose || typeof p.exp !== 'number' || p.exp <= now) throw bad;
    return p;
  }

  /** Uses up a verified code inside the caller's transaction. False if it was already used or replaced. */
  async consume(m: EntityManager, otpId: string, now = new Date()): Promise<boolean> {
    const res = await m
      .createQueryBuilder()
      .update(AuthOtp)
      .set({ consumedAt: now })
      .where('id = :id AND consumed_at IS NULL AND verified_at IS NOT NULL', { id: otpId })
      .execute();
    return (res.affected ?? 0) === 1;
  }

  private sign(p: OtpProof) {
    const body = b64(JSON.stringify(p));
    return `${body}.${createHmac('sha256', this.secret).update(`proof:${body}`).digest('base64url')}`;
  }
}
