import { CategoryAttributeField } from '../../database/entities/enums';
import { checkSpecifications, checkVariants, combinationKey } from '../products/catalogue-rules';

/**
 * FR-CAT-IMPORT: pure rules for bulk product import (Excel / CSV / reviewed PDF rows). Nothing
 * here touches the database, so the same checks run on validate and again on commit.
 *
 * A row with an error is skipped; it never blocks the other rows. A product that is valid but
 * incomplete (no brand, description, GST slab, HSN/SAC code, or a required attribute) is created
 * as a DRAFT, so it can be finished in the product editor.
 */

export const GST_SLAB_PERCENTS = [0, 5, 12, 18, 28] as const;
export const MAX_IMPORT_ROWS = 2000;
const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._-]{1,63}$/;

/** One row as the browser read it; every cell is text. */
export interface RawImportRow {
  rowNumber: number;
  title?: string;
  category?: string;
  brand?: string;
  sku?: string;
  sellingPrice?: string;
  mrp?: string;
  stockQty?: string;
  hsnCode?: string;
  gstSlab?: string;
  description?: string;
  attributes?: string;
}

export interface CategoryRef {
  id: string;
  name: string;
  slug: string;
  enabled: boolean;
  attributeSchema: CategoryAttributeField[];
  subcategories: Array<{ id: string; name: string; slug: string; attributeSchema: CategoryAttributeField[] }>;
}

export interface ParsedRow {
  rowNumber: number;
  title: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  subcategoryId: string | null;
  schema: CategoryAttributeField[];
  sku: string;
  priceCents: number;
  mrpCents: number | null;
  stockQty: number;
  hsnCode: string | null;
  gstRateBps: number | null;
  description: string;
  variantAttributes: Record<string, string>;
  specifications: Record<string, string>;
}

export interface RowResult {
  rowNumber: number;
  sku: string | null;
  title: string | null;
  status: 'OK' | 'ERROR';
  errors: string[];
  warnings: string[];
  productKey: string | null;
}

export interface PlannedProduct {
  key: string;
  title: string;
  brand: string;
  categoryId: string;
  categoryName: string;
  subcategoryId: string | null;
  description: string;
  hsnCode: string | null;
  gstRateBps: number | null;
  basePriceCents: number;
  compareAtCents: number | null;
  specifications: Record<string, string>;
  status: 'ACTIVE' | 'DRAFT';
  draftReasons: string[];
  rows: ParsedRow[];
}

export interface ImportPlan {
  rows: RowResult[];
  products: PlannedProduct[];
  summary: { rows: number; validRows: number; errorRows: number; products: number; active: number; drafts: number; units: number };
}

const clean = (v: unknown) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim());

/** "₹1,299.50", "1299.5" → 129950 paise. Empty → null. */
export function parseRupees(v: string | undefined): number | null | 'invalid' {
  const s = clean(v).replace(/^(rs\.?|inr|₹)\s*/i, '').replace(/,/g, '');
  if (!s) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return 'invalid';
  return Math.round(Number(s) * 100);
}

/** "18", "18%", "18.0 %", 0.18 → 1800 bps. Empty → null. */
export function parseGstSlab(v: string | undefined): number | null | 'invalid' {
  const s = clean(v).replace(/\s*%$/, '');
  if (!s) return null;
  // Excel percentage cells read without their format arrive as fractions: 0.18 = 18%.
  const fraction = /^0?\.\d{1,2}$/.test(s) ? Math.round(Number(s) * 100) : null;
  if (fraction === null && !/^\d+(\.0+)?$/.test(s)) return 'invalid';
  const pct = fraction ?? Number(s);
  return (GST_SLAB_PERCENTS as readonly number[]).includes(pct) ? pct * 100 : 'invalid';
}

/** HSN (goods) or SAC (services): 4, 6 or 8 digits; spaces and dots are ignored. Empty → null. */
export function parseHsn(v: string | undefined): string | null | 'invalid' {
  const s = clean(v).replace(/[\s.]/g, '');
  if (!s) return null;
  return /^(\d{4}|\d{6}|\d{8})$/.test(s) ? s : 'invalid';
}

/** Whole units, 0 or more. Empty → 0. */
export function parseQty(v: string | undefined): number | 'invalid' {
  const s = clean(v).replace(/,/g, '');
  if (!s) return 0;
  return /^\d+$/.test(s) && Number(s) <= 1_000_000 ? Number(s) : 'invalid';
}

/** "Size: M; Colour: Black | Material=Cotton" → [['Size','M'], ['Colour','Black'], ['Material','Cotton']]. */
export function parseAttributes(v: string | undefined): Array<[string, string]> | 'invalid' {
  const s = clean(v);
  if (!s) return [];
  const out: Array<[string, string]> = [];
  for (const part of s.split(/[;|\n]/).map((p) => p.trim()).filter(Boolean)) {
    const m = /^([^:=]+)[:=](.+)$/.exec(part);
    if (!m) return 'invalid';
    out.push([m[1].trim(), m[2].trim()]);
  }
  return out;
}

/** "Clothing" or "Clothing > Men": by name or slug, ignoring case. */
export function resolveCategory(v: string | undefined, categories: CategoryRef[]) {
  const [catPart, subPart] = clean(v).split(/\s*[>/]\s*/);
  const norm = (x: string) => x.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
  const category = categories.find((c) => norm(c.name) === norm(catPart ?? '') || norm(c.slug) === norm(catPart ?? ''));
  if (!category) return { error: `Category "${clean(v)}" was not found. Use one of: ${categories.map((c) => c.name).join(', ')}` };
  if (!subPart) return { category, subcategory: null };
  const subcategory = category.subcategories.find((s) => norm(s.name) === norm(subPart) || norm(s.slug) === norm(subPart));
  if (!subcategory) return { error: `"${subPart}" is not a subcategory of ${category.name}` };
  return { category, subcategory };
}

export const productKey = (categoryId: string, subcategoryId: string | null, brand: string, title: string) =>
  [categoryId, subcategoryId ?? '', brand.toLowerCase(), title.toLowerCase()].join('|');

/**
 * Checks every row and groups the good ones into products. Rows with the same category, brand and
 * title are SKUs (variants) of one product. `existingSkus` are SKUs already in the catalogue.
 */
export function planImport(
  raw: RawImportRow[],
  categories: CategoryRef[],
  existingSkus: Set<string>,
  opts: { warehouseChosen: boolean; publishComplete: boolean },
): ImportPlan {
  const results: RowResult[] = [];
  const parsed: Array<{ row: ParsedRow; result: RowResult }> = [];
  const skusInFile = new Map<string, number>();

  for (const r of raw) {
    const errors: string[] = [];
    const warnings: string[] = [];
    const title = clean(r.title);
    const sku = clean(r.sku).toUpperCase();
    const result: RowResult = { rowNumber: r.rowNumber, sku: sku || null, title: title || null, status: 'OK', errors, warnings, productKey: null };
    results.push(result);

    if (!title) errors.push('Product Title is required');
    else if (title.length > 220) errors.push('Product Title is longer than 220 characters');
    if (clean(r.brand).length > 120) errors.push('Brand is longer than 120 characters');
    if (!sku) errors.push('SKU is required');
    else if (!SKU_PATTERN.test(sku)) errors.push('SKU must be 2-64 letters, digits, dot, dash or underscore');
    else if (existingSkus.has(sku)) errors.push(`SKU ${sku} already exists in the catalogue`);
    else if (skusInFile.has(sku)) errors.push(`SKU ${sku} is also on row ${skusInFile.get(sku)}`);
    if (sku && !skusInFile.has(sku)) skusInFile.set(sku, r.rowNumber);

    const cat = clean(r.category) ? resolveCategory(r.category, categories) : { error: 'Category is required' };
    if ('error' in cat) errors.push(cat.error!);
    else if (!cat.category.enabled) errors.push(`${cat.category.name} belongs to a business vertical that is switched off`);

    const price = parseRupees(r.sellingPrice);
    if (price === null) errors.push('Selling Price is required');
    else if (price === 'invalid' || price <= 0) errors.push(`Selling Price "${clean(r.sellingPrice)}" is not a valid amount in rupees`);
    const mrp = parseRupees(r.mrp);
    if (mrp === 'invalid') errors.push(`MRP "${clean(r.mrp)}" is not a valid amount in rupees`);
    else if (mrp !== null && typeof price === 'number' && mrp < price) errors.push('MRP cannot be lower than the Selling Price');

    const qty = parseQty(r.stockQty);
    if (qty === 'invalid') errors.push(`Stock Quantity "${clean(r.stockQty)}" must be a whole number, 0 or more`);
    else if (qty > 0 && !opts.warehouseChosen) errors.push('Choose the warehouse that receives the stock');

    const hsn = parseHsn(r.hsnCode);
    if (hsn === 'invalid') errors.push(`HSN/SAC Code "${clean(r.hsnCode)}" must be 4, 6 or 8 digits`);
    const slab = parseGstSlab(r.gstSlab);
    if (slab === 'invalid') errors.push(`GST Slab "${clean(r.gstSlab)}" must be one of ${GST_SLAB_PERCENTS.map((p) => `${p}%`).join(', ')}`);

    const attrs = parseAttributes(r.attributes);
    if (attrs === 'invalid') errors.push('Attributes must look like "Size: M; Colour: Black"');

    if (errors.length || 'error' in cat) {
      result.status = 'ERROR';
      continue;
    }
    const { category, subcategory } = cat as { category: CategoryRef; subcategory: CategoryRef['subcategories'][number] | null };
    const schema = subcategory?.attributeSchema?.length ? subcategory.attributeSchema : category.attributeSchema ?? [];
    const variantAttributes: Record<string, string> = {};
    const specifications: Record<string, string> = {};
    for (const [k, v] of attrs as Array<[string, string]>) {
      const field = schema.find((f) => f.key.toLowerCase() === k.toLowerCase() || f.label.toLowerCase() === k.toLowerCase());
      if (!field) {
        specifications[k] = v;
        warnings.push(`"${k}" is not an attribute of ${category.name}; kept as an extra specification`);
      } else if (field.variantAxis) variantAttributes[field.key] = v;
      else specifications[field.key] = v;
    }
    const brand = clean(r.brand);
    const row: ParsedRow = {
      rowNumber: r.rowNumber,
      title,
      brand,
      categoryId: category.id,
      categoryName: subcategory ? `${category.name} > ${subcategory.name}` : category.name,
      subcategoryId: subcategory?.id ?? null,
      schema,
      sku,
      priceCents: price as number,
      mrpCents: mrp as number | null,
      stockQty: qty as number,
      hsnCode: hsn as string | null,
      gstRateBps: slab as number | null,
      description: clean(r.description),
      variantAttributes,
      specifications,
    };
    result.productKey = productKey(row.categoryId, row.subcategoryId, brand, title);
    parsed.push({ row, result });
  }

  // Group into products; product-level cells must agree across a product's rows.
  const groups = new Map<string, Array<{ row: ParsedRow; result: RowResult }>>();
  for (const p of parsed) {
    const list = groups.get(p.result.productKey!) ?? [];
    list.push(p);
    groups.set(p.result.productKey!, list);
  }

  const products: PlannedProduct[] = [];
  for (const [key, members] of groups) {
    const first = members[0].row;
    const accepted: typeof members = [];
    const combos = new Map<string, number>();
    for (const m of members) {
      const { row, result } = m;
      for (const [field, label] of [['hsnCode', 'HSN/SAC Code'], ['gstRateBps', 'GST Slab'], ['description', 'Description']] as const) {
        const mine = row[field];
        const theirs = accepted.map((a) => a.row[field]).find((x) => x != null && x !== '');
        if (mine != null && mine !== '' && theirs != null && mine !== theirs) {
          result.errors.push(`${label} differs from the other rows of "${row.title}"; a product has one ${label}`);
        }
      }
      const combo = combinationKey(row.variantAttributes);
      if (combos.has(combo)) {
        result.errors.push(
          Object.keys(row.variantAttributes).length
            ? `Same options as row ${combos.get(combo)}; each combination is sold once`
            : `Same product as row ${combos.get(combo)} with no options (such as Size or Colour) to tell the SKUs apart`,
        );
      }
      if (result.errors.length) {
        result.status = 'ERROR';
        result.productKey = null;
        continue;
      }
      combos.set(combo, row.rowNumber);
      accepted.push(m);
    }
    if (!accepted.length) continue;

    const rows = accepted.map((a) => a.row);
    const pick = <K extends 'hsnCode' | 'gstRateBps' | 'description'>(f: K) => rows.map((r) => r[f]).find((x) => x != null && x !== '') ?? null;
    const description = (pick('description') as string | null) ?? '';
    const hsnCode = pick('hsnCode') as string | null;
    const gstRateBps = pick('gstRateBps') as number | null;
    const specifications = Object.assign({}, ...rows.map((r) => r.specifications)) as Record<string, string>;
    const cheapest = rows.reduce((a, b) => (b.priceCents < a.priceCents ? b : a));

    const draftReasons: string[] = [];
    if (!first.brand) draftReasons.push('No brand');
    if (!description) draftReasons.push('No description');
    if (gstRateBps == null) draftReasons.push('No GST slab');
    if (!hsnCode) draftReasons.push('No HSN/SAC code');
    const catalogueProblems = [
      ...checkSpecifications(first.schema, specifications),
      ...checkVariants(
        first.schema,
        rows.map((r) => ({ sku: r.sku, attributes: r.variantAttributes, priceCents: r.priceCents, mrpCents: r.mrpCents })),
      ),
    ];
    draftReasons.push(...catalogueProblems);
    if (!opts.publishComplete && !draftReasons.length) draftReasons.push('Import chosen as draft');

    const status = draftReasons.length ? 'DRAFT' : 'ACTIVE';
    for (const a of accepted) {
      if (status === 'DRAFT') a.result.warnings.push(`Saved as a draft: ${draftReasons.join('; ')}`);
    }
    products.push({
      key,
      title: first.title,
      brand: first.brand,
      categoryId: first.categoryId,
      categoryName: first.categoryName,
      subcategoryId: first.subcategoryId,
      description,
      hsnCode,
      gstRateBps,
      basePriceCents: cheapest.priceCents,
      compareAtCents: cheapest.mrpCents,
      specifications,
      status,
      draftReasons,
      rows,
    });
  }

  const validRows = results.filter((r) => r.status === 'OK').length;
  return {
    rows: results,
    products,
    summary: {
      rows: results.length,
      validRows,
      errorRows: results.length - validRows,
      products: products.length,
      active: products.filter((p) => p.status === 'ACTIVE').length,
      drafts: products.filter((p) => p.status === 'DRAFT').length,
      units: products.reduce((n, p) => n + p.rows.reduce((m, r) => m + r.stockQty, 0), 0),
    },
  };
}

/** First sentence of the description, at most 160 characters, for the listing card. */
export function shortDescriptionOf(description: string, title: string): string {
  const base = description || title;
  const first = base.split(/(?<=[.!?])\s/)[0] ?? base;
  return first.length > 160 ? `${first.slice(0, 157).trimEnd()}…` : first;
}
