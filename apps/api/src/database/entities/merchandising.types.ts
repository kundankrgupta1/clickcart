/**
 * FR-MER-001 / FR-STF-001 shared shapes. Stored as jsonb; the API validates and cleans them, so
 * admins never write JSON themselves.
 */

/** Where a banner, card or tile leads. Resolved and checked on the server before rendering. */
export type LinkTarget =
  | { type: 'CATEGORY'; slug: string }
  | { type: 'SUBCATEGORY'; categorySlug: string; slug: string }
  | { type: 'BRAND'; brand: string }
  | { type: 'COLLECTION'; slug: string }
  | { type: 'LISTING'; category?: string; subcategory?: string; brand?: string; maxPrice?: number }
  | { type: 'PRODUCT'; slug: string }
  | { type: 'CAMPAIGN'; slug: string }
  | { type: 'VERTICAL'; key: string };

export const LINK_TYPES = ['CATEGORY', 'SUBCATEGORY', 'BRAND', 'COLLECTION', 'LISTING', 'PRODUCT', 'CAMPAIGN', 'VERTICAL'] as const;

/** Automatic collection rule: simple, structured conditions, all of which must hold. */
export interface CollectionRule {
  /** Only these root categories (ids). Empty = any. */
  categoryIds?: string[];
  subcategoryIds?: string[];
  brands?: string[];
  /** Selling price range in paise, inclusive. */
  minPriceCents?: number;
  maxPriceCents?: number;
  /** Products added in the last N days. */
  newWithinDays?: number;
  /** Only products whose MRP is above the selling price (a real discount). */
  onlyDiscounted?: boolean;
  /** Attribute values, e.g. { season: ['Winter'] }: any listed value matches. */
  attributes?: Record<string, string[]>;
  /** BEST_SELLING ranks by units in paid orders and keeps only products that have sold. */
  sort?: CollectionSort;
}

export const COLLECTION_SORTS = ['FEATURED', 'NEWEST', 'BEST_SELLING', 'PRICE_ASC', 'PRICE_DESC', 'RATING'] as const;
export type CollectionSort = (typeof COLLECTION_SORTS)[number];

export interface BannerItem {
  imageUrl: string;
  imageR2Key?: string;
  title?: string;
  subtitle?: string;
  badge?: string;
  link?: LinkTarget;
}

/** Per-layout settings; only the fields of the section's layout are kept. */
export interface SectionConfig {
  /** Banner layouts. */
  items?: BannerItem[];
  /** HERO_SLIDER: use the Hero Slider Banners (existing CMS) instead of own items. */
  useHeroBanners?: boolean;
  /** Product layouts: a collection, or hand-picked products. */
  collectionId?: string;
  productIds?: string[];
  limit?: number;
  /** CATEGORY_TILES: chosen tiles; none = the page's departments or subcategories. */
  categoryIds?: string[];
  subcategoryIds?: string[];
  /** COLLECTION_CARDS. */
  collectionIds?: string[];
  /** BRAND_SPOTLIGHT. */
  brand?: string;
  imageUrl?: string;
  imageR2Key?: string;
  /** CAMPAIGN_SHOWCASE: campaign page ids; none = every live campaign. */
  campaignIds?: string[];
}
