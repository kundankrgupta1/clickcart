import { HttpException } from '@nestjs/common';
import { AuthOtp } from '../../database/entities';
import {
  isValidEmail,
  normalizeIndianMobile,
  PASSWORD_RULE,
  suggestUsername,
  usernameBase,
  usernameProblem,
} from './identity-rules';
import { OtpService } from './otp.service';
import { RateLimiterService } from './rate-limiter.service';
import { checkBusinessDetails } from '../business/business-profile.rules';

describe('identity rules', () => {
  it('normalises Indian mobiles however they are typed', () => {
    expect(normalizeIndianMobile('98765 43210')).toBe('+919876543210');
    expect(normalizeIndianMobile('+91-98765-43210')).toBe('+919876543210');
    expect(normalizeIndianMobile('09876543210')).toBe('+919876543210');
    expect(normalizeIndianMobile('919876543210')).toBe('+919876543210');
    expect(normalizeIndianMobile('5876543210')).toBeNull();
    expect(normalizeIndianMobile('98765')).toBeNull();
    expect(normalizeIndianMobile('')).toBeNull();
  });

  it('applies the password rule', () => {
    expect(PASSWORD_RULE.test('abcdefg1')).toBe(true);
    expect(PASSWORD_RULE.test('abcdefgh')).toBe(false);
    expect(PASSWORD_RULE.test('12345678')).toBe(false);
    expect(PASSWORD_RULE.test('ab1')).toBe(false);
  });

  it('builds and checks usernames', () => {
    expect(usernameBase('Khushbu Enterprises')).toBe('khushbu-enterprises');
    expect(usernameBase('Café & Co.')).toBe('cafe-and-co');
    expect(usernameBase('A')).toBe('a-store');
    expect(usernameBase('!!!')).toBe('my-store');
    expect(usernameBase('x'.repeat(60))).toHaveLength(40);
    expect(usernameProblem('admin')).toMatch(/reserved/);
    expect(usernameProblem('-bad')).not.toBeNull();
    expect(usernameProblem('good-name')).toBeNull();
  });

  it('suggests the first free username', async () => {
    const taken = new Set(['khushbu-enterprises', 'khushbu-enterprises-2']);
    await expect(suggestUsername('Khushbu Enterprises', async (u) => taken.has(u))).resolves.toBe('khushbu-enterprises-3');
    // A reserved base moves on to a numbered one.
    await expect(suggestUsername('Admin', async () => false)).resolves.toBe('admin-2');
  });

  it('checks emails', () => {
    expect(isValidEmail('a@b.in')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@c.in')).toBe(false);
  });
});

describe('business details', () => {
  const good = {
    businessName: 'Khushbu Enterprises',
    username: 'khushbu-enterprises',
    constitution: 'Proprietorship',
    address: { line1: 'Nai Bazar, Manjha', city: 'Gopalganj', state: 'Bihar', pincode: '841427' },
  };

  it('accepts a complete business and fills defaults', () => {
    const r = checkBusinessDetails({ ...good, gstin: '10KAKPK7555Q1ZX', website: 'example.in', contactPhone: '9876543210' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.legalName).toBe('Khushbu Enterprises');
    expect(r.value.address.stateCode).toBe('10');
    expect(r.value.pan).toBe('KAKPK7555Q');
    expect(r.value.website).toBe('https://example.in');
    expect(r.value.contactPhone).toBe('+919876543210');
  });

  it('refuses a GSTIN from another state than the address', () => {
    const r = checkBusinessDetails({ ...good, gstin: '10KAKPK7555Q1ZX', address: { ...good.address, state: 'Delhi' } });
    expect(r.ok).toBe(false);
  });

  it('lists every problem at once', () => {
    const r = checkBusinessDetails({ businessName: 'K', username: 'admin', address: { line1: '', city: '', state: 'Nowhere', pincode: '0123' } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems.length).toBeGreaterThanOrEqual(5);
  });
});

describe('RateLimiterService', () => {
  it('allows up to the limit in a window, then 429 with retryAfter, then resets', () => {
    const l = new RateLimiterService();
    const t0 = 1_000_000;
    for (let i = 0; i < 3; i++) l.hit('k', 3, 60_000, undefined, t0 + i);
    try {
      l.hit('k', 3, 60_000, 'slow down', t0 + 10);
      fail('expected 429');
    } catch (e) {
      expect((e as HttpException).getStatus()).toBe(429);
      expect((e as HttpException).getResponse()).toMatchObject({ message: 'slow down' });
    }
    expect(() => l.hit('k', 3, 60_000, undefined, t0 + 60_001)).not.toThrow();
    l.reset('k');
    expect(() => l.hit('k', 1, 60_000, undefined, t0 + 60_002)).not.toThrow();
  });
});

/** An in-memory auth_otps table behind the few DataSource calls OtpService makes. */
function otpSetup(mailFails = false) {
  const rows: AuthOtp[] = [];
  const isNull = (v: unknown) => (v as { _type?: string })?._type === 'isNull';
  const matches = (r: AuthOtp, where: Record<string, unknown>) =>
    Object.entries(where).every(([k, v]) => {
      const cur = (r as unknown as Record<string, unknown>)[k];
      if (isNull(v)) return cur === null || cur === undefined;
      if ((v as { _type?: string })?._type === 'moreThan') return (cur as Date) > (v as { _value: Date })._value;
      return cur === v;
    });
  const newest = (list: AuthOtp[]) => [...list].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const m = {
    update: async (_e: unknown, where: Record<string, unknown>, set: Partial<AuthOtp>) => {
      rows.filter((r) => matches(r, where)).forEach((r) => Object.assign(r, set));
    },
    insert: async (_e: unknown, row: Partial<AuthOtp>) => {
      rows.push({ attempts: 0, verifiedAt: null, consumedAt: null, ...row } as AuthOtp);
    },
    findOne: async (_e: unknown, opts: { where: Record<string, unknown> }) => newest(rows.filter((r) => matches(r, opts.where)))[0] ?? null,
    save: async (_e: unknown, row: AuthOtp) => row,
    createQueryBuilder: () => {
      let set: Partial<AuthOtp> = {};
      let id = '';
      const qb = {
        update: () => qb,
        set: (s: Partial<AuthOtp>) => ((set = s), qb),
        where: (_sql: string, p: { id: string }) => ((id = p.id), qb),
        execute: async () => {
          const r = rows.find((x) => x.id === id && !x.consumedAt && x.verifiedAt);
          if (r) Object.assign(r, set);
          return { affected: r ? 1 : 0 };
        },
      };
      return qb;
    },
  };
  const dataSource = {
    getRepository: () => ({
      find: async (opts: { where: Record<string, unknown> }) => newest(rows.filter((r) => matches(r, opts.where))),
      delete: async ({ id }: { id: string }) => {
        const i = rows.findIndex((r) => r.id === id);
        if (i >= 0) rows.splice(i, 1);
      },
    }),
    transaction: async (cb: (mm: typeof m) => unknown) => cb(m),
  };
  const sent: string[] = [];
  const mail = {
    mode: 'log',
    send: jest.fn(async (msg: { text: string }) => {
      if (mailFails) throw new Error('mail down');
      sent.push(msg.text);
      return { via: 'log' };
    }),
  };
  const config = { get: (k: string) => ({ JWT_SECRET: 'unit-test-secret' } as Record<string, string>)[k] };
  const svc = new OtpService(dataSource as never, mail as never, config as never);
  const lastCode = () => /Your code: (\d{6})/.exec(sent[sent.length - 1])![1];
  return { svc, rows, m, lastCode, mail };
}

describe('OtpService', () => {
  const email = 'Owner@Example.in';
  const t0 = new Date('2027-01-01T10:00:00Z');
  const at = (sec: number) => new Date(t0.getTime() + sec * 1000);

  it('issues a hashed code, verifies it once and gives a proof that can be read and used up', async () => {
    const { svc, rows, m, lastCode } = otpSetup();
    const r = await svc.issue({ purpose: 'PASSWORD_RESET', email, adminId: 'a1', now: t0 });
    expect(r).toMatchObject({ sent: true, expiresInSeconds: 600, resendAfterSeconds: 60 });
    expect(rows[0].email).toBe('owner@example.in');
    expect(rows[0].codeHash).not.toContain(lastCode());

    const v = await svc.verify({ purpose: 'PASSWORD_RESET', email, code: lastCode(), now: at(30) });
    const proof = svc.readProof(v.proof, 'PASSWORD_RESET', at(31).getTime());
    expect(proof).toMatchObject({ email: 'owner@example.in', adminId: 'a1', otpId: rows[0].id });
    // Wrong purpose, tampering and expiry are refused.
    expect(() => svc.readProof(v.proof, 'ONBOARDING_EMAIL', at(31).getTime())).toThrow();
    expect(() => svc.readProof(v.proof + 'x', 'PASSWORD_RESET', at(31).getTime())).toThrow();
    expect(() => svc.readProof(v.proof, 'PASSWORD_RESET', at(16 * 60).getTime())).toThrow();

    await expect(svc.consume(m as never, proof.otpId)).resolves.toBe(true);
    await expect(svc.consume(m as never, proof.otpId)).resolves.toBe(false);
    await expect(svc.verify({ purpose: 'PASSWORD_RESET', email, code: lastCode(), now: at(40) })).rejects.toThrow(/incorrect or has expired/);
  });

  it('enforces the 60-second cool-down and 5 codes an hour', async () => {
    const { svc } = otpSetup();
    await svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: t0 });
    await expect(svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: at(30) })).rejects.toMatchObject({ status: 429 });
    for (let i = 1; i < 5; i++) await svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: at(61 * i) });
    await expect(svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: at(61 * 5) })).rejects.toThrow(/Too many codes/);
    // Another purpose has its own count.
    await expect(svc.issue({ purpose: 'PASSWORD_RESET', email, now: at(61 * 5) })).resolves.toMatchObject({ sent: true });
  });

  it('only the newest code works', async () => {
    const { svc, lastCode } = otpSetup();
    await svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: t0 });
    const first = lastCode();
    await svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: at(61) });
    const second = lastCode();
    if (first !== second) {
      await expect(svc.verify({ purpose: 'ONBOARDING_EMAIL', email, code: first, now: at(70) })).rejects.toThrow();
    }
    await expect(svc.verify({ purpose: 'ONBOARDING_EMAIL', email, code: second, now: at(70) })).resolves.toHaveProperty('proof');
  });

  it('expires after 10 minutes', async () => {
    const { svc, lastCode } = otpSetup();
    await svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: t0 });
    await expect(svc.verify({ purpose: 'ONBOARDING_EMAIL', email, code: lastCode(), now: at(601) })).rejects.toThrow(/expired/);
  });

  it('counts wrong tries and burns the code on the fifth', async () => {
    const { svc, rows, lastCode } = otpSetup();
    await svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: t0 });
    const wrong = lastCode() === '000000' ? '111111' : '000000';
    for (let i = 1; i <= 4; i++) {
      await expect(svc.verify({ purpose: 'ONBOARDING_EMAIL', email, code: wrong, now: at(i) })).rejects.toThrow(`${5 - i} attempt`);
    }
    await expect(svc.verify({ purpose: 'ONBOARDING_EMAIL', email, code: wrong, now: at(5) })).rejects.toThrow(/Too many wrong codes/);
    expect(rows[0].consumedAt).not.toBeNull();
    await expect(svc.verify({ purpose: 'ONBOARDING_EMAIL', email, code: lastCode(), now: at(6) })).rejects.toThrow();
  });

  it('a code for one account cannot be used for another', async () => {
    const { svc, lastCode } = otpSetup();
    await svc.issue({ purpose: 'EMAIL_CHANGE', email, adminId: 'a1', now: t0 });
    await expect(svc.verify({ purpose: 'EMAIL_CHANGE', email, code: lastCode(), adminId: 'a2', now: at(5) })).rejects.toThrow();
  });

  it('drops the code when the email cannot be sent', async () => {
    const { svc, rows } = otpSetup(true);
    await expect(svc.issue({ purpose: 'ONBOARDING_EMAIL', email, now: t0 })).rejects.toThrow('mail down');
    expect(rows).toHaveLength(0);
  });
});
