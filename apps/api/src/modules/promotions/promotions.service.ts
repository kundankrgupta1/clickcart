import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { Product, ProductStatus, Promotion, PromotionBenefit, PromotionKind, PromotionScope, PromotionStatus } from '../../database/entities';
import { BusinessSettingsService } from '../business/business-settings.service';
import { inScope, isLive, lineDiscount, PromoLike, PromoUsage, promotionProblems } from './promotion-engine';
import { PromotionInput } from './promotions.dto';

export interface Customer {
  userId: string | null;
  email: string | null;
}

/** Master §11: promotions. The pricing rules themselves are in promotion-engine.ts. */
@Injectable()
export class PromotionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly business: BusinessSettingsService,
  ) {}

  // ---------------------------------------------------------------- for pricing

  /**
   * Active promotions plus the coupon the customer typed (whatever its state, so the engine can
   * say why it does not apply). With `lock`, rows with usage limits are locked until the checkout
   * transaction ends, so two orders cannot both take the last use.
   */
  async forPricing(m: EntityManager, couponCode: string | null | undefined, lock: boolean): Promise<Promotion[]> {
    const code = couponCode?.trim().toUpperCase() || null;
    const qb = m.getRepository(Promotion).createQueryBuilder('p').where('p.status = :active', { active: PromotionStatus.ACTIVE });
    if (code) qb.orWhere('p.code = :code', { code });
    const promos = await qb.getMany();
    const limited = promos.filter((p) => p.usageLimit != null || p.perCustomerLimit != null).map((p) => p.id);
    if (lock && limited.length) {
      await m.query(`SELECT id FROM promotions WHERE id = ANY($1) ORDER BY id FOR UPDATE`, [limited]);
    }
    return promos;
  }

  /** Uses of each promotion by orders that are not cancelled, in total and by this customer. */
  async usage(m: EntityManager, promos: Array<Pick<Promotion, 'id' | 'usageLimit' | 'perCustomerLimit'>>, customer: Customer): Promise<Map<string, PromoUsage>> {
    const ids = promos.filter((p) => p.usageLimit != null || p.perCustomerLimit != null).map((p) => p.id);
    const out = new Map<string, PromoUsage>();
    if (!ids.length) return out;
    const rows: Array<{ id: string; total: number; mine: number }> = await m.query(
      `SELECT r.promotion_id AS id, count(*)::int AS total,
              count(*) FILTER (WHERE ($2::uuid IS NOT NULL AND r.user_id = $2::uuid) OR ($3::text IS NOT NULL AND lower(r.customer_email) = lower($3::text)))::int AS mine
       FROM promotion_redemptions r JOIN orders o ON o.id = r.order_id
       WHERE r.promotion_id = ANY($1) AND o.status <> 'CANCELLED'
       GROUP BY r.promotion_id`,
      [ids, customer.userId, customer.email],
    );
    for (const r of rows) out.set(r.id, { total: r.total, byCustomer: r.mine });
    return out;
  }

  // ---------------------------------------------------------------- storefront

  /**
   * Live automatic offers for one product, with the price each SKU actually gets on its own
   * (quantity 1, before any minimum-order condition). So what the product page shows is what the
   * cart charges. Coupon codes are never listed.
   */
  async productOffers(productIdOrSlug: string) {
    const isUuid = /^[0-9a-f-]{36}$/i.test(productIdOrSlug);
    const product = await this.dataSource.getRepository(Product).findOne({
      where: isUuid ? { id: productIdOrSlug } : { slug: productIdOrSlug },
      relations: ['variants'],
    });
    if (!product || product.status !== ProductStatus.ACTIVE || !(await this.business.isCategoryEnabled(product.categoryId))) {
      throw new NotFoundException('Product not found');
    }
    const now = new Date();
    const promos = (await this.dataSource.getRepository(Promotion).find({ where: { status: PromotionStatus.ACTIVE, kind: PromotionKind.AUTOMATIC } }))
      .map(toPromoLike)
      .filter((p) => isLive(p, now) && inScope(p, { productId: product.id, categoryId: product.categoryId, subcategoryId: product.subcategoryId, brand: product.brand }));
    // Offers that are used up are not advertised.
    const usage = await this.usage(this.dataSource.manager, promos, { userId: null, email: null });
    const open = promos.filter((p) => p.usageLimit == null || (usage.get(p.id)?.total ?? 0) < p.usageLimit);
    return {
      productId: product.id,
      offers: open.map((p) => ({
        id: p.id,
        label: p.label,
        benefit: p.benefit,
        percentBps: p.percentBps,
        amountCents: p.amountCents,
        maxDiscountCents: p.maxDiscountCents,
        minOrderCents: p.minOrderCents,
        endsAt: p.endsAt,
      })),
      variants: (product.variants ?? [])
        .filter((v) => v.isActive)
        .map((v) => {
          const best = open
            .filter((p) => p.benefit !== 'FREE_SHIPPING' && p.minOrderCents == null)
            // Chosen as the cart chooses: largest discount before any cap, then priority, then the older offer.
            .map((p) => {
              const raw = lineDiscount(p, v.priceCents, 1);
              return { p, raw, d: Math.min(raw, p.maxDiscountCents ?? Number.MAX_SAFE_INTEGER) };
            })
            .sort((a, b) => b.raw - a.raw || a.p.priority - b.p.priority || a.p.createdAt.getTime() - b.p.createdAt.getTime())[0];
          return {
            variantId: v.id,
            priceCents: v.priceCents,
            offerPriceCents: best && best.d > 0 ? v.priceCents - best.d : null,
            offerLabel: best && best.d > 0 ? best.p.label : null,
          };
        }),
    };
  }

  // ---------------------------------------------------------------- admin

  async listAdmin() {
    const promos = await this.dataSource.getRepository(Promotion).find({ order: { createdAt: 'DESC' } });
    const counts: Array<{ id: string; uses: number; discount: number }> = await this.dataSource.query(
      `SELECT r.promotion_id AS id, count(*)::int AS uses, coalesce(sum(r.discount_cents), 0)::int AS discount
       FROM promotion_redemptions r JOIN orders o ON o.id = r.order_id WHERE o.status <> 'CANCELLED' GROUP BY r.promotion_id`,
    );
    const byId = new Map(counts.map((c) => [c.id, c]));
    const now = new Date();
    return promos.map((p) => ({
      ...p,
      uses: byId.get(p.id)?.uses ?? 0,
      discountGivenCents: byId.get(p.id)?.discount ?? 0,
      state: this.state(p, now),
    }));
  }

  private state(p: Promotion, now: Date) {
    if (p.status !== PromotionStatus.ACTIVE) return p.status;
    if (p.startsAt && p.startsAt > now) return 'SCHEDULED';
    if (p.endsAt && p.endsAt <= now) return 'ENDED';
    return 'LIVE';
  }

  async getAdmin(id: string) {
    const p = await this.dataSource.getRepository(Promotion).findOne({ where: { id } });
    if (!p) throw new NotFoundException('Promotion not found');
    return { ...p, state: this.state(p, new Date()) };
  }

  private clean(dto: PromotionInput) {
    const benefit = dto.benefit;
    const fields = {
      name: dto.name.trim(),
      label: dto.label.trim(),
      kind: dto.kind,
      code: dto.kind === PromotionKind.COUPON ? dto.code?.trim().toUpperCase() || null : null,
      benefit,
      percentBps: benefit === PromotionBenefit.PERCENT ? dto.percentBps ?? null : null,
      amountCents: benefit === PromotionBenefit.FIXED ? dto.amountCents ?? null : null,
      maxDiscountCents: benefit === PromotionBenefit.FREE_SHIPPING ? null : dto.maxDiscountCents ?? null,
      minOrderCents: dto.minOrderCents ?? null,
      appliesTo: dto.appliesTo,
      productIds: dto.appliesTo === PromotionScope.PRODUCTS ? [...new Set(dto.productIds ?? [])] : [],
      categoryIds: dto.appliesTo === PromotionScope.CATEGORIES ? [...new Set(dto.categoryIds ?? [])] : [],
      brands: dto.appliesTo === PromotionScope.BRANDS ? [...new Set((dto.brands ?? []).map((b) => b.trim()).filter(Boolean))] : [],
      startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
      endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
      usageLimit: dto.usageLimit ?? null,
      perCustomerLimit: dto.perCustomerLimit ?? null,
      combinableWithAutomatic: dto.kind === PromotionKind.COUPON ? Boolean(dto.combinableWithAutomatic) : false,
      priority: dto.priority ?? 100,
      status: dto.status,
    };
    const problems = promotionProblems(fields as unknown as Parameters<typeof promotionProblems>[0]);
    if (problems.length) throw new BadRequestException(problems);
    return fields;
  }

  private async assertTargetsExist(f: { productIds: string[]; categoryIds: string[] }) {
    if (f.productIds.length) {
      const n = await this.dataSource.getRepository(Product).count({ where: { id: In(f.productIds) } });
      if (n !== f.productIds.length) throw new BadRequestException('Some chosen products no longer exist.');
    }
    if (f.categoryIds.length) {
      const [{ n }] = await this.dataSource.query(
        `SELECT (SELECT count(*) FROM categories WHERE id = ANY($1)) + (SELECT count(*) FROM subcategories WHERE id = ANY($1)) AS n`,
        [f.categoryIds],
      );
      if (Number(n) !== f.categoryIds.length) throw new BadRequestException('Some chosen categories no longer exist.');
    }
  }

  private async assertCodeFree(code: string | null, exceptId?: string) {
    if (!code) return;
    const other = await this.dataSource.getRepository(Promotion).findOne({ where: { code } });
    if (other && other.id !== exceptId) throw new ConflictException(`The code ${code} is already used by "${other.name}".`);
  }

  async create(dto: PromotionInput, adminId: string | null) {
    const f = this.clean(dto);
    await this.assertCodeFree(f.code);
    await this.assertTargetsExist(f);
    const repo = this.dataSource.getRepository(Promotion);
    return repo.save(repo.create({ ...f, updatedByAdminId: adminId }));
  }

  async update(id: string, dto: PromotionInput, adminId: string | null) {
    const repo = this.dataSource.getRepository(Promotion);
    const p = await repo.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Promotion not found');
    const f = this.clean(dto);
    const [{ used }] = await this.dataSource.query(`SELECT count(*)::int AS used FROM promotion_redemptions WHERE promotion_id = $1`, [id]);
    // Once used, what it gives and how it is found are fixed, so past orders stay explainable.
    if (used > 0 && (f.kind !== p.kind || f.code !== p.code || f.benefit !== p.benefit)) {
      throw new ConflictException('This promotion has been used, so its type, code and kind of benefit cannot change. Pause it and create a new one.');
    }
    await this.assertCodeFree(f.code, id);
    await this.assertTargetsExist(f);
    Object.assign(p, f, { updatedByAdminId: adminId });
    return repo.save(p);
  }

  async remove(id: string) {
    const repo = this.dataSource.getRepository(Promotion);
    const p = await repo.findOne({ where: { id } });
    if (!p) throw new NotFoundException('Promotion not found');
    const [{ used }] = await this.dataSource.query(`SELECT count(*)::int AS used FROM promotion_redemptions WHERE promotion_id = $1`, [id]);
    if (used > 0) throw new ConflictException('This promotion has been used by orders, so it is kept for their history. Pause it instead.');
    await repo.delete({ id });
    return { deleted: true };
  }
}

export const toPromoLike = (p: Promotion): PromoLike => ({
  id: p.id,
  name: p.name,
  label: p.label,
  kind: p.kind,
  code: p.code,
  benefit: p.benefit,
  percentBps: p.percentBps,
  amountCents: p.amountCents,
  maxDiscountCents: p.maxDiscountCents,
  minOrderCents: p.minOrderCents,
  appliesTo: p.appliesTo,
  productIds: p.productIds ?? [],
  categoryIds: p.categoryIds ?? [],
  brands: p.brands ?? [],
  startsAt: p.startsAt,
  endsAt: p.endsAt,
  usageLimit: p.usageLimit,
  perCustomerLimit: p.perCustomerLimit,
  combinableWithAutomatic: p.combinableWithAutomatic,
  priority: p.priority,
  status: p.status,
  createdAt: p.createdAt,
});
