import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BusinessSettings, Category, Product } from '../../database/entities';
import { isVerticalKey, VERTICALS, VerticalKey } from './verticals';

const CACHE_MS = 30_000;

/**
 * FR-BIZ-001: which business verticals the store sells. Disabling one only hides it: its
 * categories, products, SKUs, stock and orders are never changed. Every public catalogue path
 * (categories, listing, search, product page, filters, banners, cart, wishlist, checkout) asks
 * this service, so the rule holds in the backend whatever the frontend shows.
 */
@Injectable()
export class BusinessSettingsService {
  private cache: { at: number; enabled: Set<VerticalKey>; categoryIds: Set<string> } | null = null;

  constructor(
    @InjectRepository(BusinessSettings) private readonly settingsRepo: Repository<BusinessSettings>,
    @InjectRepository(Category) private readonly categoryRepo: Repository<Category>,
  ) {}

  /** Forget cached settings (after onboarding or a profile change). */
  invalidate() {
    this.cache = null;
  }

  private async row(): Promise<BusinessSettings> {
    const found = await this.settingsRepo.findOne({ where: { id: 1 } });
    if (found) return found;
    // The migration inserts the row; recreate it (all enabled, as before verticals) if missing.
    return this.settingsRepo.save(
      this.settingsRepo.create({ id: 1, enabledVerticals: VERTICALS.map((v) => v.key), onboardingCompletedAt: null }),
    );
  }

  private async state() {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache;
    const settings = await this.row();
    const enabled = new Set(settings.enabledVerticals.filter(isVerticalKey));
    const cats = enabled.size
      ? await this.categoryRepo.find({ select: { id: true }, where: { vertical: In([...enabled]), isActive: true } })
      : [];
    this.cache = { at: Date.now(), enabled, categoryIds: new Set(cats.map((c) => c.id)) };
    return this.cache;
  }

  /** Root categories shoppers may see: active and belonging to an enabled vertical. */
  async enabledCategoryIds(): Promise<string[]> {
    return [...(await this.state()).categoryIds];
  }

  async isCategoryEnabled(categoryId: string | null | undefined): Promise<boolean> {
    return Boolean(categoryId) && (await this.state()).categoryIds.has(categoryId!);
  }

  /** For shoppers: a product outside the enabled verticals does not exist (404). */
  async assertProductVisible(product: Pick<Product, 'categoryId'> | null, what = 'Product'): Promise<void> {
    if (!product || !(await this.isCategoryEnabled(product.categoryId))) throw new NotFoundException(`${what} not found`);
  }

  /** For catalogue management: new or edited products must be in an enabled vertical. */
  async assertCategoryManageable(categoryId: string): Promise<void> {
    if (await this.isCategoryEnabled(categoryId)) return;
    const cat = await this.categoryRepo.findOne({ where: { id: categoryId } });
    throw new BadRequestException(
      cat?.vertical
        ? `${cat.name} belongs to a business vertical that is switched off. Switch it on in Business Settings to manage its products.`
        : `${cat?.name ?? 'This category'} is not part of an enabled business vertical`,
    );
  }

  /** Public: the enabled verticals in display order, with the category that represents each. */
  async publicVerticals() {
    const { enabled } = await this.state();
    const cats = await this.categoryRepo.find({ where: { vertical: In([...enabled]), isActive: true } });
    return VERTICALS.filter((v) => enabled.has(v.key)).flatMap((v) => {
      const c = cats.find((x) => x.vertical === v.key);
      return c ? [{ key: v.key, name: v.name, categoryId: c.id, categorySlug: c.slug, categoryName: c.name }] : [];
    });
  }

  /** Admin: every vertical with its state and how much catalogue it holds. */
  async adminView() {
    const settings = await this.row();
    const counts: Array<{ vertical: string; id: string; name: string; slug: string; products: number; active_products: number }> =
      await this.categoryRepo.query(
        `SELECT c.vertical, c.id, c.name, c.slug,
                count(p.id)::int AS products,
                count(p.id) FILTER (WHERE p.status = 'ACTIVE')::int AS active_products
           FROM categories c LEFT JOIN products p ON p.category_id = c.id
          WHERE c.vertical IS NOT NULL
          GROUP BY c.id`,
      );
    return {
      onboardingCompletedAt: settings.onboardingCompletedAt,
      updatedAt: settings.updatedAt,
      verticals: VERTICALS.map((v) => {
        const c = counts.find((x) => x.vertical === v.key);
        return {
          key: v.key,
          name: v.name,
          enabled: settings.enabledVerticals.includes(v.key),
          category: c ? { id: c.id, name: c.name, slug: c.slug } : null,
          products: c?.products ?? 0,
          activeProducts: c?.active_products ?? 0,
        };
      }),
    };
  }

  async update(adminId: string, enabledVerticals: string[], completeOnboarding: boolean) {
    const keys = [...new Set(enabledVerticals)];
    const bad = keys.filter((k) => !isVerticalKey(k));
    if (bad.length) throw new BadRequestException(`Unknown business vertical: ${bad.join(', ')}`);
    if (!keys.length) throw new BadRequestException('Keep at least one business vertical switched on');
    const settings = await this.row();
    settings.enabledVerticals = VERTICALS.map((v) => v.key).filter((k) => keys.includes(k));
    settings.updatedByAdminId = adminId;
    if (completeOnboarding && !settings.onboardingCompletedAt) settings.onboardingCompletedAt = new Date();
    await this.settingsRepo.save(settings);
    this.cache = null;
    return this.adminView();
  }
}
