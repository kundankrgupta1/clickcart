import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BusinessSettingsService } from './business-settings.service';
import { verticalForCategorySlug, VERTICAL_KEYS } from './verticals';

/** In-memory stand-ins for business_settings and categories. */
function setup(enabled: string[] = [...VERTICAL_KEYS]) {
  const row = { id: 1, enabledVerticals: enabled, onboardingCompletedAt: null as Date | null, updatedByAdminId: null as string | null, updatedAt: new Date() };
  const categories = [
    { id: 'c-cloth', name: 'Clothing', slug: 'clothing', vertical: 'fashion', isActive: true },
    { id: 'c-elec', name: 'Electronics', slug: 'electronics', vertical: 'electronics', isActive: true },
    { id: 'c-cos', name: 'Cosmetics', slug: 'cosmetics', vertical: 'beauty', isActive: true },
    { id: 'c-home', name: 'Home & Decor', slug: 'home-decor', vertical: 'home-decor', isActive: true },
    { id: 'c-books', name: 'Books', slug: 'books', vertical: 'books', isActive: true },
    { id: 'c-toys', name: 'Toys', slug: 'toys', vertical: null, isActive: false },
  ];
  const settingsRepo = {
    findOne: jest.fn(async () => row),
    save: jest.fn(async (r: typeof row) => Object.assign(row, r)),
    create: jest.fn((r: object) => r),
  };
  const categoryRepo = {
    find: jest.fn(async ({ where }: { where: { vertical: { _value: string[] }; isActive: boolean } }) =>
      categories.filter((c) => c.isActive === where.isActive && c.vertical && where.vertical._value.includes(c.vertical)),
    ),
    findOne: jest.fn(async ({ where }: { where: { id: string } }) => categories.find((c) => c.id === where.id) ?? null),
    query: jest.fn(async () =>
      categories.filter((c) => c.vertical).map((c) => ({ vertical: c.vertical, id: c.id, name: c.name, slug: c.slug, products: 10, active_products: 8 })),
    ),
  };
  const svc = new BusinessSettingsService(settingsRepo as never, categoryRepo as never);
  return { svc, row, settingsRepo };
}

describe('business verticals (FR-BIZ-001)', () => {
  it('maps the five root categories, and nothing else, to verticals', () => {
    expect(['clothing', 'electronics', 'cosmetics', 'home-decor', 'books'].map(verticalForCategorySlug)).toEqual([
      'fashion',
      'electronics',
      'beauty',
      'home-decor',
      'books',
    ]);
    expect(verticalForCategorySlug('toys')).toBeNull();
  });

  it('with every vertical on, all five categories are visible and retired ones are not', async () => {
    const { svc } = setup();
    expect((await svc.enabledCategoryIds()).sort()).toEqual(['c-books', 'c-cloth', 'c-cos', 'c-elec', 'c-home']);
    expect(await svc.isCategoryEnabled('c-toys')).toBe(false);
    expect((await svc.publicVerticals()).map((v) => v.key)).toEqual(['fashion', 'electronics', 'beauty', 'home-decor', 'books']);
  });

  it('a switched-off vertical hides its products from shoppers and from catalogue management', async () => {
    const { svc } = setup(['fashion', 'books']);
    expect(await svc.isCategoryEnabled('c-elec')).toBe(false);
    await expect(svc.assertProductVisible({ categoryId: 'c-elec' })).rejects.toThrow(NotFoundException);
    await expect(svc.assertProductVisible({ categoryId: 'c-cloth' })).resolves.toBeUndefined();
    await expect(svc.assertCategoryManageable('c-elec')).rejects.toThrow(/switched off/);
    await expect(svc.assertCategoryManageable('c-toys')).rejects.toThrow(/not part of an enabled business vertical/);
    expect((await svc.publicVerticals()).map((v) => v.name)).toEqual(['Fashion & Clothing', 'Books']);
  });

  it('saves in display order, records who and when onboarding finished, and refreshes at once', async () => {
    const { svc, row } = setup();
    await svc.enabledCategoryIds(); // fill the cache
    const view = await svc.update('admin-1', ['books', 'electronics', 'books'], true);
    expect(row.enabledVerticals).toEqual(['electronics', 'books']);
    expect(row.updatedByAdminId).toBe('admin-1');
    expect(row.onboardingCompletedAt).toBeInstanceOf(Date);
    expect(view.verticals.filter((v) => v.enabled).map((v) => v.key)).toEqual(['electronics', 'books']);
    expect((await svc.enabledCategoryIds()).sort()).toEqual(['c-books', 'c-elec']);
  });

  it('keeps the first onboarding time when saved again from settings', async () => {
    const { svc, row } = setup();
    await svc.update('a', ['fashion'], true);
    const first = row.onboardingCompletedAt;
    await svc.update('a', ['fashion', 'beauty'], true);
    expect(row.onboardingCompletedAt).toBe(first);
  });

  it('refuses an empty choice and unknown keys, and changes nothing', async () => {
    const { svc, row, settingsRepo } = setup();
    await expect(svc.update('a', [], false)).rejects.toThrow(BadRequestException);
    await expect(svc.update('a', ['fashion', 'toys'], false)).rejects.toThrow(/Unknown business vertical: toys/);
    expect(settingsRepo.save).not.toHaveBeenCalled();
    expect(row.enabledVerticals).toEqual([...VERTICAL_KEYS]);
  });
});
