/**
 * Internal (non-customer) accounts in the `admins` table.
 * SUPER_ADMIN / ADMIN run the central admin panel and have no warehouse.
 * The others are warehouse team roles, always bound to exactly one warehouse (WMS).
 */
export enum AdminRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  /** Runs one warehouse: everything in the WMS, including its staff. */
  MANAGER = 'MANAGER',
  /** Receiving (GRN), put-away, adjustments, cycle counts. */
  INVENTORY = 'INVENTORY',
  PICKER = 'PICKER',
  PACKER = 'PACKER',
  /** Courier handover: records courier + AWB and dispatches. */
  DISPATCHER = 'DISPATCHER',
}

/** Roles that sign in to the central admin panel (no warehouse). */
export const CENTRAL_ADMIN_ROLES: readonly AdminRole[] = [AdminRole.SUPER_ADMIN, AdminRole.ADMIN];

/** Roles that sign in to the WMS (warehouse required). */
export const WAREHOUSE_ROLES: readonly AdminRole[] = [
  AdminRole.MANAGER,
  AdminRole.INVENTORY,
  AdminRole.PICKER,
  AdminRole.PACKER,
  AdminRole.DISPATCHER,
];

export const isWarehouseRole = (role: AdminRole) => WAREHOUSE_ROLES.includes(role);

export enum ProductStatus {
  DRAFT = 'DRAFT',
  ACTIVE = 'ACTIVE',
  ARCHIVED = 'ARCHIVED',
}

export enum OrderStatus {
  /** Stock is reserved and the customer has not paid yet (FR-PAY-005). Never fulfilled; expires. */
  PAYMENT_PENDING = 'PAYMENT_PENDING',
  ORDER_PLACED = 'ORDER_PLACED',
  PACKED = 'PACKED',
  SHIPPED = 'SHIPPED',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentProvider {
  RAZORPAY = 'RAZORPAY',
  /** Cash on delivery (FR-PAY-008): no gateway; the courier collects and remits the cash. */
  COD = 'COD',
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
  /** Ledger starting point: the quantities held when movement tracking per bucket began. */
  OPENING_BALANCE = 'OPENING_BALANCE',
  /** Sellable → damaged. */
  MARKED_DAMAGED = 'MARKED_DAMAGED',
  /** Sellable → quarantined (held for inspection). */
  QUARANTINED = 'QUARANTINED',
  /** Quarantined → sellable or damaged after inspection. */
  QUARANTINE_RELEASED = 'QUARANTINE_RELEASED',
  /** Damaged units removed from the warehouse (disposed, returned to vendor). */
  WRITTEN_OFF = 'WRITTEN_OFF',
  /** Courier return arrived; held in quarantine until inspected. */
  RETURN_RECEIVED = 'RETURN_RECEIVED',
  TRANSFER_RESERVED = 'TRANSFER_RESERVED',
  TRANSFER_RELEASED = 'TRANSFER_RELEASED',
  TRANSFER_OUT = 'TRANSFER_OUT',
  TRANSFER_IN = 'TRANSFER_IN',
  /** Units dispatched on a transfer that never arrived. */
  TRANSFER_DISCREPANCY = 'TRANSFER_DISCREPANCY',
}

/** Lifecycle of a warehouse sub-shipment (order_shipments.shipment_status). */
export enum ShipmentStatus {
  PENDING = 'PENDING',
  PICKING = 'PICKING',
  PICKED = 'PICKED',
  PACKED = 'PACKED',
  PICKED_UP = 'PICKED_UP',
  IN_TRANSIT = 'IN_TRANSIT',
  OUT_FOR_DELIVERY = 'OUT_FOR_DELIVERY',
  DELIVERED = 'DELIVERED',
  RTO = 'RTO',
  CANCELLED = 'CANCELLED',
}

/**
 * What a shipment currently holds against warehouse stock:
 * RESERVED  - reserved_qty incremented at checkout, stock_qty untouched.
 * COMMITTED - goods left the warehouse: stock_qty and reserved_qty both decremented.
 * RELEASED  - reservation undone (cancelled before dispatch).
 * RETURNED  - committed stock added back after an RTO.
 */
export enum ShipmentInventoryState {
  RESERVED = 'RESERVED',
  COMMITTED = 'COMMITTED',
  RELEASED = 'RELEASED',
  RETURNED = 'RETURNED',
}

export enum HeroLinkType {
  CATEGORY = 'CATEGORY',
  BRAND = 'BRAND',
  PRODUCTS = 'PRODUCTS',
}

/**
 * One attribute definition of a category or subcategory (stored in attribute_schema, in display order).
 * measurement: a number in the fixed `unit` (for example screen size in inch).
 */
export interface CategoryAttributeField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'measurement' | 'select' | 'multiselect' | 'boolean' | 'textarea';
  options?: string[];
  required?: boolean;
  /** Each value of this attribute makes a separate SKU (single-select only). */
  variantAxis?: boolean;
  /** Shown as a storefront filter on listing pages. */
  filterable?: boolean;
  /** false hides it from new products and filters; existing values are kept. Default true. */
  active?: boolean;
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
