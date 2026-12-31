import { Brackets, DataSource, SelectQueryBuilder } from 'typeorm';
import { CollectionRule, Product, ProductStatus } from '../../database/entities';

const NONE = '00000000-0000-0000-0000-000000000000';

/**
 * Products a shopper may see: ACTIVE and in an enabled business vertical (FR-BIZ-001). No joins:
 * pick ids with takeProducts, which then loads what product cards need. `scopeCategoryIds` narrows further (a vertical page, a collection's verticals).
 */
export function visibleProducts(
  ds: DataSource,
  enabledCategoryIds: string[],
  scopeCategoryIds?: string[] | null,
): SelectQueryBuilder<Product> {
  let ids = enabledCategoryIds;
  if (scopeCategoryIds) ids = ids.filter((id) => scopeCategoryIds.includes(id));
  return ds
    .getRepository(Product)
    .createQueryBuilder('product')
    .where('product.status = :activeStatus', { activeStatus: ProductStatus.ACTIVE })
    .andWhere('product.categoryId IN (:...poolCategoryIds)', { poolCategoryIds: ids.length ? ids : [NONE] });
}

/** Units sold per product in paid, not cancelled orders: real sales only. */
const SALES_SQL = `(SELECT oi.product_id AS product_id, SUM(oi.quantity)::int AS units
  FROM order_items oi JOIN orders o ON o.id = oi.order_id
  WHERE o.payment_status = 'PAID' AND o.status <> 'CANCELLED' AND oi.product_id IS NOT NULL
  GROUP BY oi.product_id)`;

/** Adds an automatic collection's conditions and order. Every value is a parameter. */
export function applyRule(qb: SelectQueryBuilder<Product>, rule: CollectionRule): SelectQueryBuilder<Product> {
  if (rule.categoryIds?.length) qb.andWhere('product.categoryId IN (:...ruleCategoryIds)', { ruleCategoryIds: rule.categoryIds });
  if (rule.subcategoryIds?.length) qb.andWhere('product.subcategoryId IN (:...ruleSubcategoryIds)', { ruleSubcategoryIds: rule.subcategoryIds });
  if (rule.brands?.length) qb.andWhere('LOWER(product.brand) IN (:...ruleBrands)', { ruleBrands: rule.brands.map((b) => b.toLowerCase()) });
  if (rule.minPriceCents != null) qb.andWhere('product.basePriceCents >= :ruleMin', { ruleMin: rule.minPriceCents });
  if (rule.maxPriceCents != null) qb.andWhere('product.basePriceCents <= :ruleMax', { ruleMax: rule.maxPriceCents });
  if (rule.newWithinDays) {
    qb.andWhere(`product.createdAt >= now() - make_interval(days => :ruleDays)`, { ruleDays: rule.newWithinDays });
  }
  if (rule.onlyDiscounted) qb.andWhere('product.compareAtCents IS NOT NULL AND product.compareAtCents > product.basePriceCents');
  Object.entries(rule.attributes ?? {}).forEach(([key, values], i) => {
    if (!values?.length) return;
    const k = `ruleAttrKey${i}`;
    const v = `ruleAttrValues${i}`;
    qb.andWhere(
      new Brackets((w) =>
        w
          .where(`product.specifications ->> :${k} IN (:...${v})`)
          .orWhere(`(jsonb_typeof(product.specifications -> :${k}) = 'array' AND product.specifications -> :${k} ?| ARRAY[:...${v}]::text[])`)
          .orWhere(`EXISTS (SELECT 1 FROM product_variants rv WHERE rv.product_id = product.id AND rv.attributes ->> :${k} IN (:...${v}))`),
      ),
      { [k]: key, [v]: values },
    );
  });

  switch (rule.sort ?? 'FEATURED') {
    case 'BEST_SELLING':
      qb.innerJoin(SALES_SQL, 'sales', 'sales.product_id = product.id').orderBy('sales.units', 'DESC').addOrderBy('product.createdAt', 'DESC');
      break;
    case 'NEWEST':
      qb.orderBy('product.createdAt', 'DESC');
      break;
    case 'PRICE_ASC':
      qb.orderBy('product.basePriceCents', 'ASC');
      break;
    case 'PRICE_DESC':
      qb.orderBy('product.basePriceCents', 'DESC');
      break;
    case 'RATING':
      qb.orderBy('product.avgRating', 'DESC').addOrderBy('product.reviewCount', 'DESC');
      break;
    default:
      qb.orderBy('product.isFeatured', 'DESC').addOrderBy('product.avgRating', 'DESC');
  }
  return qb.addOrderBy('product.id', 'ASC');
}

/** The first `limit` products of a pool query, fully loaded, in the query's order. */
export async function takeProducts(qb: SelectQueryBuilder<Product>, limit: number): Promise<Product[]> {
  const rows = await qb.clone().select('product.id', 'id').limit(limit).getRawMany<{ id: string }>();
  return orderedByIds(qb.connection, rows.map((r) => r.id));
}

/** Full product rows for ids, in the given order (and only those still visible upstream). */
export async function orderedByIds(ds: DataSource, ids: string[]): Promise<Product[]> {
  if (!ids.length) return [];
  const rows = await ds.getRepository(Product).find({
    where: ids.map((id) => ({ id })),
    relations: ['category', 'subcategory', 'images', 'variants'],
    order: { images: { sortOrder: 'ASC' } },
  });
  const byId = new Map(rows.map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
}
