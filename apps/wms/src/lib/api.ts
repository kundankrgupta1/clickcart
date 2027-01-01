import type {
  AdjustmentReason,
  LoginAdmin,
  Paged,
  PicklistLine,
  ShipmentDetail,
  ShipmentListItem,
  TransferDetail,
  TransferSummary,
  StaffMember,
  StaffProfile,
  StaffRole,
  StockLog,
  StockRow,
  WmsDashboard,
  WmsMe,
} from './types';

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

interface Envelope<T> {
  success: boolean;
  data: T;
  message?: string | string[];
}

async function call<T>(path: string, token: string | null, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, { ...init, headers, cache: 'no-store' });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  const json = (await res.json().catch(() => ({}))) as Envelope<T>;
  if (!res.ok) {
    const msg = Array.isArray(json.message) ? json.message.join(', ') : json.message || `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return json.data;
}

/** FR-INVC-001: the parcel's tax invoice (issued at dispatch), opened for printing. */
export async function openInvoicePdf(token: string | null, shipmentId: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/api/v1/wms/shipments/${shipmentId}/invoice.pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: 'no-store',
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0);
  }
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    throw new ApiError(Array.isArray(j.message) ? j.message.join(', ') : j.message || `Could not load the invoice (${res.status})`, res.status);
  }
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank', 'noopener');
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const qs = (params: Record<string, string | number | undefined | null>) => {
  const s = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') s.set(k, String(v));
  const out = s.toString();
  return out ? `?${out}` : '';
};

const post = (body?: unknown): RequestInit => ({ method: 'POST', body: body ? JSON.stringify(body) : undefined });
const patch = (body: unknown): RequestInit => ({ method: 'PATCH', body: JSON.stringify(body) });

// ---------------------------------------------------------------- auth

export async function login(email: string, password: string) {
  // Staff accounts live in `admins`; the API only admits warehouse roles here.
  const res = await call<{ accessToken: string; admin: LoginAdmin }>('/api/v1/wms/auth/login', null, post({ email, password }));
  const me = await fetchMe(res.accessToken);
  return { token: res.accessToken, me };
}

export const fetchMe = (token: string) => call<WmsMe>('/api/v1/wms/me', token);

// Own profile (admins table).
export const fetchProfile = (token: string) => call<StaffProfile>('/api/v1/wms/auth/me', token);
export const updateProfile = (token: string, body: { name?: string; phone?: string | null }) =>
  call<StaffProfile>('/api/v1/wms/auth/me', token, patch(body));
export const changePassword = (token: string, body: { currentPassword: string; newPassword: string }) =>
  call<{ updated: true; accessToken: string }>('/api/v1/wms/auth/change-password', token, post(body));
export const fetchDashboard = (token: string) => call<WmsDashboard>('/api/v1/wms/dashboard', token);

// ---------------------------------------------------------------- outbound

export const fetchShipments = (
  token: string,
  params: { status?: string; q?: string; dispatchedOn?: string; limit?: number; offset?: number },
) => call<Paged<ShipmentListItem>>(`/api/v1/wms/shipments${qs(params)}`, token);

export const fetchShipment = (token: string, id: string) => call<ShipmentDetail>(`/api/v1/wms/shipments/${id}`, token);
export const fetchPicklist = (token: string) => call<PicklistLine[]>('/api/v1/wms/picklist', token);

export const startPicking = (token: string, id: string) =>
  call<ShipmentDetail>(`/api/v1/wms/shipments/${id}/start-picking`, token, post());
export const markPicked = (token: string, id: string) =>
  call<ShipmentDetail>(`/api/v1/wms/shipments/${id}/picked`, token, post());
export const packShipment = (token: string, id: string, body: { packageWeightGrams: number; boxSize?: string }) =>
  call<ShipmentDetail>(`/api/v1/wms/shipments/${id}/pack`, token, post(body));
export const dispatchShipment = (
  token: string,
  id: string,
  body: { courierName: string; awbNumber: string; trackingUrl?: string },
) => call<ShipmentDetail>(`/api/v1/wms/shipments/${id}/dispatch`, token, post(body));

// ---------------------------------------------------------------- inventory

export const fetchStock = (
  token: string,
  params: { q?: string; filter?: 'all' | 'low' | 'out'; limit?: number; offset?: number },
) => call<Paged<StockRow>>(`/api/v1/wms/inventory${qs(params)}`, token);

export const searchCatalog = (token: string, q: string) =>
  call<StockRow[]>(`/api/v1/wms/inventory/catalog${qs({ q })}`, token);

export const fetchStockLogs = (token: string, params: { variantId?: string; limit?: number; offset?: number }) =>
  call<Paged<StockLog>>(`/api/v1/wms/inventory/logs${qs(params)}`, token);

export const receiveStock = (
  token: string,
  body: { variantId: string; quantity: number; shelfLocation?: string; reference?: string },
) => call<StockRow>('/api/v1/wms/inventory/receive', token, post(body));

export const adjustStock = (
  token: string,
  body: { variantId: string; delta: number; reasonCode: AdjustmentReason; note?: string },
) => call<StockRow>('/api/v1/wms/inventory/adjust', token, post(body));

export const countStock = (token: string, body: { variantId: string; countedQty: number; note?: string }) =>
  call<StockRow>('/api/v1/wms/inventory/count', token, post(body));

/** One key per user action: a retry of the same action is applied once by the server. */
export const newKey = () => `wms-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const keyed = (body: unknown, key?: string): RequestInit => ({
  method: 'POST',
  body: JSON.stringify(body),
  headers: key ? { 'Idempotency-Key': key } : undefined,
});
type BucketBody = { variantId: string; quantity: number; note?: string };

export const markDamaged = (token: string, body: BucketBody, key?: string) =>
  call<StockRow>('/api/v1/wms/inventory/damage', token, keyed(body, key));
export const quarantineStock = (token: string, body: BucketBody, key?: string) =>
  call<StockRow>('/api/v1/wms/inventory/quarantine', token, keyed(body, key));
export const writeOffDamaged = (token: string, body: BucketBody, key?: string) =>
  call<StockRow>('/api/v1/wms/inventory/write-off', token, keyed(body, key));
export const inspectStock = (
  token: string,
  body: { variantId: string; restockQty: number; damagedQty: number; note?: string },
  key?: string,
) => call<StockRow>('/api/v1/wms/inventory/inspect', token, keyed(body, key));

export const fetchTransfers = (token: string, params: { status?: string; limit?: number; offset?: number }) =>
  call<Paged<TransferSummary>>(`/api/v1/wms/transfers${qs(params)}`, token);
export const fetchTransfer = (token: string, id: string) => call<TransferDetail>(`/api/v1/wms/transfers/${id}`, token);
export const dispatchTransfer = (
  token: string,
  id: string,
  body: {
    items: Array<{ variantId: string; quantity: number }>;
    documentType: 'DELIVERY_CHALLAN' | 'TAX_INVOICE';
    documentNumber: string;
    ewayBillNumber?: string;
    carrierName?: string;
    carrierReference?: string;
    acknowledgeTaxNotDetermined?: boolean;
  },
  key: string,
) => call<TransferDetail>(`/api/v1/wms/transfers/${id}/dispatch`, token, keyed(body, key));
export const receiveTransfer = (
  token: string,
  id: string,
  body: { items: Array<{ variantId: string; receivedQty: number; damagedQty: number }>; note?: string },
  key: string,
) => call<TransferDetail>(`/api/v1/wms/transfers/${id}/receive`, token, keyed(body, key));

export const updateStockRow = (
  token: string,
  variantId: string,
  body: { shelfLocation?: string; reorderLevel?: number },
) => call<StockRow>(`/api/v1/wms/inventory/${variantId}`, token, patch(body));

// ---------------------------------------------------------------- staff

export const fetchStaff = (token: string) => call<StaffMember[]>('/api/v1/wms/staff', token);

export const createStaff = (
  token: string,
  body: { fullName: string; email: string; phone?: string; password: string; role: StaffRole },
) => call<StaffMember>('/api/v1/wms/staff', token, post(body));

export const updateStaff = (
  token: string,
  id: string,
  body: { fullName?: string; phone?: string; role?: StaffRole; isActive?: boolean },
) => call<StaffMember>(`/api/v1/wms/staff/${id}`, token, patch(body));

export const resetStaffPassword = (token: string, id: string, password: string) =>
  call<{ reset: boolean }>(`/api/v1/wms/staff/${id}/reset-password`, token, post({ password }));

// FR-RET-001: returns coming back to this warehouse.
export interface WmsReturn {
  id: string;
  returnNumber: string;
  orderNumber: string | null;
  customerName: string | null;
  shipmentNumber: string | null;
  status: string;
  resolution: 'REFUND' | 'REPLACE';
  reasonLabel: string;
  customerNote: string | null;
  pickupCourierName: string | null;
  pickupAwbNumber: string | null;
  createdAt: string;
  items: Array<{ id: string; quantity: number; productTitle: string; sku: string; variantAttributes: Record<string, string> }>;
}

export const fetchReturns = (token: string, q?: string) =>
  call<{ items: WmsReturn[]; total: number; page: number; limit: number }>(`/api/v1/wms/returns${q ? `?q=${encodeURIComponent(q)}` : ''}`, token);

export const inspectReturn = (
  token: string,
  id: string,
  body: { items: Array<{ returnItemId: string; restocked: number; damaged: number; rejected: number }>; note?: string },
) => call<WmsReturn>(`/api/v1/wms/returns/${id}/inspect`, token, { method: 'POST', body: JSON.stringify(body) });
