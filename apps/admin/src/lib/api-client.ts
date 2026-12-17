import {
  AnalyticsOverview,
  AuthUser,
  Category,
  HeroBanner,
  HeroLinkType,
  LowStockAlert,
  Order,
  OrderStatus,
  Product,
  SalesReportRow,
} from './types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export const STOREFRONT_URL =
  process.env.NEXT_PUBLIC_STOREFRONT_URL?.replace(/\/$/, '') || 'http://localhost:3000';

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  message?: string | string[];
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
    cache: 'no-store',
  });

  const json = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!res.ok) {
    const msg = Array.isArray(json.message)
      ? json.message.join(', ')
      : json.message || `API request failed (${res.status})`;
    throw new Error(msg);
  }
  return json.data;
}

export async function adminLoginRequest(email: string, password: string) {
  const res = await apiFetch<{ accessToken: string; user: AuthUser }>(
    '/api/v1/auth/login',
    {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    },
  );
  if (res.user.role !== 'ADMIN') {
    throw new Error('Access denied: Seller Admin role required');
  }
  return res;
}

export async function fetchCategories(): Promise<Category[]> {
  return apiFetch<Category[]>('/api/v1/categories');
}

export async function fetchAdminAnalytics(token?: string | null): Promise<AnalyticsOverview> {
  return apiFetch<AnalyticsOverview>('/api/v1/admin/analytics/overview', {}, token);
}

export async function fetchLowStockAlerts(token?: string | null): Promise<LowStockAlert[]> {
  return apiFetch<LowStockAlert[]>('/api/v1/admin/inventory/low-stock', {}, token);
}

export async function restockVariant(
  variantId: string,
  addedQuantity: number,
  reason: string,
  token?: string | null,
) {
  return apiFetch(
    '/api/v1/admin/inventory/restock',
    {
      method: 'POST',
      body: JSON.stringify({ variantId, addedQuantity, reason }),
    },
    token,
  );
}

export async function fetchAdminProducts(token?: string | null): Promise<Product[]> {
  return apiFetch<Product[]>('/api/v1/admin/products', {}, token);
}

export async function fetchAdminProductById(id: string, token?: string | null): Promise<Product> {
  return apiFetch<Product>(`/api/v1/admin/products/${encodeURIComponent(id)}`, {}, token);
}

export async function createAdminProduct(
  payload: Record<string, unknown>,
  token?: string | null,
) {
  return apiFetch<Product>(
    '/api/v1/admin/products',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function updateAdminProduct(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null,
) {
  return apiFetch<Product>(
    `/api/v1/admin/products/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function deleteAdminProduct(id: string, token?: string | null) {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/v1/admin/products/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export async function uploadImageToApi(
  file: File,
  folder: 'products' | 'banners',
  token?: string | null,
): Promise<{
  mode: 'cloudflare_r2' | 'local_sandbox';
  r2Key: string;
  publicUrl: string;
}> {
  const formData = new FormData();
  formData.append('file', file);

  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(
    `${API_BASE_URL}/api/v1/admin/storage/upload?folder=${encodeURIComponent(folder)}`,
    {
      method: 'POST',
      headers,
      body: formData,
    },
  );

  const json = (await res.json().catch(() => ({}))) as ApiEnvelope<{
    mode: 'cloudflare_r2' | 'local_sandbox';
    r2Key: string;
    publicUrl: string;
  }>;
  if (!res.ok) {
    const msg = Array.isArray(json.message)
      ? json.message.join(', ')
      : json.message || `Image upload failed (${res.status})`;
    throw new Error(msg);
  }
  return json.data;
}

export async function presignR2Upload(
  fileName: string,
  contentType: string,
  token?: string | null,
) {
  return apiFetch<{
    mode: 'cloudflare_r2' | 'local_sandbox';
    r2Key: string;
    uploadUrl: string | null;
    publicUrl: string;
  }>(
    '/api/v1/admin/storage/presign',
    {
      method: 'POST',
      body: JSON.stringify({ fileName, contentType }),
    },
    token,
  );
}

export async function fetchAdminOrders(token?: string | null): Promise<Order[]> {
  return apiFetch<Order[]>('/api/v1/admin/orders', {}, token);
}

export async function updateAdminOrderStatus(
  orderId: string,
  payload: {
    status: OrderStatus;
    courierName?: string;
    trackingNumber?: string;
    location?: string;
    note?: string;
  },
  token?: string | null,
) {
  return apiFetch<Order>(
    `/api/v1/admin/orders/${orderId}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function fetchSalesReport(
  filter: { startDate?: string; endDate?: string; category?: string },
  token?: string | null,
): Promise<SalesReportRow[]> {
  const sp = new URLSearchParams();
  if (filter.startDate) sp.set('startDate', filter.startDate);
  if (filter.endDate) sp.set('endDate', filter.endDate);
  if (filter.category && filter.category !== 'ALL') sp.set('category', filter.category);
  return apiFetch<SalesReportRow[]>(
    `/api/v1/admin/analytics/sales-report?${sp.toString()}`,
    {},
    token,
  );
}

export async function fetchAdminHeroBanners(token?: string | null): Promise<HeroBanner[]> {
  return apiFetch<HeroBanner[]>('/api/v1/admin/hero-banners', {}, token);
}

export async function createAdminHeroBanner(
  payload: {
    title: string;
    subtitle?: string;
    badgeText?: string;
    imageR2Key: string;
    imageUrl: string;
    linkType: HeroLinkType;
    targetCategorySlug?: string;
    targetBrand?: string;
    targetProductIds?: string[];
    sortOrder?: number;
    isActive?: boolean;
  },
  token?: string | null,
) {
  return apiFetch<HeroBanner>(
    '/api/v1/admin/hero-banners',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function updateAdminHeroBanner(
  id: string,
  payload: Record<string, unknown>,
  token?: string | null,
) {
  return apiFetch<HeroBanner>(
    `/api/v1/admin/hero-banners/${id}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function deleteAdminHeroBanner(id: string, token?: string | null) {
  return apiFetch<{ deleted: boolean; id: string }>(
    `/api/v1/admin/hero-banners/${id}`,
    { method: 'DELETE' },
    token,
  );
}
