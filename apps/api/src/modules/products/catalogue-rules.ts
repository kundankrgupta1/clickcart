import { CategoryAttributeField } from '../../database/entities/enums';

/**
 * Catalogue rules (Phase 1): attribute definitions (FR-CAT-001), attribute values
 * (FR-CAT-002), SKU combinations (FR-SKU-001/002) and per-SKU MRP (FR-SKU-003).
 * Pure functions: each returns a list of readable problems; an empty list means valid.
 */

export const ATTRIBUTE_TYPES = ['text', 'textarea', 'number', 'measurement', 'boolean', 'select', 'multiselect'] as const;
const KEY_RE = /^[a-z][a-zA-Z0-9]{0,39}$/;
const MAX_COMBINATIONS = 200;

const isActive = (f: CategoryAttributeField) => f.active !== false;

/**
 * FR-CAT-003: an active attribute is a storefront filter when `filterable` is true, or when it is
 * not set and the attribute is a single-select, multi-select or yes/no (sensible default; the
 * admin can switch it off with filterable: false).
 */
export const isFilterable = (f: CategoryAttributeField) =>
  isActive(f) && (f.filterable ?? (f.type === 'select' || f.type === 'multiselect' || f.type === 'boolean'));
const isNumeric = (v: unknown) =>
  (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
const isEmpty = (v: unknown) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

/** Problems in a list of attribute definitions (admin edits them per category / subcategory). */
export function checkAttributeDefinitions(fields: CategoryAttributeField[]): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  fields.forEach((f, i) => {
    const at = `Attribute ${i + 1}${f?.label ? ` (${f.label})` : ''}`;
    if (!f || typeof f !== 'object') return problems.push(`${at}: invalid definition`);
    if (!KEY_RE.test(f.key ?? '')) problems.push(`${at}: key must start with a lowercase letter and use only letters and digits (max 40)`);
    else if (seen.has(f.key)) problems.push(`${at}: key "${f.key}" is used twice`);
    seen.add(f.key);
    if (!f.label?.trim()) problems.push(`${at}: a label is required`);
    if (!ATTRIBUTE_TYPES.includes(f.type as (typeof ATTRIBUTE_TYPES)[number])) {
      problems.push(`${at}: type must be one of ${ATTRIBUTE_TYPES.join(', ')}`);
    }
    const hasOptions = Array.isArray(f.options) && f.options.length > 0;
    if ((f.type === 'select' || f.type === 'multiselect') && !hasOptions) problems.push(`${at}: list the allowed values`);
    if (hasOptions) {
      const opts = f.options!.map((o) => String(o).trim());
      if (opts.some((o) => !o)) problems.push(`${at}: allowed values cannot be empty`);
      if (new Set(opts.map((o) => o.toLowerCase())).size !== opts.length) problems.push(`${at}: allowed values must be unique`);
    }
    if (f.type === 'measurement' && !f.unit?.trim()) problems.push(`${at}: a measurement needs a unit (for example cm, inch, ml)`);
    if (f.variantAxis && f.type !== 'select') problems.push(`${at}: only single-select attributes can define variants`);
  });
  return problems;
}

/** Problems in a product's specification values for its category's attributes. */
export function checkSpecifications(fields: CategoryAttributeField[], specs: Record<string, unknown> | undefined): string[] {
  const problems: string[] = [];
  const values = specs ?? {};
  for (const f of fields.filter((x) => isActive(x) && !x.variantAxis)) {
    const v = values[f.key];
    if (isEmpty(v)) {
      if (f.required) problems.push(`${f.label} is required`);
      continue;
    }
    switch (f.type) {
      case 'number':
      case 'measurement':
        if (!isNumeric(v)) problems.push(`${f.label} must be a number${f.unit ? ` (in ${f.unit})` : ''}`);
        break;
      case 'boolean':
        if (typeof v !== 'boolean' && v !== 'true' && v !== 'false') problems.push(`${f.label} must be yes or no`);
        break;
      case 'select':
        if (f.options?.length && !f.options.includes(String(v))) problems.push(`${f.label} must be one of: ${f.options.join(', ')}`);
        break;
      case 'multiselect': {
        const list = Array.isArray(v) ? v.map(String) : String(v).split(',').map((s) => s.trim()).filter(Boolean);
        const bad = f.options?.length ? list.filter((x) => !f.options!.includes(x)) : [];
        if (bad.length) problems.push(`${f.label}: ${bad.join(', ')} not allowed (choose from ${f.options!.join(', ')})`);
        break;
      }
      default:
        if (typeof v !== 'string' && typeof v !== 'number') problems.push(`${f.label} must be text`);
    }
  }
  return problems;
}

export interface VariantInput {
  sku: string;
  attributes?: Record<string, string>;
  priceCents: number;
  mrpCents?: number | null;
  barcode?: string | null;
  isActive?: boolean;
}

/** The same combination always gives the same key, whatever the order of attributes. */
export const combinationKey = (attrs: Record<string, string> | undefined) =>
  JSON.stringify(
    Object.keys(attrs ?? {})
      .sort()
      .map((k) => [k, String(attrs![k]).trim()]),
  );

/**
 * Problems in the variants of one product. A variant's own MRP must be at least its price.
 * Without its own MRP a variant falls back to the product MRP only for display, and only when
 * that MRP is not below the variant's price (see effectiveMrpCents).
 */
export function checkVariants(fields: CategoryAttributeField[], variants: VariantInput[]): string[] {
  const problems: string[] = [];
  if (!variants?.length) return ['At least one variant (SKU) is required'];
  const axes = fields.filter((f) => isActive(f) && f.variantAxis);
  const skus = new Map<string, number>();
  const combos = new Map<string, string>();
  const barcodes = new Map<string, string>();

  variants.forEach((v, i) => {
    const sku = (v.sku ?? '').trim().toUpperCase();
    const label = sku || `Variant ${i + 1}`;
    if (!/^[A-Z0-9][A-Z0-9._-]{1,63}$/.test(sku)) problems.push(`${label}: SKU must be 2-64 characters of letters, digits, dot, dash or underscore`);
    if (skus.has(sku)) problems.push(`SKU ${sku} is used twice`);
    skus.set(sku, i);

    for (const ax of axes) {
      const val = v.attributes?.[ax.key];
      if (isEmpty(val)) problems.push(`${label}: choose a ${ax.label}`);
      else if (ax.options?.length && !ax.options.includes(String(val))) problems.push(`${label}: ${ax.label} "${val}" is not an allowed value`);
    }
    const key = combinationKey(v.attributes);
    const other = combos.get(key);
    if (other) problems.push(`${label} has the same options as ${other}; each combination can be sold only once`);
    else combos.set(key, label);

    if (v.barcode) {
      const b = v.barcode.trim();
      if (!/^[0-9A-Za-z-]{4,64}$/.test(b)) problems.push(`${label}: barcode must be 4-64 letters or digits`);
      if (barcodes.has(b)) problems.push(`${label}: barcode ${b} is also used by ${barcodes.get(b)}`);
      barcodes.set(b, label);
    }

    if (!Number.isInteger(v.priceCents) || v.priceCents <= 0) problems.push(`${label}: selling price must be more than zero`);
    if (v.mrpCents != null) {
      if (!Number.isInteger(v.mrpCents) || v.mrpCents <= 0) problems.push(`${label}: MRP must be more than zero`);
      else if (v.priceCents > v.mrpCents) problems.push(`${label}: selling price cannot be higher than its MRP`);
    }
  });
  return problems;
}

/**
 * The MRP to show for a variant: its own MRP, else the product MRP when that is not below the
 * variant's price; null means "no MRP to show" (never show a price above the MRP as a discount).
 */
export function effectiveMrpCents(variant: { priceCents: number; mrpCents?: number | null }, productMrpCents: number | null | undefined): number | null {
  if (variant.mrpCents != null) return variant.mrpCents;
  return productMrpCents != null && productMrpCents >= variant.priceCents ? productMrpCents : null;
}

/** Product-level prices: selling price above zero and not above the MRP. */
export function checkProductPrice(basePriceCents: number, compareAtCents: number | null | undefined): string[] {
  const p: string[] = [];
  if (!Number.isInteger(basePriceCents) || basePriceCents <= 0) p.push('Selling price must be more than zero');
  if (compareAtCents != null && compareAtCents < basePriceCents) p.push('MRP cannot be lower than the selling price');
  return p;
}

export interface GeneratedCombination {
  attributes: Record<string, string>;
  sku: string;
  exists: boolean;
}

const skuPart = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]+/g, '').slice(0, 6) || 'X';

/**
 * FR-SKU-001: every combination of the chosen values (cartesian product), marking the ones the
 * product already has. The admin then picks which to create; nothing is created here.
 */
export function generateCombinations(
  fields: CategoryAttributeField[],
  chosen: Record<string, string[]>,
  existing: Array<{ sku: string; attributes: Record<string, string> }>,
  skuPrefix: string,
): { combinations: GeneratedCombination[]; problems: string[] } {
  const problems: string[] = [];
  const axes = fields.filter((f) => isActive(f) && f.variantAxis);
  if (!axes.length) return { combinations: [], problems: ['This category has no variant options (such as size or colour)'] };

  const lists: Array<{ key: string; values: string[] }> = [];
  for (const ax of axes) {
    const values = [...new Set((chosen[ax.key] ?? []).map((x) => String(x).trim()).filter(Boolean))];
    if (!values.length) problems.push(`Choose at least one ${ax.label}`);
    const bad = ax.options?.length ? values.filter((x) => !ax.options!.includes(x)) : [];
    if (bad.length) problems.push(`${ax.label}: ${bad.join(', ')} not allowed`);
    lists.push({ key: ax.key, values });
  }
  const count = lists.reduce((n, l) => n * Math.max(l.values.length, 1), 1);
  if (count > MAX_COMBINATIONS) problems.push(`That makes ${count} combinations; choose fewer values (at most ${MAX_COMBINATIONS})`);
  if (problems.length) return { combinations: [], problems };

  let combos: Record<string, string>[] = [{}];
  for (const l of lists) combos = combos.flatMap((c) => l.values.map((v) => ({ ...c, [l.key]: v })));

  const existingByKey = new Map(existing.map((e) => [combinationKey(e.attributes), e.sku]));
  const usedSkus = new Set(existing.map((e) => e.sku.toUpperCase()));
  const prefix = skuPrefix.toUpperCase().replace(/[^A-Z0-9-]+/g, '').slice(0, 24) || 'SKU';
  const combinations = combos.map((attributes) => {
    const have = existingByKey.get(combinationKey(attributes));
    if (have) return { attributes, sku: have, exists: true };
    let sku = [prefix, ...lists.map((l) => skuPart(attributes[l.key]))].join('-');
    for (let n = 2; usedSkus.has(sku); n++) sku = `${sku.replace(/-\d+$/, '')}-${n}`;
    usedSkus.add(sku);
    return { attributes, sku, exists: false };
  });
  return { combinations, problems };
}
