export type UserRole = 'CUSTOMER' | 'ADMIN';
export type ProductStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED';
export type OrderStatus =
  | 'ORDER_PLACED'
  | 'PACKED'
  | 'SHIPPED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';
export type PaymentProvider = 'RAZORPAY';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';

export interface CategoryAttributeField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'multiselect' | 'boolean' | 'textarea';
  options?: string[];
  required?: boolean;
  variantAxis?: boolean;
  placeholder?: string;
  group?: string;
  unit?: string;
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
  returnPolicyDays: number;
  warrantySummary: string | null;
  avgRating: string;
  reviewCount: number;
  isFeatured: boolean;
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
  categoryName: string;
  productTitle: string;
  sku: string;
  variantAttributes: Record<string, string>;
  unitPriceCents: number;
  quantity: number;
  lineTotalCents: number;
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
  totalCents: number;
  status: OrderStatus;
  paymentProvider: PaymentProvider;
  paymentStatus: PaymentStatus;
  paymentReference: string | null;
  courierName: string | null;
  trackingNumber: string | null;
  estimatedDeliveryAt: string | null;
  items: OrderItem[];
  statusHistory: OrderStatusStep[];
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

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  phone?: string | null;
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
