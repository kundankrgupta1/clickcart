import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  Category,
  Collection,
  CollectionMode,
  CollectionProduct,
  CollectionRule,
  COLLECTION_SORTS,
  Product,
  PublishStatus,
} from '../../database/entities';
import { BusinessSettingsService } from '../business/business-settings.service';
import { isVerticalKey } from '../business/verticals';
import { applyRule, orderedByIds, takeProducts, visibleProducts } from './product-pool';
import { checkPreviewToken, createPreviewToken } from './preview-token';
import { CollectionInput, CollectionPreviewInput } from './merchandising.dto';

const MAX_LIMIT = 60;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);

/** Live = published and inside its display dates (when set). */
export const isLiveNow = (x: { status: PublishStatus; startsAt: Date | null; endsAt: Date | null }, now = new Date()) =>
  x.status === PublishStatus.PUBLISHED && (!x.startsAt || x.startsAt <= now) && (!x.endsAt || x.endsAt > now);

export interface CollectionCard {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  href: string;
  productCount: number;
}

/**
 * FR-MER-001: manual collections (picked products, in order) and automatic ones (a saved,
 * structured rule). Only products a shopper may see are ever returned: ACTIVE, in an enabled
 * vertical, and in the collection's verticals when it names any.
 */
@Injectable()
export class CollectionsService {
  constructor(
    private readonly ds: DataSource,
    @InjectRepository(Collection) private readonly repo: Repository<Collection>,
    @InjectRepository(CollectionProduct) private readonly itemsRepo: Repository<CollectionProduct>,
    private readonly business: BusinessSettingsService,
  ) {}

  // ---------- resolving ----------

  private async verticalCategoryIds(keys: string[]): Promise<string[] | null> {
    if (!keys?.length) return null;
    const cats = await this.ds.getRepository(Category).find({ select: { id: true }, where: { vertical: In(keys) } });
    return cats.map((c) => c.id);
  }

  /** Products of a collection now, optionally narrowed to a page's categories. */
  async resolveProducts(
    c: Pick<Collection, 'id' | 'mode' | 'rule' | 'verticals' | 'productLimit'>,
    opts: { scopeCategoryIds?: string[] | null; limit?: number; manualIds?: string[] } = {},
  ): Promise<Product[]> {
    const enabled = await this.business.enabledCategoryIds();
    const own = await this.verticalCategoryIds(c.verticals);
    let scope: string[] | null = own;
    if (opts.scopeCategoryIds) scope = scope ? scope.filter((id) => opts.scopeCategoryIds!.includes(id)) : opts.scopeCategoryIds;
    const limit = Math.min(opts.limit ?? c.productLimit ?? 24, MAX_LIMIT);

    if (c.mode === CollectionMode.MANUAL) {
      const ids =
        opts.manualIds ??
        (await this.itemsRepo.find({ where: { collectionId: c.id }, order: { sortOrder: 'ASC' } })).map((i) => i.productId);
      if (!ids.length) return [];
      const visible = await visibleProducts(this.ds, enabled, scope)
        .andWhere('product.id IN (:...manualIds)', { manualIds: ids })
        .select('product.id', 'id')
        .getRawMany<{ id: string }>();
      const ok = new Set(visible.map((v) => v.id));
      return orderedByIds(this.ds, ids.filter((id) => ok.has(id)).slice(0, limit));
    }
    return takeProducts(applyRule(visibleProducts(this.ds, enabled, scope), c.rule ?? {}), limit);
  }

  async card(c: Collection, scopeCategoryIds?: string[] | null): Promise<CollectionCard | null> {
    const products = await this.resolveProducts(c, { scopeCategoryIds });
    if (!products.length) return null;
    const imageUrl =
      c.imageUrl ?? products[0].images?.find((i) => i.isPrimary)?.url ?? products[0].images?.[0]?.url ?? null;
    return { id: c.id, slug: c.slug, name: c.name, description: c.description, imageUrl, href: `/collections/${c.slug}`, productCount: products.length };
  }

  /** A live collection with at least one product, or null: nothing links to an empty one. */
  async liveCard(idOrSlug: { id?: string; slug?: string }, scopeCategoryIds?: string[] | null): Promise<CollectionCard | null> {
    const c = await this.repo.findOne({ where: idOrSlug.id ? { id: idOrSlug.id } : { slug: idOrSlug.slug } });
    if (!c || !isLiveNow(c)) return null;
    return this.card(c, scopeCategoryIds);
  }

  /** Storefront collection page. Drafts and scheduled ones only with a preview token. */
  async publicPage(slug: string, preview?: string) {
    const c = await this.repo.findOne({ where: { slug } });
    if (!c) throw new NotFoundException('Collection not found');
    const previewing = checkPreviewToken(preview, 'collection', c.id);
    if (!previewing && !isLiveNow(c)) throw new NotFoundException('Collection not found');
    const products = await this.resolveProducts(c);
    if (!products.length && !previewing) throw new NotFoundException('Collection not found');
    return {
      collection: { id: c.id, slug: c.slug, name: c.name, description: c.description, imageUrl: c.imageUrl },
      products,
      preview: previewing,
    };
  }

  // ---------- admin ----------

  async listAdmin() {
    const rows = await this.repo.find({ order: { updatedAt: 'DESC' } });
    const counts = await this.itemsRepo
      .createQueryBuilder('i')
      .select('i.collectionId', 'id')
      .addSelect('COUNT(*)::int', 'n')
      .groupBy('i.collectionId')
      .getRawMany<{ id: string; n: number }>();
    const byId = new Map(counts.map((c) => [c.id, c.n]));
    return rows.map((c) => ({ ...c, pickedCount: byId.get(c.id) ?? 0, live: isLiveNow(c) }));
  }

  async getAdmin(id: string) {
    const c = await this.repo.findOne({ where: { id } });
    if (!c) throw new NotFoundException('Collection not found');
    const productIds = (await this.itemsRepo.find({ where: { collectionId: id }, order: { sortOrder: 'ASC' } })).map((i) => i.productId);
    return { ...c, productIds, live: isLiveNow(c) };
  }

  private async clean(dto: CollectionInput, id?: string) {
    const problems: string[] = [];
    const name = dto.name?.trim();
    if (!name) problems.push('Give the collection a name');
    const slug = (dto.slug?.trim() || slugify(name ?? '')).toLowerCase();
    if (!SLUG_RE.test(slug)) problems.push('Web address may use only lowercase letters, digits and dashes');
    const clash = slug ? await this.repo.findOne({ where: { slug } }) : null;
    if (clash && clash.id !== id) problems.push(`Another collection already uses the address /collections/${slug}`);
    const verticals = [...new Set(dto.verticals ?? [])];
    if (verticals.some((v) => !isVerticalKey(v))) problems.push('Unknown business vertical');
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (startsAt && endsAt && endsAt <= startsAt) problems.push('The end date must be after the start date');
    const rule = this.cleanRule(dto.rule ?? {}, problems);
    const productIds = [...new Set(dto.productIds ?? [])];
    if (dto.mode === CollectionMode.MANUAL && productIds.length) {
      const found = await this.ds.getRepository(Product).count({ where: { id: In(productIds) } });
      if (found !== productIds.length) problems.push('Some selected products no longer exist');
    }
    if (problems.length) throw new BadRequestException(problems);
    return {
      fields: {
        name: name!,
        slug,
        description: dto.description?.trim() || null,
        imageUrl: dto.imageUrl?.trim() || null,
        imageR2Key: dto.imageR2Key?.trim() || null,
        mode: dto.mode,
        verticals,
        rule: dto.mode === CollectionMode.AUTOMATIC ? rule : {},
        productLimit: Math.min(Math.max(Math.round(dto.productLimit ?? 24), 1), MAX_LIMIT),
        status: dto.status ?? PublishStatus.DRAFT,
        startsAt,
        endsAt,
      },
      productIds: dto.mode === CollectionMode.MANUAL ? productIds : [],
    };
  }

  /** Keeps only known rule fields with sane values. */
  cleanRule(input: CollectionRule, problems: string[] = []): CollectionRule {
    const r: CollectionRule = {};
    const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map((x) => String(x).trim()).filter(Boolean))] : []);
    if (list(input.categoryIds).length) r.categoryIds = list(input.categoryIds);
    if (list(input.subcategoryIds).length) r.subcategoryIds = list(input.subcategoryIds);
    if (list(input.brands).length) r.brands = list(input.brands);
    for (const k of ['minPriceCents', 'maxPriceCents', 'newWithinDays'] as const) {
      const v = input[k];
      if (v === undefined || v === null || (v as unknown) === '') continue;
      if (!Number.isFinite(Number(v)) || Number(v) < 0) problems.push(`${k} must be a positive number`);
      else r[k] = Math.round(Number(v));
    }
    if (r.minPriceCents != null && r.maxPriceCents != null && r.minPriceCents > r.maxPriceCents) {
      problems.push('The lowest price cannot be above the highest price');
    }
    if (r.newWithinDays === 0) delete r.newWithinDays;
    if (input.onlyDiscounted) r.onlyDiscounted = true;
    if (input.attributes && typeof input.attributes === 'object') {
      const attrs: Record<string, string[]> = {};
      for (const [k, v] of Object.entries(input.attributes)) {
        if (/^[a-z][a-zA-Z0-9]{0,39}$/.test(k) && list(v).length) attrs[k] = list(v);
      }
      if (Object.keys(attrs).length) r.attributes = attrs;
    }
    r.sort = COLLECTION_SORTS.includes(input.sort as never) ? input.sort : 'FEATURED';
    return r;
  }

  private async saveItems(collectionId: string, productIds: string[]) {
    await this.itemsRepo.delete({ collectionId });
    if (productIds.length) {
      await this.itemsRepo.insert(productIds.map((productId, sortOrder) => ({ collectionId, productId, sortOrder })));
    }
  }

  async create(dto: CollectionInput) {
    const { fields, productIds } = await this.clean(dto);
    const saved = await this.repo.save(this.repo.create(fields));
    await this.saveItems(saved.id, productIds);
    return this.getAdmin(saved.id);
  }

  async update(id: string, dto: CollectionInput) {
    const existing = await this.repo.findOne({ where: { id } });
    if (!existing) throw new NotFoundException('Collection not found');
    const { fields, productIds } = await this.clean(dto, id);
    await this.repo.update(id, fields);
    await this.saveItems(id, productIds);
    return this.getAdmin(id);
  }

  /** Refused while a storefront section shows the collection. Products are never touched. */
  async remove(id: string) {
    const [{ n }] = await this.ds.query(
      `SELECT count(*)::int AS n FROM storefront_sections
        WHERE config ->> 'collectionId' = $1 OR config -> 'collectionIds' ? $1`,
      [id],
    );
    if (n) throw new ConflictException(`${n} storefront section(s) show this collection. Remove it from them first, or unpublish it.`);
    const res = await this.repo.delete(id);
    if (!res.affected) throw new NotFoundException('Collection not found');
    return { deleted: true };
  }

  /** Admin preview of unsaved settings: the products the collection would show now. */
  async previewProducts(dto: CollectionPreviewInput) {
    const problems: string[] = [];
    const rule = this.cleanRule(dto.rule ?? {}, problems);
    if (problems.length) throw new BadRequestException(problems);
    const products = await this.resolveProducts(
      { id: '', mode: dto.mode, rule, verticals: dto.verticals ?? [], productLimit: dto.productLimit ?? 24 },
      { manualIds: dto.mode === CollectionMode.MANUAL ? dto.productIds ?? [] : undefined },
    );
    return { products, count: products.length };
  }

  async previewLink(id: string) {
    const c = await this.repo.findOne({ where: { id } });
    if (!c) throw new NotFoundException('Collection not found');
    const { token, expiresAt } = createPreviewToken('collection', c.id);
    return { path: `/collections/${c.slug}?preview=${encodeURIComponent(token)}`, expiresAt };
  }
}
