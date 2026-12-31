import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Product, ProductVariant } from '../../database/entities';
import { effectiveMrpCents } from '../products/catalogue-rules';
import { TaxedLine, TaxService } from '../taxation/tax.service';
import { applyPromotions, CouponOutcome, discountPercent, PromotionResult } from './promotion-engine';
import { Customer, PromotionsService, toPromoLike } from './promotions.service';

export interface PriceLineInput {
  key: string;
  variant: ProductVariant & { product: Product };
  quantity: number;
  /** Supplying warehouse; null before a delivery PIN is known. */
  warehouseId: string | null;
}

export interface PricedLine {
  key: string;
  variantId: string;
  productId: string;
  unitPriceCents: number;
  mrpCents: number | null;
  quantity: number;
  grossCents: number;
  automatic: PromotionResult['lines'][number]['automatic'];
  couponDiscountCents: number;
  discountCents: number;
  netCents: number;
  /** Discount against MRP of what the customer pays per unit, rounded down. */
  discountPercent: number | null;
  tax: TaxedLine;
}

export interface Quote {
  lines: PricedLine[];
  coupon: CouponOutcome;
  applied: PromotionResult['applied'];
  freeShipping: PromotionResult['freeShipping'];
  totals: {
    grossCents: number;
    automaticDiscountCents: number;
    couponDiscountCents: number;
    discountCents: number;
    itemsNetCents: number;
    shippingCents: number;
    shippingDiscountCents: number;
    shippingPayableCents: number;
    /** GST included in itemsNetCents. Shipping is outside the breakdown. */
    taxCents: number;
    totalCents: number;
  };
  /** True when any line used the provisional rate instead of a verified rule. */
  taxProvisional: boolean;
}

/**
 * Master §10: one place that prices a cart, from the database only. Pricing (SKU price and MRP),
 * promotions and tax stay separate services; this coordinates them for the cart, the checkout
 * review and order creation, so all three show the same numbers.
 */
@Injectable()
export class PricingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly promotions: PromotionsService,
    private readonly tax: TaxService,
  ) {}

  async quote(
    lines: PriceLineInput[],
    ctx: { couponCode?: string | null; shippingCents: number; deliveryState?: string | null; customer: Customer; at?: Date; manager?: EntityManager; lock?: boolean },
  ): Promise<Quote> {
    const m = ctx.manager ?? this.dataSource.manager;
    const at = ctx.at ?? new Date();
    const promos = await this.promotions.forPricing(m, ctx.couponCode, Boolean(ctx.lock));
    const usage = await this.promotions.usage(m, promos, ctx.customer);

    const promo = applyPromotions(
      lines.map((l) => ({
        key: l.key,
        productId: l.variant.productId,
        categoryId: l.variant.product.categoryId,
        subcategoryId: l.variant.product.subcategoryId ?? null,
        brand: l.variant.product.brand,
        unitPriceCents: l.variant.priceCents,
        quantity: l.quantity,
      })),
      promos.map(toPromoLike),
      { now: at, couponCode: ctx.couponCode, usage, shippingCents: ctx.shippingCents },
    );
    const byKey = new Map(promo.lines.map((r) => [r.key, r]));

    const taxed = await this.tax.taxLines(
      lines.map((l) => ({
        key: l.key,
        hsnCode: l.variant.hsnCode ?? l.variant.product.hsnCode ?? null,
        gstRateBps: l.variant.product.gstRateBps ?? null,
        amountPaise: byKey.get(l.key)!.netCents,
        quantity: l.quantity,
        warehouseId: l.warehouseId,
      })),
      ctx.deliveryState,
      at,
      m,
    );
    const taxByKey = new Map(taxed.map((t) => [t.key, t]));

    const priced: PricedLine[] = lines.map((l) => {
      const r = byKey.get(l.key)!;
      const mrp = effectiveMrpCents(l.variant, l.variant.product.compareAtCents);
      const discountCents = r.grossCents - r.netCents;
      return {
        key: l.key,
        variantId: l.variant.id,
        productId: l.variant.productId,
        unitPriceCents: l.variant.priceCents,
        mrpCents: mrp,
        quantity: l.quantity,
        grossCents: r.grossCents,
        automatic: r.automatic,
        couponDiscountCents: r.couponDiscountCents,
        discountCents,
        netCents: r.netCents,
        discountPercent: discountPercent(mrp, Math.floor(r.netCents / l.quantity)),
        tax: taxByKey.get(l.key)!,
      };
    });

    const sum = (f: (l: PricedLine) => number) => priced.reduce((a, l) => a + f(l), 0);
    const itemsNetCents = sum((l) => l.netCents);
    const shippingPayableCents = ctx.shippingCents - promo.shippingDiscountCents;
    return {
      lines: priced,
      coupon: promo.coupon,
      applied: promo.applied,
      freeShipping: promo.freeShipping,
      totals: {
        grossCents: sum((l) => l.grossCents),
        automaticDiscountCents: sum((l) => l.automatic?.discountCents ?? 0),
        couponDiscountCents: sum((l) => l.couponDiscountCents),
        discountCents: sum((l) => l.discountCents),
        itemsNetCents,
        shippingCents: ctx.shippingCents,
        shippingDiscountCents: promo.shippingDiscountCents,
        shippingPayableCents,
        taxCents: sum((l) => l.tax.taxPaise),
        totalCents: itemsNetCents + shippingPayableCents,
      },
      taxProvisional: priced.some((l) => l.tax.basis === 'PROVISIONAL'),
    };
  }
}
