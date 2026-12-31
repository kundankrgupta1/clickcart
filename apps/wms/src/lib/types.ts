export type StaffRole = 'MANAGER' | 'INVENTORY' | 'PICKER' | 'PACKER' | 'DISPATCHER';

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

/** Returned by POST /api/v1/wms/auth/login (an `admins` row with a warehouse role). */
export interface LoginAdmin {
  id: string;
  email: string;
  name: string;
  role: StaffRole | 'SUPER_ADMIN' | 'ADMIN';
  warehouseId: string | null;
}

/** Signed-in employee and the warehouse every WMS call is scoped to. */
export interface WmsMe {
  adminId: string;
  name: string;
  email: string;
  role: StaffRole;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  warehouseCity: string;
}

export interface WmsDashboard {
  warehouse: { id: string; code: string; name: string; city: string };
  queue: Record<'PENDING' | 'PICKING' | 'PICKED' | 'PACKED', number>;
  oldestPendingAt: string | null;
  dispatchedToday: number;
  packedToday: number;
  stock: {
    skus: number;
    onHand: number;
    reserved: number;
    available: number;
    outOfStock: number;
    lowStock: number;
  };
  staff: { active: number; total: number };
}

export interface Paged<T> {
  total: number;
  limit: number;
  offset: number;
  items: T[];
}

export interface ShipmentListItem {
  id: string;
  shipmentNumber: string;
  shipmentStatus: ShipmentStatus;
  createdAt: string;
  estimatedDeliveryDate: string | null;
  courierName: string | null;
  awbNumber: string | null;
  dispatchedAt: string | null;
  packageWeightGrams: number | null;
  lineCount: number;
  units: number;
  order: {
    id: string;
    orderNumber: string;
    customerName: string;
    city: string;
    postalCode: string;
    createdAt: string;
  };
}

export interface ShipmentAddress {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  stateProvince: string;
  postalCode?: string;
  countryCode: string;
}

export interface ShipmentDetail {
  id: string;
  shipmentNumber: string;
  shipmentStatus: ShipmentStatus;
  inventoryState: string;
  createdAt: string;
  estimatedDeliveryDate: string | null;
  estimatedDeliveryLabel: string | null;
  chargeableWeightKg: string;
  courierName: string | null;
  awbNumber: string | null;
  trackingUrl: string | null;
  packageWeightGrams: number | null;
  boxSize: string | null;
  pickedBy: string | null;
  pickedAt: string | null;
  packedBy: string | null;
  packedAt: string | null;
  dispatchedBy: string | null;
  dispatchedAt: string | null;
  trackingEvents: Array<{
    status: ShipmentStatus;
    at: string;
    location?: string | null;
    note?: string | null;
    source: string;
    actorName?: string | null;
  }>;
  parcelsInOrder: number;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    createdAt: string;
    customerName: string;
    shippingAddress: ShipmentAddress;
  };
  items: Array<{
    id: string;
    variantId: string | null;
    sku: string;
    productTitle: string;
    variantAttributes: Record<string, string>;
    quantity: number;
    shelfLocation: string | null;
  }>;
}

export interface PicklistLine {
  variantId: string | null;
  sku: string;
  productTitle: string;
  variantAttributes: Record<string, string>;
  shelfLocation: string | null;
  quantity: number;
  shipments: string[];
  inProgress: boolean;
}

export interface StockRow {
  id: string | null;
  variantId: string;
  productId: string;
  sku: string;
  attributes: Record<string, string>;
  productTitle: string;
  productStatus: string;
  variantActive: boolean;
  imageUrl: string | null;
  stocked: boolean;
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  /** On site but not sellable. */
  damagedQty: number;
  /** On site, held for inspection (e.g. courier returns). */
  quarantinedQty: number;
  /** On its way here on a stock transfer. */
  inTransitQty: number;
  shelfLocation: string | null;
  reorderLevel: number | null;
  health: 'OK' | 'LOW' | 'OUT' | 'NONE';
  updatedAt: string | null;
}

export interface StockLog {
  id: string;
  variantId: string;
  sku: string;
  productTitle: string;
  changeType: string;
  delta: number;
  previousStock: number;
  newStock: number;
  reason: string | null;
  actorName: string | null;
  createdAt: string;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: StaffRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export type AdjustmentReason = 'DAMAGED' | 'LOST' | 'FOUND' | 'EXPIRED' | 'RETURN_RESTOCK' | 'OTHER';

/** Own account, from GET /api/v1/wms/auth/me. */
export interface StaffProfile {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: StaffRole;
  warehouseId: string;
  warehouse: { id: string; code: string; name: string; city: string } | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export type TransferStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'IN_TRANSIT' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CLOSED';
export type TransferTaxTreatment = 'SAME_REGISTRATION' | 'DISTINCT_REGISTRATIONS' | 'NOT_DETERMINED';

export interface TransferSummary {
  id: string;
  transferNumber: string;
  status: TransferStatus;
  reason: string | null;
  sourceWarehouse: { id: string; code: string; name: string } | null;
  destinationWarehouse: { id: string; code: string; name: string } | null;
  itemCount?: number;
  documentType: 'DELIVERY_CHALLAN' | 'TAX_INVOICE' | null;
  documentNumber: string | null;
  ewayBillNumber: string | null;
  hasDiscrepancy: boolean;
  createdAt: string;
  dispatchedAt: string | null;
}

export interface TransferDetail extends TransferSummary {
  currentTaxTreatment: TransferTaxTreatment;
  items: Array<{
    id: string;
    variantId: string;
    sku: string;
    title: string;
    requestedQty: number;
    dispatchedQty: number;
    receivedQty: number;
    damagedQty: number;
    shortQty: number;
    outstandingQty: number;
  }>;
}
