export interface SeedVariantDef {
  sku: string;
  attributes: Record<string, string>;
  priceInr: number;
  stockQuantity: number;
  lowStockThreshold?: number;
}

export interface SeedProductDef {
  categorySlug: string;
  subcategorySlug: string;
  title: string;
  slug: string;
  brand: string;
  shortDescription: string;
  description: string;
  priceInr: number;
  compareAtInr?: number;
  isFeatured?: boolean;
  avgRating: string;
  reviewCount: number;
  returnPolicyDays: number;
  warrantySummary?: string;
  specifications: Record<string, string | number | boolean | string[]>;
  highlights: string[];
  whatsInTheBox: string[];
  aPlusContent: { title: string; body: string }[];
  variants: SeedVariantDef[];
  /** Explicit ISBN-13 for OpenLibrary real book cover, local seed-assets file, or image pool tag */
  imageSource:
    | { kind: 'local'; file: string }
    | { kind: 'isbn'; isbn: string }
    | { kind: 'url'; url: string }
    | { kind: 'pool'; pool: string; index: number };
}

export function buildSku(prefix: string, idx: number, suffix: string): string {
  return `${prefix}-${String(idx).padStart(2, '0')}-${suffix}`
    .replace(/[^a-zA-Z0-9-]/g, '')
    .toUpperCase();
}
