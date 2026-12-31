import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Category, HeroBanner, HeroLinkType, Product, ProductStatus } from '../../database/entities';
import { BusinessSettingsService } from '../business/business-settings.service';
import { CreateHeroBannerDto, UpdateHeroBannerDto } from './dto/hero-banner.dto';

@Injectable()
export class HeroBannersService {
  constructor(
    @InjectRepository(HeroBanner)
    private readonly bannersRepo: Repository<HeroBanner>,
    @InjectRepository(Product)
    private readonly productsRepo: Repository<Product>,
    private readonly business: BusinessSettingsService,
  ) {}

  async findPublicActive() {
    const banners = await this.bannersRepo.find({
      where: { isActive: true },
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    // FR-BIZ-001: no homepage banner leads into a switched-off vertical (banners are kept for admins).
    const visible = new Set(await this.business.enabledCategoryIds());
    const visibleSlugs = new Set(
      (await this.productsRepo.manager.find(Category, { select: { id: true, slug: true } }))
        .filter((c) => visible.has(c.id))
        .map((c) => c.slug),
    );
    const enriched = await Promise.all(banners.map((b) => this.enrichBanner(b, visible)));
    return enriched.filter((b) => {
      if (b.linkType === HeroLinkType.CATEGORY) return !b.targetCategorySlug || visibleSlugs.has(b.targetCategorySlug);
      if (b.linkType === HeroLinkType.PRODUCTS) return b.linkedProducts.length > 0;
      return true;
    });
  }

  async findAllAdmin() {
    const banners = await this.bannersRepo.find({
      order: { sortOrder: 'ASC', createdAt: 'DESC' },
    });
    return Promise.all(banners.map((b) => this.enrichBanner(b)));
  }

  async create(dto: CreateHeroBannerDto) {
    this.validateTarget(dto);
    const created = await this.bannersRepo.save(
      this.bannersRepo.create({
        title: dto.title.trim(),
        subtitle: dto.subtitle?.trim() || null,
        badgeText: dto.badgeText?.trim() || null,
        imageR2Key: dto.imageR2Key.trim(),
        imageUrl: dto.imageUrl.trim(),
        linkType: dto.linkType,
        targetCategorySlug:
          dto.linkType === HeroLinkType.CATEGORY ? dto.targetCategorySlug?.trim() || null : null,
        targetBrand:
          dto.linkType === HeroLinkType.BRAND ? dto.targetBrand?.trim() || null : null,
        targetProductIds:
          dto.linkType === HeroLinkType.PRODUCTS ? dto.targetProductIds || [] : [],
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
      }),
    );
    return this.enrichBanner(created);
  }

  async update(id: string, dto: UpdateHeroBannerDto) {
    const existing = await this.bannersRepo.findOne({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Hero banner not found');
    }
    this.validateTarget(dto);
    await this.bannersRepo.update(id, {
      title: dto.title.trim(),
      subtitle: dto.subtitle?.trim() || null,
      badgeText: dto.badgeText?.trim() || null,
      imageR2Key: dto.imageR2Key.trim(),
      imageUrl: dto.imageUrl.trim(),
      linkType: dto.linkType,
      targetCategorySlug:
        dto.linkType === HeroLinkType.CATEGORY ? dto.targetCategorySlug?.trim() || null : null,
      targetBrand:
        dto.linkType === HeroLinkType.BRAND ? dto.targetBrand?.trim() || null : null,
      targetProductIds:
        dto.linkType === HeroLinkType.PRODUCTS ? dto.targetProductIds || [] : [],
      sortOrder: dto.sortOrder ?? existing.sortOrder,
      isActive: dto.isActive ?? existing.isActive,
    });
    const updated = await this.bannersRepo.findOneByOrFail({ id });
    return this.enrichBanner(updated);
  }

  async remove(id: string) {
    const res = await this.bannersRepo.delete(id);
    if (!res.affected) {
      throw new NotFoundException('Hero banner not found');
    }
    return { deleted: true, id };
  }

  private validateTarget(dto: CreateHeroBannerDto) {
    if (dto.linkType === HeroLinkType.CATEGORY && !dto.targetCategorySlug?.trim()) {
      throw new BadRequestException('Please select a target category');
    }
    if (dto.linkType === HeroLinkType.BRAND && !dto.targetBrand?.trim()) {
      throw new BadRequestException('Please select or enter a target brand');
    }
    if (
      dto.linkType === HeroLinkType.PRODUCTS &&
      (!dto.targetProductIds || dto.targetProductIds.length === 0)
    ) {
      throw new BadRequestException('Please select at least one target product');
    }
  }

  /** visibleCategoryIds: when given (storefront), only products in those categories are linked. */
  private async enrichBanner(banner: HeroBanner, visibleCategoryIds?: Set<string>) {
    let targetUrl = '/products';
    let linkedProducts: Array<{ id: string; title: string; slug: string; brand: string; basePriceCents: number }> = [];

    if (banner.linkType === HeroLinkType.CATEGORY && banner.targetCategorySlug) {
      targetUrl = `/products?category=${encodeURIComponent(banner.targetCategorySlug)}`;
    } else if (banner.linkType === HeroLinkType.BRAND && banner.targetBrand) {
      targetUrl = `/products?brand=${encodeURIComponent(banner.targetBrand)}`;
    } else if (banner.linkType === HeroLinkType.PRODUCTS && banner.targetProductIds?.length) {
      const prods = await this.productsRepo.find({
        where: { id: In(banner.targetProductIds) },
        select: ['id', 'title', 'slug', 'brand', 'basePriceCents', 'categoryId', 'status'],
      });
      const shown = visibleCategoryIds
        ? prods.filter((p) => visibleCategoryIds.has(p.categoryId) && p.status === ProductStatus.ACTIVE)
        : prods;
      linkedProducts = shown.map(({ id, title, slug, brand, basePriceCents }) => ({ id, title, slug, brand, basePriceCents }));
      if (linkedProducts.length === 1) {
        targetUrl = `/products/${linkedProducts[0].slug}`;
      } else if (linkedProducts.length > 1) {
        targetUrl = `/products?ids=${encodeURIComponent(linkedProducts.map((p) => p.id).join(','))}`;
      }
    }

    return {
      ...banner,
      targetUrl,
      linkedProducts,
    };
  }
}
