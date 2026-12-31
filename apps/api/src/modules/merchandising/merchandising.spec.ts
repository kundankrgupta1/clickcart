import { PublishStatus, SectionLayout, StorefrontSection } from '../../database/entities';
import { CollectionsService, isLiveNow, slugify } from './collections.service';
import { checkPreviewToken, createPreviewToken } from './preview-token';
import { StorefrontService } from './storefront.service';

const storefront = () => new StorefrontService(null as never, null as never, null as never, null as never, null as never, null as never, null as never);
const collections = () => new CollectionsService(null as never, null as never, null as never, null as never);

const section = (layout: SectionLayout, config: object, extra: Partial<StorefrontSection> = {}) =>
  ({ id: 's1', layout, title: 'T', subtitle: null, config, isActive: true, startsAt: null, endsAt: null, isSponsored: false, sponsorName: null, ...extra }) as StorefrontSection;
const ctx = { now: new Date(), previewing: false, enabled: ['c1'], categories: [], scope: null, pageId: null, depth: 0 };

describe('merchandising: schedule and addresses', () => {
  const now = new Date('2026-12-30T12:00:00Z');
  it('is live only when published and inside its dates', () => {
    const base = { status: PublishStatus.PUBLISHED, startsAt: null, endsAt: null };
    expect(isLiveNow(base, now)).toBe(true);
    expect(isLiveNow({ ...base, status: PublishStatus.DRAFT }, now)).toBe(false);
    expect(isLiveNow({ ...base, startsAt: new Date('2026-12-31') }, now)).toBe(false);
    expect(isLiveNow({ ...base, endsAt: new Date('2026-12-30T11:59:59Z') }, now)).toBe(false); // expired campaigns stop
  });

  it('makes web addresses from names', () => {
    expect(slugify('Holi Special 2027!')).toBe('holi-special-2027');
    expect(slugify('  Under ₹999 ')).toBe('under-999');
  });
});

describe('merchandising: preview links', () => {
  it('opens only the page it was made for, and only for 30 minutes', () => {
    const t0 = Date.now();
    const { token } = createPreviewToken('page', 'p1', t0);
    expect(checkPreviewToken(token, 'page', 'p1', t0 + 60_000)).toBe(true);
    expect(checkPreviewToken(token, 'page', 'p2', t0)).toBe(false);
    expect(checkPreviewToken(token, 'collection', 'p1', t0)).toBe(false);
    expect(checkPreviewToken(token, 'page', 'p1', t0 + 31 * 60_000)).toBe(false);
  });

  it('rejects tampered or missing tokens', () => {
    const { token } = createPreviewToken('page', 'p1');
    const [payload] = token.split('.');
    const forged = Buffer.from('page:p1:9999999999999').toString('base64url');
    expect(checkPreviewToken(`${forged}.${token.split('.')[1]}`, 'page', 'p1')).toBe(false);
    expect(checkPreviewToken(`${payload}.x`, 'page', 'p1')).toBe(false);
    expect(checkPreviewToken(undefined, 'page', 'p1')).toBe(false);
  });
});

describe('merchandising: automatic collection rules', () => {
  it('keeps known conditions only and defaults the order', () => {
    const problems: string[] = [];
    const r = collections().cleanRule(
      { brands: ['Levi’s', '', 'Levi’s'], maxPriceCents: 99900, newWithinDays: 0, attributes: { season: ['Winter'], 'bad key': ['x'] }, sort: 'NOPE' as never, extra: 1 } as never,
      problems,
    );
    expect(problems).toEqual([]);
    expect(r).toEqual({ brands: ['Levi’s'], maxPriceCents: 99900, attributes: { season: ['Winter'] }, sort: 'FEATURED' });
  });

  it('reports impossible price ranges and negative numbers', () => {
    const problems: string[] = [];
    collections().cleanRule({ minPriceCents: 500, maxPriceCents: 100, newWithinDays: -3 }, problems);
    expect(problems.join('\n')).toMatch(/newWithinDays must be a positive number/);
    expect(problems.join('\n')).toMatch(/lowest price cannot be above the highest/);
  });
});

describe('storefront: section settings', () => {
  it('keeps only the chosen layout\'s settings', () => {
    const cfg = storefront().cleanConfig(SectionLayout.PRODUCT_GRID, {
      collectionId: '11111111-1111-4111-8111-111111111111',
      items: [{ imageUrl: 'x' }],
      brand: 'X',
      limit: 500,
    });
    expect(cfg).toEqual({ collectionId: '11111111-1111-4111-8111-111111111111', limit: 60 });
  });

  it('asks for what each layout needs', () => {
    const p: string[] = [];
    storefront().cleanConfig(SectionLayout.PRODUCT_CAROUSEL, {}, p);
    storefront().cleanConfig(SectionLayout.COLLECTION_CARDS, {}, p);
    storefront().cleanConfig(SectionLayout.BRAND_SPOTLIGHT, {}, p);
    storefront().cleanConfig(SectionLayout.PROMO_CARDS_2, { items: [{ title: 'no image' } as never] }, p);
    expect(p).toEqual(['Choose a collection or pick products', 'Choose at least one collection', 'Choose a brand', 'Banner 1: upload an image']);
  });

  it('checks banner destinations', () => {
    const p: string[] = [];
    const cfg = storefront().cleanConfig(
      SectionLayout.HERO_SLIDER,
      {
        items: [
          { imageUrl: 'a.jpg', link: { type: 'COLLECTION', slug: 'wedding' } },
          { imageUrl: 'b.jpg', link: { type: 'VERTICAL', key: 'toys' } as never },
          { imageUrl: 'c.jpg', link: { type: 'LISTING', category: 'clothing', maxPrice: '999' } as never },
        ],
      },
      p,
    );
    expect(p).toEqual(['Banner 2: choose a business vertical']);
    expect(cfg.items?.map((i) => i.link)).toEqual([{ type: 'COLLECTION', slug: 'wedding' }, undefined, { type: 'LISTING', category: 'clothing', maxPrice: 999 }]);
  });
});

describe('storefront: conditional rendering', () => {
  it('drops banners whose destination is missing or empty, and the section when none remain', async () => {
    const svc = storefront();
    jest.spyOn(svc, 'resolveLink').mockImplementation(async (l) => (l.type === 'COLLECTION' && l.slug === 'ok' ? '/collections/ok' : null));
    const items = [
      { imageUrl: 'a.jpg', title: 'Good', link: { type: 'COLLECTION' as const, slug: 'ok' } },
      { imageUrl: 'b.jpg', title: 'Expired campaign', link: { type: 'CAMPAIGN' as const, slug: 'old' } },
      { imageUrl: 'c.jpg', title: 'No link' },
    ];
    const r = await svc.resolveSection(section(SectionLayout.PROMO_CARDS_3, { items }), ctx as never);
    expect(r?.banners?.map((b) => [b.title, b.href])).toEqual([
      ['Good', '/collections/ok'],
      ['No link', null],
    ]);
    const none = await svc.resolveSection(section(SectionLayout.FULL_BANNER, { items: [items[1]] }), ctx as never);
    expect(none).toBeNull();
  });

  it('labels sponsored sections with the sponsor', async () => {
    const svc = storefront();
    const r = await svc.resolveSection(
      section(SectionLayout.FULL_BANNER, { items: [{ imageUrl: 'a.jpg' }] }, { isSponsored: true, sponsorName: 'Acme' }),
      ctx as never,
    );
    expect(r?.sponsor).toEqual({ label: 'Sponsored · Acme' });
  });

  it('shows no product section without products, and no brand spotlight without a brand', async () => {
    const svc = storefront();
    expect(await svc.resolveSection(section(SectionLayout.PRODUCT_GRID, {}), ctx as never)).toBeNull();
    expect(await svc.resolveSection(section(SectionLayout.BRAND_SPOTLIGHT, {}), ctx as never)).toBeNull();
    expect(await svc.resolveSection(section(SectionLayout.COLLECTION_CARDS, { collectionIds: [] }), ctx as never)).toBeNull();
  });

});
