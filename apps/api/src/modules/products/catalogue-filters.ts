import { BadRequestException } from '@nestjs/common';
import { DataSource, SelectQueryBuilder } from 'typeorm';
import { Category, CategoryAttributeField, Product, Subcategory } from '../../database/entities';
import { isFilterable } from './catalogue-rules';

/**
 * FR-CAT-003: storefront filtering on category attributes, without per-vertical tables.
 * Values live in products.specifications (product attributes) or product_variants.attributes
 * (variant options such as size); both are jsonb. Only filterable attributes of the listing's
 * category or subcategory can be used, and every key and value is passed as a parameter.
 */

export type AttributeFilter = string[] | { min?: number; max?: number };

const NUMERIC = `'^-?[0-9]+(\\.[0-9]+)?$'`;
const isRangeType = (f: CategoryAttributeField) => f.type === 'number' || f.type === 'measurement';

/** `filters` query parameter: JSON such as {"fabric":["Cotton"],"screenSize":{"min":40,"max":55}}. */
export function parseFilters(raw: string | undefined): Record<string, AttributeFilter> {
  if (!raw?.trim()) return {};
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BadRequestException('filters must be JSON, for example {"fabric":["Cotton"]}');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new BadRequestException('filters must be an object');
  const out: Record<string, AttributeFilter> = {};
  for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      const vals = v.map((x) => String(x)).filter(Boolean).slice(0, 50);
      if (vals.length) out[k] = vals;
    } else if (v && typeof v === 'object') {
      const { min, max } = v as { min?: unknown; max?: unknown };
      const r: { min?: number; max?: number } = {};
      if (min !== undefined && min !== null && min !== '') r.min = Number(min);
      if (max !== undefined && max !== null && max !== '') r.max = Number(max);
      if ([r.min, r.max].some((n) => n !== undefined && !Number.isFinite(n))) throw new BadRequestException(`filters.${k}: min and max must be numbers`);
      if (r.min !== undefined || r.max !== undefined) out[k] = r;
    } else {
      throw new BadRequestException(`filters.${k} must be a list of values or {min, max}`);
    }
  }
  return out;
}

/**
 * The attributes that apply to a listing: the subcategory's when one is chosen, otherwise the
 * category's plus all of its subcategories' (first definition of a key wins).
 */
export function listingAttributes(category: Category, subcategory: Subcategory | null): CategoryAttributeField[] {
  const lists = subcategory
    ? [subcategory.attributeSchema?.length ? subcategory.attributeSchema : category.attributeSchema]
    : [category.attributeSchema, ...(category.subcategories ?? []).map((s) => s.attributeSchema)];
  const byKey = new Map<string, CategoryAttributeField>();
  for (const f of lists.flat().filter(Boolean)) if (!byKey.has(f.key)) byKey.set(f.key, f);
  return [...byKey.values()].filter(isFilterable);
}

/** Adds one condition per filter to a products query (alias `product`). */
export function applyAttributeFilters(
  qb: SelectQueryBuilder<Product>,
  attributes: CategoryAttributeField[],
  filters: Record<string, AttributeFilter>,
) {
  const byKey = new Map(attributes.map((f) => [f.key, f]));
  Object.entries(filters).forEach(([key, value], i) => {
    const f = byKey.get(key);
    if (!f) throw new BadRequestException(`"${key}" is not a filter for this listing`);
    const k = `fk${i}`, v = `fv${i}`;
    if (isRangeType(f)) {
      if (Array.isArray(value)) throw new BadRequestException(`${f.label}: use {min, max}`);
      const num = `(CASE WHEN product.specifications->>:${k} ~ ${NUMERIC} THEN (product.specifications->>:${k})::numeric END)`;
      if (value.min !== undefined) qb.andWhere(`${num} >= :${v}min`, { [k]: key, [`${v}min`]: value.min });
      if (value.max !== undefined) qb.andWhere(`${num} <= :${v}max`, { [k]: key, [`${v}max`]: value.max });
      return;
    }
    if (!Array.isArray(value)) throw new BadRequestException(`${f.label}: choose one or more values`);
    if (f.variantAxis) {
      qb.andWhere(
        `EXISTS (SELECT 1 FROM product_variants fpv WHERE fpv.product_id = product.id AND fpv.is_active = TRUE AND fpv.attributes->>:${k} IN (:...${v}))`,
        { [k]: key, [v]: value },
      );
    } else if (f.type === 'multiselect') {
      qb.andWhere(
        `((jsonb_typeof(product.specifications->:${k}) = 'array' AND jsonb_exists_any(product.specifications->:${k}, ARRAY[:...${v}]::text[])) OR product.specifications->>:${k} IN (:...${v}))`,
        { [k]: key, [v]: value },
      );
    } else {
      qb.andWhere(`product.specifications->>:${k} IN (:...${v})`, { [k]: key, [v]: value });
    }
  });
}

export interface FilterFacet {
  key: string;
  label: string;
  type: CategoryAttributeField['type'];
  unit?: string;
  values?: string[];
  range?: { min: number; max: number };
}

/** The filters to show on a listing, with only the values that active products actually have. */
export async function listingFacets(
  ds: DataSource,
  attributes: CategoryAttributeField[],
  scope: { categoryId: string; subcategoryId?: string | null },
): Promise<FilterFacet[]> {
  const where = `p.status = 'ACTIVE' AND p.category_id = $2${scope.subcategoryId ? ' AND p.subcategory_id = $3' : ''}`;
  const params = (key: string) => [key, scope.categoryId, ...(scope.subcategoryId ? [scope.subcategoryId] : [])];
  const facets: FilterFacet[] = [];

  for (const f of attributes) {
    const base: FilterFacet = { key: f.key, label: f.label, type: f.type, ...(f.unit ? { unit: f.unit } : {}) };
    if (isRangeType(f)) {
      const [r] = await ds.query(
        `SELECT min(n) AS min, max(n) AS max FROM (SELECT CASE WHEN p.specifications->>$1 ~ ${NUMERIC} THEN (p.specifications->>$1)::numeric END AS n FROM products p WHERE ${where}) t`,
        params(f.key),
      );
      if (r?.min != null) facets.push({ ...base, range: { min: Number(r.min), max: Number(r.max) } });
      continue;
    }
    const sql = f.variantAxis
      ? `SELECT DISTINCT pv.attributes->>$1 AS v FROM product_variants pv JOIN products p ON p.id = pv.product_id WHERE pv.is_active = TRUE AND ${where} AND pv.attributes->>$1 IS NOT NULL`
      : f.type === 'multiselect'
        ? `SELECT DISTINCT x AS v FROM products p, LATERAL jsonb_array_elements_text(CASE WHEN jsonb_typeof(p.specifications->$1) = 'array' THEN p.specifications->$1 ELSE '[]'::jsonb END) x WHERE ${where}`
        : `SELECT DISTINCT p.specifications->>$1 AS v FROM products p WHERE ${where} AND p.specifications->>$1 IS NOT NULL`;
    const present: string[] = (await ds.query(sql, params(f.key))).map((r: { v: string }) => r.v).filter((v: string) => v !== '');
    if (!present.length) continue;
    // Keep the admin's order for listed values; anything else follows alphabetically.
    const order = new Map((f.options ?? []).map((o, i) => [o, i]));
    present.sort((a, b) => (order.get(a) ?? 1e6) - (order.get(b) ?? 1e6) || a.localeCompare(b));
    facets.push({ ...base, values: present });
  }
  return facets;
}
