import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Not, Repository } from 'typeorm';
import {
  BannerItem,
  Category,
  Collection,
  LINK_TYPES,
  LinkTarget,
  Product,
  PublishStatus,
  SectionConfig,
  SectionLayout,
  StorefrontPage,
  StorefrontPageKind,
  StorefrontSection,
} from '../../database/entities';
import { BusinessSettingsService } from '../business/business-settings.service';
import { VERTICALS, isVerticalKey } from '../business/verticals';
import { HeroBannersService } from '../hero-banners/hero-banners.service';
import { CollectionCard, CollectionsService, isLiveNow, slugify } from './collections.service';
import { orderedByIds, takeProducts, applyRule, visibleProducts } from './product-pool';
import { checkPreviewToken, createPreviewToken } from './preview-token';
import { PageInput, SectionInput } from './merchandising.dto';

const BANNER_LAYOUTS = [SectionLayout.HERO_SLIDER, SectionLayout.FULL_BANNER, SectionLayout.PROMO_CARDS_2, SectionLayout.PROMO_CARDS_3];
const PRODUCT_LAYOUTS = [SectionLayout.PRODUCT_GRID, SectionLayout.PRODUCT_CAROUSEL];
/** Slugs a campaign cannot take: they are other storefront routes. */
const RESERVED = new Set(['home', 'products', 'collections', 'campaigns', 'cart', 'checkout', 'orders', 'profile', 'wishlist', 'auth', ...VERTICALS.map((v) => v.key)]);

export interface ResolvedBanner {
  imageUrl: string;
  title: string | null;
  subtitle: string | null;
  badge: string | null;
  href: string | null;
}

export interface ResolvedTile {
  name: string;
  href: string;
  imageUrl: string | null;
  productCount: number;
}

export interface ResolvedCampaignCard {
  title: string;
  summary: string | null;
  imageUrl: string | null;
  href: string;
}

/** What the storefront renders. A section is only present when it has content. */
export interface ResolvedSection {
  id: string;
  layout: SectionLayout;
  title: string | null;
  subtitle: string | null;
  sponsor: { label: string } | null;
  banners?: ResolvedBanner[];
  products?: Product[];
  tiles?: ResolvedTile[];
  collections?: CollectionCard[];
  brand?: { name: string; imageUrl: string | null; href: string };
  campaigns?: ResolvedCampaignCard[];
  viewAllHref?: string | null;
}

interface Ctx {
  now: Date;
  previewing: boolean;
  enabled: string[];
  categories: Category[];
  /** Vertical pages: only that vertical's category. */
  scope: string[] | null;
  pageId: string | null;
  depth: number;
}

/**
 * FR-STF-001: landing pages from predefined sections, resolved on the server so that a section
 * without eligible content, a banner whose destination is missing or empty, and anything
 * outside its dates simply does not appear.
 */
@Injectable()
export class StorefrontService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(StorefrontPage) private readonly pages: Repository<StorefrontPage>,
    @InjectRepository(StorefrontSection) private readonly sections: Repository<StorefrontSection>,
    @InjectRepository(Collection) private readonly collectionsRepo: Repository<Collection>,
    private readonly collections: CollectionsService,
    private readonly business: BusinessSettingsService,
    private readonly heroBanners: HeroBannersService,
  ) {}

  // ---------- public ----------

  async publicPage(slug: string, preview?: string) {
    const page = await this.pages.findOne({ where: { slug } });
    if (!page) throw new NotFoundException('Page not found');
    const previewing = checkPreviewToken(preview, 'page', page.id);
    if (!previewing && !isLiveNow(page)) throw new NotFoundException('Page not found');
    const ctx = await this.context(page, previewing);
    if (page.kind === StorefrontPageKind.VERTICAL && !ctx.scope?.length) throw new NotFoundException('Page not found');
    const sections = await this.resolveSections(page.id, ctx);
    if (!sections.length && !previewing) throw new NotFoundException('Page not found');
    return {
      page: { id: page.id, slug: page.slug, kind: page.kind, vertical: page.vertical, title: page.title, summary: page.summary, imageUrl: page.imageUrl },
      sections,
      preview: previewing,
    };
  }

  private async context(page: StorefrontPage | null, previewing: boolean, depth = 0): Promise<Ctx> {
    const enabled = await this.business.enabledCategoryIds();
    const categories = await this.ds.getRepository(Category).find({ relations: ['subcategories'], order: { displayOrder: 'ASC', subcategories: { displayOrder: 'ASC' } } });
    let scope: string[] | null = null;
    if (page?.kind === StorefrontPageKind.VERTICAL) {
      scope = categories.filter((c) => c.vertical === page.vertical && enabled.includes(c.id)).map((c) => c.id);
    }
    return { now: new Date(), previewing, enabled, categories, scope, pageId: page?.id ?? null, depth };
  }

  private sectionLive(s: StorefrontSection, ctx: Ctx) {
    if (!s.isActive) return false;
    if (ctx.previewing) return true;
    return (!s.startsAt || s.startsAt <= ctx.now) && (!s.endsAt || s.endsAt > ctx.now);
  }

  private async resolveSections(pageId: string, ctx: Ctx): Promise<ResolvedSection[]> {
    const rows = await this.sections.find({ where: { pageId }, order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    const out: ResolvedSection[] = [];
    for (const s of rows) {
      if (!this.sectionLive(s, ctx)) continue;
      const r = await this.resolveSection(s, ctx);
      if (r) out.push(r);
    }
    return out;
  }

  /** null = nothing to show. */
  async resolveSection(s: StorefrontSection, ctx: Ctx): Promise<ResolvedSection | null> {
    const base: ResolvedSection = {
      id: s.id,
      layout: s.layout,
      title: s.title,
      subtitle: s.subtitle,
      sponsor: s.isSponsored && s.sponsorName ? { label: `Sponsored · ${s.sponsorName}` } : null,
    };
    const c = s.config ?? {};
    switch (s.layout) {
      case SectionLayout.HERO_SLIDER:
      case SectionLayout.FULL_BANNER:
      case SectionLayout.PROMO_CARDS_2:
      case SectionLayout.PROMO_CARDS_3: {
        let banners: ResolvedBanner[] = [];
        if (s.layout === SectionLayout.HERO_SLIDER && c.useHeroBanners) {
          banners = (await this.heroBanners.findPublicActive()).map((b) => ({
            imageUrl: b.imageUrl,
            title: b.title,
            subtitle: b.subtitle,
            badge: b.badgeText,
            href: b.targetUrl,
          }));
        } else {
          for (const item of c.items ?? []) {
            if (!item.imageUrl) continue;
            const href = item.link ? await this.resolveLink(item.link, ctx) : null;
            if (item.link && !href) continue; // never show a banner that leads nowhere
            banners.push({ imageUrl: item.imageUrl, title: item.title ?? null, subtitle: item.subtitle ?? null, badge: item.badge ?? null, href });
          }
        }
        if (s.layout === SectionLayout.FULL_BANNER) banners = banners.slice(0, 1);
        return banners.length ? { ...base, banners } : null;
      }
      case SectionLayout.PRODUCT_GRID:
      case SectionLayout.PRODUCT_CAROUSEL: {
        const limit = Math.min(c.limit ?? 12, 60);
        let products: Product[] = [];
        let viewAllHref: string | null = null;
        if (c.collectionId) {
          const col = await this.collectionsRepo.findOne({ where: { id: c.collectionId } });
          if (col && (ctx.previewing || isLiveNow(col, ctx.now))) {
            products = await this.collections.resolveProducts(col, { scopeCategoryIds: ctx.scope, limit });
            if (isLiveNow(col, ctx.now)) viewAllHref = `/collections/${col.slug}`;
          }
        } else if (c.productIds?.length) {
          const ok = await visibleProducts(this.ds, ctx.enabled, ctx.scope)
            .andWhere('product.id IN (:...pick)', { pick: c.productIds })
            .select('product.id', 'id')
            .getRawMany<{ id: string }>();
          const keep = new Set(ok.map((r) => r.id));
          products = await orderedByIds(this.ds, c.productIds.filter((id) => keep.has(id)).slice(0, limit));
        }
        return products.length ? { ...base, products, viewAllHref } : null;
      }
      case SectionLayout.CATEGORY_TILES: {
        const tiles = await this.tiles(c, ctx);
        return tiles.length ? { ...base, tiles } : null;
      }
      case SectionLayout.COLLECTION_CARDS: {
        const cards: CollectionCard[] = [];
        for (const id of c.collectionIds ?? []) {
          const col = await this.collectionsRepo.findOne({ where: { id } });
          if (!col || !(ctx.previewing || isLiveNow(col, ctx.now))) continue;
          const card = await this.collections.card(col, ctx.scope);
          if (card) cards.push(card);
        }
        return cards.length ? { ...base, collections: cards } : null;
      }
      case SectionLayout.BRAND_SPOTLIGHT: {
        if (!c.brand) return null;
        const products = await takeProducts(
          applyRule(visibleProducts(this.ds, ctx.enabled, ctx.scope), { brands: [c.brand], sort: 'FEATURED' }),
          Math.min(c.limit ?? 8, 24),
        );
        if (!products.length) return null;
        const name = products[0].brand;
        return { ...base, products, brand: { name, imageUrl: c.imageUrl ?? null, href: `/products?brand=${encodeURIComponent(name)}` } };
      }
      case SectionLayout.CAMPAIGN_SHOWCASE: {
        const campaigns = await this.liveCampaignCards(c.campaignIds, ctx);
        return campaigns.length ? { ...base, campaigns } : null;
      }
      default:
        return null;
    }
  }

  private async tiles(c: SectionConfig, ctx: Ctx): Promise<ResolvedTile[]> {
    const enabledCats = ctx.categories.filter((x) => ctx.enabled.includes(x.id));
    const wanted: Array<{ name: string; href: string; categoryId: string; subcategoryId?: string; imageUrl: string | null }> = [];
    const chosen = (c.categoryIds?.length ?? 0) + (c.subcategoryIds?.length ?? 0) > 0;
    for (const cat of enabledCats) {
      if (ctx.scope && !ctx.scope.includes(cat.id) && !chosen) continue;
      const showCat = chosen ? c.categoryIds?.includes(cat.id) : !ctx.scope;
      if (showCat) {
        const key = cat.vertical && isVerticalKey(cat.vertical) ? cat.vertical : null;
        wanted.push({ name: cat.name, href: key ? `/${key}` : `/products?category=${cat.slug}`, categoryId: cat.id, imageUrl: cat.imageUrl });
      }
      for (const sub of cat.subcategories ?? []) {
        const showSub = chosen ? c.subcategoryIds?.includes(sub.id) : Boolean(ctx.scope?.includes(cat.id));
        if (showSub) {
          wanted.push({ name: sub.name, href: `/products?category=${cat.slug}&subcategory=${sub.slug}`, categoryId: cat.id, subcategoryId: sub.id, imageUrl: null });
        }
      }
    }
    const tiles: ResolvedTile[] = [];
    for (const w of wanted) {
      const qb = visibleProducts(this.ds, ctx.enabled, [w.categoryId]);
      if (w.subcategoryId) qb.andWhere('product.subcategoryId = :sub', { sub: w.subcategoryId });
      const count = await qb.getCount();
      if (!count) continue; // no tile for an empty department
      let imageUrl = w.imageUrl;
      if (!imageUrl) {
        const [top] = await takeProducts(applyRule(qb, { sort: 'FEATURED' }), 1);
        imageUrl = top?.images?.find((i) => i.isPrimary)?.url ?? top?.images?.[0]?.url ?? null;
      }
      tiles.push({ name: w.name, href: w.href, imageUrl, productCount: count });
    }
    return tiles;
  }

  /** Live campaigns that have at least one section that would show now. */
  private async liveCampaignCards(ids: string[] | undefined, ctx: Ctx): Promise<ResolvedCampaignCard[]> {
    if (ctx.depth > 1) return [];
    const where = ids?.length
      ? { id: In(ids), kind: StorefrontPageKind.CAMPAIGN }
      : { kind: StorefrontPageKind.CAMPAIGN, status: PublishStatus.PUBLISHED, ...(ctx.pageId ? { id: Not(ctx.pageId) } : {}) };
    const list = await this.pages.find({ where, order: { startsAt: 'DESC', createdAt: 'DESC' } });
    const cards: ResolvedCampaignCard[] = [];
    for (const p of list) {
      if (!(await this.campaignRenderable(p, ctx))) continue;
      cards.push({ title: p.title, summary: p.summary, imageUrl: p.imageUrl, href: `/campaigns/${p.slug}` });
    }
    return cards;
  }

  private async campaignRenderable(p: StorefrontPage, ctx: Ctx): Promise<boolean> {
    if (!isLiveNow(p, ctx.now) || ctx.depth > 1) return false;
    const inner = await this.context(p, false, ctx.depth + 1);
    const rows = await this.sections.find({ where: { pageId: p.id }, order: { sortOrder: 'ASC' } });
    for (const s of rows) {
      if (this.sectionLive(s, inner) && (await this.resolveSection(s, inner))) return true;
    }
    return false;
  }

  /** The address a link leads to, or null when the destination is missing, hidden or empty. */
  async resolveLink(link: LinkTarget, ctx: Ctx): Promise<string | null> {
    const enabledCat = (slug?: string) => ctx.categories.find((c) => c.slug === slug && ctx.enabled.includes(c.id)) ?? null;
    switch (link.type) {
      case 'CATEGORY': {
        const cat = enabledCat(link.slug);
        return cat ? `/products?category=${encodeURIComponent(cat.slug)}` : null;
      }
      case 'SUBCATEGORY': {
        const cat = enabledCat(link.categorySlug);
        const sub = cat?.subcategories?.find((s) => s.slug === link.slug);
        return cat && sub ? `/products?category=${encodeURIComponent(cat.slug)}&subcategory=${encodeURIComponent(sub.slug)}` : null;
      }
      case 'BRAND': {
        const n = await applyRule(visibleProducts(this.ds, ctx.enabled), { brands: [link.brand] }).getCount();
        return n ? `/products?brand=${encodeURIComponent(link.brand)}` : null;
      }
      case 'COLLECTION': {
        const card = await this.collections.liveCard({ slug: link.slug });
        return card?.href ?? null;
      }
      case 'LISTING': {
        const q = new URLSearchParams();
        if (link.category) {
          const cat = enabledCat(link.category);
          if (!cat) return null;
          q.set('category', cat.slug);
          if (link.subcategory) {
            if (!cat.subcategories?.some((s) => s.slug === link.subcategory)) return null;
            q.set('subcategory', link.subcategory);
          }
        }
        if (link.brand) q.set('brand', link.brand);
        if (link.maxPrice) q.set('maxPrice', String(link.maxPrice));
        return `/products${q.toString() ? `?${q.toString()}` : ''}`;
      }
      case 'PRODUCT': {
        const n = await visibleProducts(this.ds, ctx.enabled).andWhere('product.slug = :ps', { ps: link.slug }).getCount();
        return n ? `/products/${encodeURIComponent(link.slug)}` : null;
      }
      case 'CAMPAIGN': {
        const p = await this.pages.findOne({ where: { slug: link.slug, kind: StorefrontPageKind.CAMPAIGN } });
        return p && (await this.campaignRenderable(p, ctx)) ? `/campaigns/${p.slug}` : null;
      }
      case 'VERTICAL': {
        const ok = ctx.categories.some((c) => c.vertical === link.key && ctx.enabled.includes(c.id));
        return ok ? `/${link.key}` : null;
      }
      default:
        return null;
    }
  }

  // ---------- admin ----------

  /** HOME and one page per vertical always exist (created as drafts when missing). */
  private async ensureFixedPages() {
    const existing = await this.pages.find({ where: { kind: In([StorefrontPageKind.HOME, StorefrontPageKind.VERTICAL]) } });
    if (!existing.some((p) => p.kind === StorefrontPageKind.HOME)) {
      await this.pages.save(this.pages.create({ slug: 'home', kind: StorefrontPageKind.HOME, title: 'Homepage' }));
    }
    for (const v of VERTICALS) {
      if (!existing.some((p) => p.vertical === v.key)) {
        await this.pages.save(this.pages.create({ slug: v.key, kind: StorefrontPageKind.VERTICAL, vertical: v.key, title: v.name }));
      }
    }
  }

  async listPagesAdmin() {
    await this.ensureFixedPages();
    const rows = await this.pages.find({ order: { kind: 'ASC', createdAt: 'ASC' } });
    const counts = await this.sections
      .createQueryBuilder('s')
      .select('s.pageId', 'id')
      .addSelect('COUNT(*)::int', 'n')
      .groupBy('s.pageId')
      .getRawMany<{ id: string; n: number }>();
    const byId = new Map(counts.map((c) => [c.id, c.n]));
    const order = (p: StorefrontPage) => (p.kind === StorefrontPageKind.HOME ? 0 : p.kind === StorefrontPageKind.VERTICAL ? 1 + VERTICALS.findIndex((v) => v.key === p.vertical) : 10);
    return rows
      .sort((a, b) => order(a) - order(b))
      .map((p) => ({ ...p, sectionCount: byId.get(p.id) ?? 0, live: isLiveNow(p), path: this.pathFor(p) }));
  }

  private pathFor(p: StorefrontPage) {
    if (p.kind === StorefrontPageKind.HOME) return '/';
    if (p.kind === StorefrontPageKind.VERTICAL) return `/${p.vertical}`;
    return `/campaigns/${p.slug}`;
  }

  /** The page with each section's state: showing now, or why not. */
  async getPageAdmin(id: string) {
    const page = await this.pages.findOne({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');
    const rows = await this.sections.find({ where: { pageId: id }, order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    const ctx = await this.context(page, false);
    const sections = [];
    for (const s of rows) {
      let state: 'SHOWING' | 'OFF' | 'SCHEDULED' | 'ENDED' | 'NO_CONTENT' = 'SHOWING';
      if (!s.isActive) state = 'OFF';
      else if (s.startsAt && s.startsAt > ctx.now) state = 'SCHEDULED';
      else if (s.endsAt && s.endsAt <= ctx.now) state = 'ENDED';
      else if (!(await this.resolveSection(s, ctx))) state = 'NO_CONTENT';
      sections.push({ ...s, state });
    }
    return { ...page, live: isLiveNow(page), path: this.pathFor(page), sections };
  }

  private async cleanPage(dto: PageInput, page: StorefrontPage | null) {
    const problems: string[] = [];
    const title = dto.title?.trim();
    if (!title) problems.push('Give the page a title');
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt) problems.push('The end date must be after the start date');
    let slug = page?.slug;
    if (!page || page.kind === StorefrontPageKind.CAMPAIGN) {
      slug = (dto.slug?.trim() || slugify(title ?? '')).toLowerCase();
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) problems.push('Web address may use only lowercase letters, digits and dashes');
      else if (RESERVED.has(slug)) problems.push(`"${slug}" is used by another part of the store; choose another web address`);
      else {
        const clash = await this.pages.findOne({ where: { slug } });
        if (clash && clash.id !== page?.id) problems.push(`Another page already uses /campaigns/${slug}`);
      }
    }
    if (problems.length) throw new BadRequestException(problems);
    return {
      title: title!,
      slug: slug!,
      summary: dto.summary?.trim() || null,
      imageUrl: dto.imageUrl?.trim() || null,
      imageR2Key: dto.imageR2Key?.trim() || null,
      status: dto.status ?? page?.status ?? PublishStatus.DRAFT,
      startsAt,
      endsAt,
    };
  }

  async createCampaign(dto: PageInput) {
    const fields = await this.cleanPage(dto, null);
    const saved = await this.pages.save(this.pages.create({ ...fields, kind: StorefrontPageKind.CAMPAIGN }));
    return this.getPageAdmin(saved.id);
  }

  async updatePage(id: string, dto: PageInput) {
    const page = await this.pages.findOne({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');
    const fields = await this.cleanPage(dto, page);
    if (page.kind !== StorefrontPageKind.CAMPAIGN) {
      fields.startsAt = null;
      fields.endsAt = null;
    }
    await this.pages.update(id, fields);
    return this.getPageAdmin(id);
  }

  async deleteCampaign(id: string) {
    const page = await this.pages.findOne({ where: { id } });
    if (!page) throw new NotFoundException('Page not found');
    if (page.kind !== StorefrontPageKind.CAMPAIGN) throw new BadRequestException('Only campaign pages can be deleted; unpublish this page instead');
    await this.pages.delete(id); // its sections go with it; products and collections are untouched
    return { deleted: true };
  }

  cleanLink(link: unknown, problems: string[], at: string): LinkTarget | undefined {
    if (!link || typeof link !== 'object') return undefined;
    const l = link as Record<string, unknown>;
    const str = (k: string) => (typeof l[k] === 'string' && (l[k] as string).trim() ? (l[k] as string).trim() : undefined);
    if (!LINK_TYPES.includes(l.type as never)) {
      problems.push(`${at}: choose where it leads`);
      return undefined;
    }
    const need = (...keys: string[]) => {
      const missing = keys.filter((k) => !str(k));
      if (missing.length) problems.push(`${at}: choose the ${String(l.type).toLowerCase()} it leads to`);
      return !missing.length;
    };
    switch (l.type) {
      case 'CATEGORY':
        return need('slug') ? { type: 'CATEGORY', slug: str('slug')! } : undefined;
      case 'SUBCATEGORY':
        return need('categorySlug', 'slug') ? { type: 'SUBCATEGORY', categorySlug: str('categorySlug')!, slug: str('slug')! } : undefined;
      case 'BRAND':
        return need('brand') ? { type: 'BRAND', brand: str('brand')! } : undefined;
      case 'COLLECTION':
        return need('slug') ? { type: 'COLLECTION', slug: str('slug')! } : undefined;
      case 'PRODUCT':
        return need('slug') ? { type: 'PRODUCT', slug: str('slug')! } : undefined;
      case 'CAMPAIGN':
        return need('slug') ? { type: 'CAMPAIGN', slug: str('slug')! } : undefined;
      case 'VERTICAL':
        if (!isVerticalKey(l.key)) {
          problems.push(`${at}: choose a business vertical`);
          return undefined;
        }
        return { type: 'VERTICAL', key: l.key };
      case 'LISTING': {
        const out: LinkTarget = { type: 'LISTING' };
        if (str('category')) out.category = str('category');
        if (str('subcategory')) out.subcategory = str('subcategory');
        if (str('brand')) out.brand = str('brand');
        const max = Number(l.maxPrice);
        if (l.maxPrice !== undefined && l.maxPrice !== '' && l.maxPrice !== null) {
          if (!Number.isFinite(max) || max <= 0) problems.push(`${at}: the highest price must be a positive number`);
          else out.maxPrice = Math.round(max);
        }
        return out;
      }
    }
    return undefined;
  }

  /** Keeps only the settings of the chosen layout. */
  cleanConfig(layout: SectionLayout, input: SectionConfig = {}, problems: string[] = []): SectionConfig {
    const ids = (v: unknown) =>
      Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)) as string[])] : [];
    const limit = (v: unknown, def: number, max: number) => Math.min(Math.max(Math.round(Number(v) || def), 1), max);
    const out: SectionConfig = {};
    if (BANNER_LAYOUTS.includes(layout)) {
      if (layout === SectionLayout.HERO_SLIDER && input.useHeroBanners) out.useHeroBanners = true;
      const items: BannerItem[] = [];
      (Array.isArray(input.items) ? input.items : []).slice(0, 12).forEach((it, i) => {
        const at = `Banner ${i + 1}`;
        if (!it || typeof it.imageUrl !== 'string' || !it.imageUrl.trim()) {
          problems.push(`${at}: upload an image`);
          return;
        }
        const item: BannerItem = { imageUrl: it.imageUrl.trim() };
        if (it.imageR2Key) item.imageR2Key = String(it.imageR2Key);
        for (const k of ['title', 'subtitle', 'badge'] as const) if (typeof it[k] === 'string' && it[k]!.trim()) item[k] = it[k]!.trim().slice(0, 200);
        const link = this.cleanLink(it.link, problems, at);
        if (link) item.link = link;
        items.push(item);
      });
      if (!out.useHeroBanners) out.items = items;
    } else if (PRODUCT_LAYOUTS.includes(layout)) {
      const [collectionId] = ids([input.collectionId]);
      const productIds = ids(input.productIds).slice(0, 60);
      if (collectionId) out.collectionId = collectionId;
      else if (productIds.length) out.productIds = productIds;
      else problems.push('Choose a collection or pick products');
      out.limit = limit(input.limit, 12, 60);
    } else if (layout === SectionLayout.CATEGORY_TILES) {
      if (ids(input.categoryIds).length) out.categoryIds = ids(input.categoryIds);
      if (ids(input.subcategoryIds).length) out.subcategoryIds = ids(input.subcategoryIds);
    } else if (layout === SectionLayout.COLLECTION_CARDS) {
      out.collectionIds = ids(input.collectionIds).slice(0, 12);
      if (!out.collectionIds.length) problems.push('Choose at least one collection');
    } else if (layout === SectionLayout.BRAND_SPOTLIGHT) {
      if (typeof input.brand !== 'string' || !input.brand.trim()) problems.push('Choose a brand');
      else out.brand = input.brand.trim();
      if (typeof input.imageUrl === 'string' && input.imageUrl.trim()) out.imageUrl = input.imageUrl.trim();
      if (input.imageR2Key) out.imageR2Key = String(input.imageR2Key);
      out.limit = limit(input.limit, 8, 24);
    } else if (layout === SectionLayout.CAMPAIGN_SHOWCASE) {
      if (ids(input.campaignIds).length) out.campaignIds = ids(input.campaignIds);
    }
    return out;
  }

  private cleanSection(dto: SectionInput) {
    const problems: string[] = [];
    const config = this.cleanConfig(dto.layout, dto.config ?? {}, problems);
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt) problems.push('The end date must be after the start date');
    const sponsorName = dto.sponsorName?.trim() || null;
    if (dto.isSponsored && !sponsorName) problems.push('A sponsored section needs the sponsor\'s name; it is shown to shoppers');
    if (problems.length) throw new BadRequestException(problems);
    return {
      layout: dto.layout,
      title: dto.title?.trim() || null,
      subtitle: dto.subtitle?.trim() || null,
      config,
      isActive: dto.isActive ?? true,
      startsAt,
      endsAt,
      isSponsored: Boolean(dto.isSponsored),
      sponsorName: dto.isSponsored ? sponsorName : null,
    };
  }

  async addSection(pageId: string, dto: SectionInput) {
    const page = await this.pages.findOne({ where: { id: pageId } });
    if (!page) throw new NotFoundException('Page not found');
    const fields = this.cleanSection(dto);
    const max = await this.sections.maximum('sortOrder', { pageId });
    await this.sections.save(this.sections.create({ ...fields, pageId, sortOrder: (max ?? -1) + 1 }));
    return this.getPageAdmin(pageId);
  }

  async updateSection(id: string, dto: SectionInput) {
    const s = await this.sections.findOne({ where: { id } });
    if (!s) throw new NotFoundException('Section not found');
    await this.sections.update(id, this.cleanSection(dto));
    return this.getPageAdmin(s.pageId);
  }

  async deleteSection(id: string) {
    const s = await this.sections.findOne({ where: { id } });
    if (!s) throw new NotFoundException('Section not found');
    await this.sections.delete(id);
    return this.getPageAdmin(s.pageId);
  }

  async reorder(pageId: string, sectionIds: string[]) {
    const rows = await this.sections.find({ where: { pageId } });
    const own = new Set(rows.map((r) => r.id));
    if (sectionIds.length !== rows.length || sectionIds.some((id) => !own.has(id))) {
      throw new BadRequestException('List every section of this page exactly once');
    }
    await this.ds.transaction(async (m) => {
      for (const [i, id] of sectionIds.entries()) await m.update(StorefrontSection, id, { sortOrder: i });
    });
    return this.getPageAdmin(pageId);
  }

  async previewLink(pageId: string) {
    const page = await this.pages.findOne({ where: { id: pageId } });
    if (!page) throw new NotFoundException('Page not found');
    const { token, expiresAt } = createPreviewToken('page', page.id);
    return { path: `${this.pathFor(page)}?preview=${encodeURIComponent(token)}`, expiresAt };
  }

  /** Choices for the admin editors. */
  async options() {
    const brands = await this.ds
      .getRepository(Product)
      .createQueryBuilder('p')
      .select('DISTINCT p.brand', 'brand')
      .orderBy('p.brand', 'ASC')
      .getRawMany<{ brand: string }>();
    const collections = await this.collectionsRepo.find({ order: { name: 'ASC' } });
    const campaigns = await this.pages.find({ where: { kind: StorefrontPageKind.CAMPAIGN }, order: { title: 'ASC' } });
    return {
      brands: brands.map((b) => b.brand).filter(Boolean),
      collections: collections.map((c) => ({ id: c.id, name: c.name, slug: c.slug, status: c.status, live: isLiveNow(c) })),
      campaigns: campaigns.map((p) => ({ id: p.id, title: p.title, slug: p.slug, status: p.status, live: isLiveNow(p) })),
      verticals: VERTICALS.map((v) => ({ key: v.key, name: v.name })),
    };
  }
}
