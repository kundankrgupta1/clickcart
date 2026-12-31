/**
 * FR-BIZ-001 (master brief section 5): the five business verticals. Each is one existing root
 * category: no separate taxonomy, no copies of the category tree. A vertical only decides
 * visibility; attributes, SKUs, prices and stock stay with the catalogue.
 */
export const VERTICALS = [
  { key: 'fashion', name: 'Fashion & Clothing', categorySlug: 'clothing' },
  { key: 'electronics', name: 'Electronics', categorySlug: 'electronics' },
  { key: 'beauty', name: 'Beauty & Cosmetics', categorySlug: 'cosmetics' },
  { key: 'home-decor', name: 'Home & Décor', categorySlug: 'home-decor' },
  { key: 'books', name: 'Books', categorySlug: 'books' },
] as const;

export type VerticalKey = (typeof VERTICALS)[number]['key'];
export const VERTICAL_KEYS: readonly VerticalKey[] = VERTICALS.map((v) => v.key);
export const isVerticalKey = (k: unknown): k is VerticalKey => VERTICAL_KEYS.includes(k as VerticalKey);
export const verticalForCategorySlug = (slug: string): VerticalKey | null =>
  VERTICALS.find((v) => v.categorySlug === slug)?.key ?? null;
