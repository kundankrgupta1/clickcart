export enum UserRole {
  CUSTOMER = 'CUSTOMER',
  ADMIN = 'ADMIN',
}

export enum ProductStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

export enum OrderStatus {
  ORDER_PLACED = 'ORDER_PLACED',
  PACKED = 'PACKED',
  SHIPPED = 'SHIPPED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentProvider {
  RAZORPAY = 'RAZORPAY',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
}

export enum InventoryChangeType {
  INITIAL_STOCK = 'INITIAL_STOCK',
  RESTOCK = 'RESTOCK',
  ORDER_RESERVED = 'ORDER_RESERVED',
  ORDER_FULFILLED = 'ORDER_FULFILLED',
  ORDER_CANCELLED = 'ORDER_CANCELLED',
  MANUAL_ADJUSTMENT = 'MANUAL_ADJUSTMENT',
}

export enum HeroLinkType {
  CATEGORY = 'CATEGORY',
  BRAND = 'BRAND',
  PRODUCTS = 'PRODUCTS',
}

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

export interface APlusBlock {
  title: string;
  body: string;
  imageUrl?: string;
  layout?: 'left-image' | 'right-image' | 'banner';
}
