export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type OrderStatus =
  /** Stock held while the customer pays; becomes ORDER_PLACED when the payment is confirmed. */
  | 'PAYMENT_PENDING'
  | 'ORDER_PLACED'
  | 'PACKED'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';
/** COD: Cash on Delivery (Phase 8), where every product and the courier zone allow it. */
export type PaymentProvider = 'RAZORPAY' | 'COD';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface CategoryAttributeField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'measurement' | 'select' | 'multiselect' | 'boolean' | 'textarea';
  options?: string[];
  required?: boolean;
  variantAxis?: boolean;
  placeholder?: string;
  group?: string;
  unit?: string;
  /** Shown as a storefront filter (default: selects and yes/no). */
  filterable?: boolean;
  /** false = retired: kept on old products, hidden from new entry and filters. */
  active?: boolean;
}

export interface Subcategory {
  id: string;
  categoryId: string;
  name: string;
  slug: string;
  description: string | null;
  attributeSchema: CategoryAttributeField[];
  displayOrder: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  iconName: string | null;
  imageUrl?: string | null;
  attributeSchema: CategoryAttributeField[];
  subcategories?: Subcategory[];
  displayOrder: number;
  /** FR-BIZ-001: the business vertical this root category represents, if any. */
  vertical?: string | null;
  isActive?: boolean;
}

export interface ProductImage {
  id: string;
  r2Key: string;
  url: string;
  altText: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ProductVariant {
  id: string;
  sku: string;
  attributes: Record<string, string>;
  priceCents: number;
  stockQuantity: number;
  reservedQuantity: number;
  lowStockThreshold: number;
  isActive: boolean;
  /** Per-SKU MRP in paise; null = falls back to the product MRP when not below the price. */
  mrpCents?: number | null;
  barcode?: string | null;
  weightGrams?: number | null;
  hsnCode?: string | null;
  hsnOverrideReason?: string | null;
}

/** GET /products/filters: one facet per filterable attribute of a listing. */
export interface FilterFacet {
  key: string;
  label: string;
  type: CategoryAttributeField['type'];
  unit?: string;
  values?: string[];
  range?: { min: number; max: number };
}

export interface ProductReview {
  id: string;
  authorName: string;
  rating: number;
  title: string;
  comment: string;
  isVerifiedBuyer: boolean;
  helpfulCount: number;
  createdAt: string;
}

export interface ProductQuestion {
  id: string;
  askedBy: string;
  question: string;
  answer: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
  createdAt: string;
}

export interface APlusBlock {
  title: string;
  body: string;
  imageUrl?: string;
  layout?: 'left-image' | 'right-image' | 'banner';
}

export interface Product {
  id: string;
  categoryId: string;
  category?: Category;
  subcategoryId?: string | null;
  subcategory?: Subcategory | null;
  title: string;
  slug: string;
  brand: string;
  shortDescription: string;
  description: string;
  basePriceCents: number;
  compareAtCents: number | null;
  currency: string;
  status: ProductStatus;
  specifications: Record<string, string | number | boolean | string[]>;
  highlights: string[];
  whatsInTheBox: string[];
  aPlusContent: APlusBlock[];
  /** Days after delivery to ask for a return or replacement (FR-RET-001). */
  returnPolicyDays: number;
  /** Returnable for a refund / replaceable, set per product by the admin. */
  returnable?: boolean;
  replaceable?: boolean;
  warrantySummary: string | null;
  hsnCode?: string | null;
  /** GST slab in basis points (1800 = 18%); null = not chosen yet. */
  gstRateBps?: number | null;
  avgRating: string;
  reviewCount: number;
  isFeatured: boolean;
  /** Shipping profile */
  deadWeightGrams?: number;
  lengthCm?: number;
  breadthCm?: number;
  heightCm?: number;
  isFragile?: boolean;
  codAllowed?: boolean;
  minPrepDays?: number;
  images: ProductImage[];
  variants: ProductVariant[];
  reviews?: ProductReview[];
  questions?: ProductQuestion[];
}

export interface SearchSuggestion {
  id: string;
  title: string;
  slug: string;
  brand: string;
  categoryName: string;
  categorySlug: string;
  basePriceCents: number;
  imageUrl: string | null;
}

export interface CartLineItem {
  variantId: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  brand: string;
  sku: string;
  attributes: Record<string, string>;
  unitPriceCents: number;
  quantity: number;
  maxStock: number;
  imageUrl: string;
}

export interface OrderItem {
  id: string;
  shipmentId?: string | null;
  warehouseId?: string | null;
  categoryName: string;
  productTitle: string;
  sku: string;
  variantAttributes: Record<string, string>;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
  discountCents: number;
  /** GST included in this line. */
  taxCents: number;
  taxRateBps: number | null;
  /** Set on the free replacement line: the original line it replaces. */
  replacementOfItemId?: string | null;
}

export interface OrderStatusStep {
  id: string;
  status: OrderStatus;
  note: string | null;
  location: string | null;
  notifiedEmail: boolean;
  createdAt: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerEmail: string;
  customerName: string;
  shippingAddress: {
    fullName: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    stateProvince: string;
    postalCode?: string;
    countryCode: string;
  };
  currency: string;
  subtotalCents: number;
  shippingCents: number;
  taxCents: number;
  /** Order-level discount in paise. */
  discountCents: number;
  /** true: GST is included in the amounts (orders since 2026-12-30); false: it was added on top. */
  pricesIncludeTax: boolean;
  /** Coupon used on the order (orders since 2026-12-31). */
  couponCode?: string | null;
  /** Shipping taken off by a free-shipping promotion. */
  shippingDiscountCents?: number;
  totalCents: number;
  status: OrderStatus;
  paymentProvider: PaymentProvider;
  paymentStatus: PaymentStatus;
  paymentReference: string | null;
  /** Admin views only (Phase 6). */
  gatewayPaymentId?: string | null;
  paidAt?: string | null;
  paymentConfirmedVia?: 'CLIENT_CALLBACK' | 'WEBHOOK' | 'COD_REMITTANCE' | null;
  /** Refunds that reached the customer, in paise. */
  refundedCents?: number;
  /** COD: cash the courier collected and paid over, and its reference. */
  codCollectedCents?: number | null;
  codRemittanceRef?: string | null;
  paymentIssue?: 'PAID_AFTER_CANCELLATION' | 'AMOUNT_MISMATCH' | null;
  courierName: string | null;
  trackingNumber: string | null;
  estimatedDeliveryAt: string | null;
  items: OrderItem[];
  statusHistory: OrderStatusStep[];
  /** Warehouse parcels (split shipments); empty for orders placed before routing. */
  shipments?: OrderShipment[];
  createdAt: string;
}

export interface LowStockAlert {
  variantId: string;
  sku: string;
  attributes: Record<string, string>;
  stockQuantity: number;
  reservedQuantity: number;
  availableQuantity: number;
  lowStockThreshold: number;
  severity: 'OUT_OF_STOCK' | 'LOW_STOCK';
  product: {
    id: string;
    title: string;
    slug: string;
    brand: string;
    categoryName: string;
  };
}

export interface AnalyticsOverview {
  kpis: {
    totalRevenueCents: number;
    totalOrders: number;
    averageOrderValueCents: number;
    activeCustomers: number;
  };
  categoryPerformance: Array<{
    category: string;
    revenueCents: number;
    units: number;
  }>;
  revenueSeries: Array<{
    date: string;
    revenueCents: number;
    orders: number;
  }>;
}

export interface SalesReportRow {
  orderNumber: string;
  date: string;
  customerName: string;
  category: string;
  productTitle: string;
  sku: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  status: OrderStatus;
  currency: string;
}

/** Storefront customer account (`users` table). Staff accounts are separate (`admins`). */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  accountType?: 'user';
  phone?: string | null;
}

/** Internal account roles (`admins` table). */
export type AdminRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'INVENTORY' | 'PICKER' | 'PACKER' | 'DISPATCHER';

/** Admin-panel account (SUPER_ADMIN / ADMIN). */
export interface AdminAccount {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  warehouseId: string | null;
}

export type HeroLinkType = 'CATEGORY' | 'BRAND' | 'PRODUCTS';

export interface HeroBanner {
  id: string;
  title: string;
  subtitle: string | null;
  badgeText: string | null;
  imageR2Key: string;
  imageUrl: string;
  linkType: HeroLinkType;
  targetCategorySlug: string | null;
  targetBrand: string | null;
  targetProductIds: string[];
  sortOrder: number;
  isActive: boolean;
  targetUrl: string;
  linkedProducts?: Array<{
    id: string;
    title: string;
    slug: string;
    brand: string;
    basePriceCents: number;
  }>;
}

export interface UserAddress {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  stateProvince: string;
  postalCode: string | null;
  countryCode: string;
  isDefault: boolean;
  createdAt: string;
}

export type PaymentMethodType = 'CARD' | 'UPI' | 'NETBANKING';

export interface UserPaymentMethod {
  id: string;
  type: PaymentMethodType;
  label: string;
  cardBrand: string | null;
  last4: string | null;
  expiryMonth: number | null;
  expiryYear: number | null;
  cardholderName: string | null;
  upiId: string | null;
  bankName: string | null;
  isDefault: boolean;
  createdAt: string;
}

export interface UserGiftCard {
  id: string;
  code: string;
  originalAmountCents: number;
  balanceCents: number;
  currency: string;
  note: string | null;
  redeemedAt: string | null;
  expiresAt: string;
  isActive: boolean;
  createdAt: string;
}

export interface GiftCardWallet {
  totalBalanceCents: number;
  cards: UserGiftCard[];
}

export interface BuyAgainItem {
  product: Product;
  lastOrderedAt: string;
  lastOrderNumber: string;
  timesOrderedInLast3: number;
}

export interface RecentActivityItem {
  id: string;
  visitCount: number;
  lastVisitedAt: string;
  product: Product;
}

export interface CustomerProfileSummary {
  user: AuthUser & { createdAt: string };
  stats: {
    ordersCount: number;
    addressesCount: number;
    paymentMethodsCount: number;
    giftCardBalanceCents: number;
    wishlistCount: number;
    activityCount: number;
  };
}

// ---------------------------------------------------------------- delivery & fulfilment

export type ShipmentStatus =
  | 'PENDING'
  | 'PICKING'
  | 'PICKED'
  | 'PACKED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'RTO'
  | 'CANCELLED';

export interface ShipmentTrackingEvent {
  status: ShipmentStatus;
  at: string;
  location?: string | null;
  note?: string | null;
  source: 'CHECKOUT' | 'ADMIN' | 'WEBHOOK';
}

export interface Warehouse {
  id: string;
  name: string;
  code: string;
  addressLine: string | null;
  city: string;
  state: string;
  pincode: string;
  latitude: string | null;
  longitude: string | null;
  priority: number;
  isActive: boolean;
  gstRegistrationId?: string | null;
  /** FR-INVC-001 / Option A: false until the warehouse has an active GST registration; its stock is not sold. */
  canDispatch?: boolean;
  dispatchBlockReason?: string | null;
  supportedCategories: string[];
  /** Two-digit GST state code; null when the state name is not recognised. */
  stateCode?: string | null;
  /** Calendar, Indian time (HH:MM:SS). */
  opensAt?: string;
  closesAt?: string;
  orderCutoff?: string;
  /** 1 = Monday … 7 = Sunday. */
  workingDays?: number[];
  prepDays?: number;
  dailyCapacity?: number | null;
  logisticsProviders?: string[];
  stats?: {
    skuCount: number;
    stockQty: number;
    reservedQty: number;
    damagedQty?: number;
    quarantinedQty?: number;
    inTransitQty?: number;
  };
}

export interface OrderShipment {
  id: string;
  shipmentNumber: string;
  warehouseId: string;
  /** Customer views only carry name / city / state. */
  warehouse?: Partial<Warehouse> & { name: string; city: string; state: string };
  shipmentStatus: ShipmentStatus;
  inventoryState: 'RESERVED' | 'COMMITTED' | 'RELEASED' | 'RETURNED';
  courierName: string | null;
  awbNumber: string | null;
  trackingUrl: string | null;
  estimatedDeliveryDate: string | null;
  estimatedDeliveryLabel: string | null;
  /** Start of the estimated window (estimatedDeliveryDate is its end). */
  estimatedDeliveryStart?: string | null;
  estimatedDispatchDate?: string | null;
  /** Always true: dates are estimates made at checkout, not a delivery commitment. */
  deliveryDateIsEstimate?: boolean;
  /** Admin views only. */
  estimateSource?: 'INTERNAL_RULES' | 'PROVIDER' | 'FALLBACK' | null;
  estimateRuleRef?: string | null;
  logisticsMode?: 'MANUAL' | 'API';
  awbSource?: 'MANUAL_ENTRY' | 'PROVIDER' | null;
  awbEnteredAt?: string | null;
  shippingCents: number;
  chargeableWeightKg: string;
  trackingEvents: ShipmentTrackingEvent[];
  /** REPLACEMENT: a free parcel sent for an accepted return. */
  kind?: 'ORDER' | 'REPLACEMENT';
  returnRequestId?: string | null;
  deliveredAt?: string | null;
}

/** FR-DEL-001: an estimate from the warehouse calendar and courier days, never a commitment. */
export interface DeliveryEstimate {
  minDays: number;
  maxDays: number;
  label: string;
  /** Delivery window, Indian dates. */
  earliestDate: string;
  latestDate: string;
  /** Day the parcel should be ready for the courier. */
  dispatchDate?: string;
  source?: 'INTERNAL_RULES' | 'PROVIDER' | 'FALLBACK';
  provider?: string;
  ruleRef?: string | null;
  calculatedAt?: string;
  isEstimate?: true;
}

export interface ShipsFrom {
  name: string;
  city: string;
  state: string;
}

export interface DeliveryCheckResult {
  deliverable: boolean;
  deliveryPincode: string;
  productId: string;
  variantId: string | null;
  quantity: number;
  warehouseId: string | null;
  shipsFrom: ShipsFrom | null;
  packageCount: number;
  estimatedDelivery: DeliveryEstimate | null;
  codAvailable: boolean;
  shippingChargeCents: number | null;
  freeShippingApplied: boolean;
  message: string;
}

export interface UnavailableLine {
  variantId: string | null;
  productId: string | null;
  productTitle: string | null;
  sku: string | null;
  requestedQty: number;
  availableQty: number;
  reason: 'NOT_FOUND' | 'OUT_OF_STOCK_FOR_LOCATION' | 'NOT_SERVICEABLE' | 'NO_DELIVERY_DATE';
}

export interface ShipmentEstimate {
  index: number;
  warehouseId: string;
  shipsFrom: ShipsFrom;
  serviceable: boolean;
  courierName: string | null;
  estimatedDelivery: DeliveryEstimate | null;
  codAvailable: boolean;
  shippingChargeCents: number;
  chargeableWeightKg: number;
  items: Array<{ productId: string; variantId: string; sku: string; productTitle: string; quantity: number }>;
}

export interface CartDeliveryEstimate {
  deliverable: boolean;
  deliveryPincode: string;
  shipments: ShipmentEstimate[];
  unavailable: UnavailableLine[];
  subtotalCents: number;
  rawShippingChargeCents: number;
  shippingChargeCents: number;
  freeShippingApplied: boolean;
  codAvailable: boolean;
  estimatedDelivery: DeliveryEstimate | null;
  message: string;
}

/** Public tracking view (no sign-in): no personal details and no prices. */
export interface PublicOrderTracking
  extends Omit<
    Order,
    | 'customerEmail'
    | 'customerName'
    | 'shippingAddress'
    | 'subtotalCents'
    | 'shippingCents'
    | 'taxCents'
    | 'discountCents'
    | 'pricesIncludeTax'
    | 'totalCents'
    | 'paymentReference'
    | 'items'
  > {
  deliveryArea: { city: string | null; stateProvince: string | null };
  items: Array<Omit<OrderItem, 'unitPriceCents' | 'lineTotalCents' | 'discountCents' | 'taxCents' | 'taxRateBps'>>;
}

/** FR-STF-001: predefined section layouts of a landing page. */
export type SectionLayout =
  | 'HERO_SLIDER'
  | 'FULL_BANNER'
  | 'PROMO_CARDS_2'
  | 'PROMO_CARDS_3'
  | 'CATEGORY_TILES'
  | 'COLLECTION_CARDS'
  | 'PRODUCT_GRID'
  | 'PRODUCT_CAROUSEL'
  | 'BRAND_SPOTLIGHT'
  | 'CAMPAIGN_SHOWCASE';

export interface StorefrontBanner {
  imageUrl: string;
  title: string | null;
  subtitle: string | null;
  badge: string | null;
  /** null = not clickable. A banner whose destination is missing is never sent. */
  href: string | null;
}

export interface CollectionCardData {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  href: string;
  productCount: number;
}

/** A section the API resolved: only sent when it has content. */
export interface StorefrontSectionData {
  id: string;
  layout: SectionLayout;
  title: string | null;
  subtitle: string | null;
  sponsor: { label: string } | null;
  banners?: StorefrontBanner[];
  products?: Product[];
  tiles?: Array<{ name: string; href: string; imageUrl: string | null; productCount: number }>;
  collections?: CollectionCardData[];
  brand?: { name: string; imageUrl: string | null; href: string };
  campaigns?: Array<{ title: string; summary: string | null; imageUrl: string | null; href: string }>;
  viewAllHref?: string | null;
}

export interface StorefrontPageData {
  page: {
    id: string;
    slug: string;
    kind: 'HOME' | 'VERTICAL' | 'CAMPAIGN';
    vertical: string | null;
    title: string;
    summary: string | null;
    imageUrl: string | null;
  };
  sections: StorefrontSectionData[];
  preview: boolean;
}

export interface CollectionPageData {
  collection: { id: string; slug: string; name: string; description: string | null; imageUrl: string | null };
  products: Product[];
  preview: boolean;
}
