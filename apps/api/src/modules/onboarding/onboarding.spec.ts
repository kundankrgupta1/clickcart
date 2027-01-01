import { BadRequestException } from '@nestjs/common';
import { ALREADY_REGISTERED, OnboardingService } from './onboarding.service';
import { RateLimiterService } from '../verification/rate-limiter.service';

function setup(opts: { registeredAt?: Date | null; setupToken?: string } = {}) {
  const settings = { id: 1, registeredAt: opts.registeredAt ?? null, businessName: 'Khushbu Enterprises' };
  const dataSource = {
    getRepository: () => ({
      findOne: async () => settings,
      exist: async () => false,
    }),
    transaction: jest.fn(),
  };
  const config = { get: (k: string) => (k === 'SETUP_TOKEN' ? opts.setupToken : undefined) };
  const otp = { issue: jest.fn(async () => ({ sent: true })), verify: jest.fn(), readProof: jest.fn(), consume: jest.fn() };
  const mail = { mode: 'log', send: jest.fn() };
  const svc = new OnboardingService(
    dataSource as never,
    { invalidate: jest.fn() } as never,
    otp as never,
    mail as never,
    new RateLimiterService(),
    config as never,
  );
  return { svc, otp, dataSource, settings };
}

const dto = () => ({
  admin: { name: 'Manish Kumar', email: 'owner@example.in', phone: '9876543210', password: 'Secret123' },
  emailVerificationToken: 'x',
  business: {
    businessName: 'Khushbu Enterprises',
    username: 'khushbu-enterprises',
    address: { line1: 'Nai Bazar, Manjha', city: 'Gopalganj', state: 'Bihar', pincode: '841427' },
  },
  enabledVerticals: ['fashion'],
});

describe('OnboardingService', () => {
  it('reports an open installation with the categories to choose from', async () => {
    const s = await setup().svc.status();
    expect(s).toMatchObject({ registered: false, businessName: null, setupTokenRequired: false });
    expect(s.verticals.map((v) => v.key)).toEqual(['fashion', 'electronics', 'beauty', 'home-decor', 'books']);
  });

  it('is closed once a business is registered, for every step', async () => {
    const { svc, otp, dataSource } = setup({ registeredAt: new Date() });
    expect(await svc.status()).toMatchObject({ registered: true, businessName: 'Khushbu Enterprises', verticals: [] });
    await expect(svc.sendEmailOtp('a@b.in', '1.1.1.1')).rejects.toMatchObject({ status: 409, message: ALREADY_REGISTERED });
    await expect(svc.verifyEmailOtp('a@b.in', '123456', '1.1.1.1')).rejects.toMatchObject({ status: 409 });
    await expect(svc.complete(dto() as never, '1.1.1.1')).rejects.toMatchObject({ status: 409 });
    expect(otp.issue).not.toHaveBeenCalled();
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('asks for the setup key when one is configured', async () => {
    const { svc, otp } = setup({ setupToken: 'open-sesame' });
    expect((await svc.status()).setupTokenRequired).toBe(true);
    await expect(svc.sendEmailOtp('a@b.in', '1.1.1.1')).rejects.toMatchObject({ status: 403 });
    await expect(svc.sendEmailOtp('a@b.in', '1.1.1.1', 'wrong')).rejects.toMatchObject({ status: 403 });
    await expect(svc.sendEmailOtp('a@b.in', '1.1.1.1', 'open-sesame')).resolves.toEqual({ sent: true });
    expect(otp.issue).toHaveBeenCalledTimes(1);
  });

  it('returns every problem at once before touching the database', async () => {
    const { svc, dataSource } = setup();
    const bad = dto();
    bad.admin.phone = '123';
    bad.admin.password = 'short';
    bad.business.username = 'admin';
    bad.enabledVerticals = ['toys'];
    try {
      await svc.complete(bad as never, '1.1.1.1');
      fail('expected 400');
    } catch (e) {
      expect(e).toBeInstanceOf(BadRequestException);
      const msgs = (e as BadRequestException).getResponse() as { message: string[] };
      expect(msgs.message).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/Mobile number/),
          expect.stringMatching(/Password/),
          expect.stringMatching(/reserved/),
          expect.stringMatching(/Unknown business category: toys/),
        ]),
      );
    }
    expect(dataSource.transaction).not.toHaveBeenCalled();
  });

  it('refuses a verification made for another email', async () => {
    const { svc, otp } = setup();
    otp.readProof.mockReturnValue({ email: 'someone@else.in', otpId: 'o1' });
    await expect(svc.complete(dto() as never, '1.1.1.1')).rejects.toThrow(/does not match/);
  });

  it('suggests a username and checks one', async () => {
    const { svc } = setup();
    await expect(svc.usernameSuggestion('Khushbu Enterprises')).resolves.toEqual({ username: 'khushbu-enterprises' });
    await expect(svc.usernameCheck('Admin')).resolves.toMatchObject({ available: false, problem: expect.stringMatching(/reserved/) });
    await expect(svc.usernameCheck('my-shop')).resolves.toMatchObject({ available: true, problem: null });
  });
});
