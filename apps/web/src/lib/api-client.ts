import {
  AuthUser,
  BuyAgainItem,
  Category,
  CustomerProfileSummary,
  GiftCardWallet,
  HeroBanner,
  Order,
  PaymentMethodType,
  Product,
  RecentActivityItem,
  SearchSuggestion,
  UserAddress,
  UserPaymentMethod,
} from './types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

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

export async function fetchCategories(): Promise<Category[]> {
  try {
    return await apiFetch<Category[]>('/api/v1/categories');
  } catch {
    return [];
  }
}

export async function fetchHeroBanners(): Promise<HeroBanner[]> {
  try {
    return await apiFetch<HeroBanner[]>('/api/v1/hero-banners');
  } catch {
    return [];
  }
}

export async function fetchProducts(params: {
  q?: string;
  category?: string;
  subcategory?: string;
  brand?: string;
  ids?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  inStock?: boolean;
  sort?: string;
  page?: number;
  limit?: number;
}): Promise<{ items: Product[]; total: number; totalPages: number }> {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  if (params.category) search.set('category', params.category);
  if (params.subcategory) search.set('subcategory', params.subcategory);
  if (params.brand) search.set('brand', params.brand);
  if (params.ids) search.set('ids', params.ids);
  if (params.minPrice !== undefined) search.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) search.set('maxPrice', String(params.maxPrice));
  if (params.minRating !== undefined) search.set('minRating', String(params.minRating));
  if (params.inStock) search.set('inStock', 'true');
  if (params.sort) search.set('sort', params.sort);
  if (params.page !== undefined) search.set('page', String(params.page));
  if (params.limit !== undefined) search.set('limit', String(params.limit));

  try {
    const data = await apiFetch<{
      items: Product[];
      pagination: { total: number; totalPages: number };
    }>(`/api/v1/products?${search.toString()}`);
    return {
      items: data.items,
      total: data.pagination.total,
      totalPages: data.pagination.totalPages ?? 1,
    };
  } catch {
    return { items: [], total: 0, totalPages: 1 };
  }
}

export async function fetchSuggestions(q: string): Promise<SearchSuggestion[]> {
  if (!q.trim()) return [];
  try {
    return await apiFetch<SearchSuggestion[]>(
      `/api/v1/products/suggestions?q=${encodeURIComponent(q)}`,
    );
  } catch {
    return [];
  }
}

export async function fetchProductBySlug(slug: string): Promise<Product | null> {
  try {
    return await apiFetch<Product>(`/api/v1/products/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

export async function submitProductReview(
  slug: string,
  payload: { authorName: string; rating: number; title: string; comment: string },
  token?: string | null,
) {
  return apiFetch(
    `/api/v1/products/${encodeURIComponent(slug)}/reviews`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function submitProductQuestion(
  slug: string,
  payload: { askedBy: string; question: string },
) {
  return apiFetch(`/api/v1/products/${encodeURIComponent(slug)}/questions`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function loginRequest(email: string, password: string) {
  return apiFetch<{ accessToken: string; user: AuthUser }>('/api/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export async function registerRequest(payload: {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}) {
  return apiFetch<{ accessToken: string; user: AuthUser }>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function createCheckoutOrder(
  payload: {
    customerEmail: string;
    customerName: string;
    shippingAddress: Order['shippingAddress'];
    paymentProvider: 'RAZORPAY';
    currency: string;
    guestToken?: string;
    items: Array<{ variantId: string; quantity: number }>;
  },
  token?: string | null,
) {
  return apiFetch<{
    order: Order;
    paymentIntent: {
      provider: 'RAZORPAY';
      referenceId: string;
      mode: 'live' | 'sandbox';
      clientPayload: Record<string, string | number | boolean>;
    };
  }>(
    '/api/v1/orders/checkout',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    token,
  );
}

export async function verifyOrderPayment(
  orderNumber: string,
  payload: Record<string, string>,
) {
  return apiFetch<Order>(`/api/v1/orders/${encodeURIComponent(orderNumber)}/verify-payment`, {
    method: 'POST',
    body: JSON.stringify({ payload }),
  });
}

export async function trackOrderByNumber(orderNumber: string): Promise<Order | null> {
  try {
    return await apiFetch<Order>(`/api/v1/orders/track/${encodeURIComponent(orderNumber)}`);
  } catch {
    return null;
  }
}

export async function fetchWishlist(token?: string | null, guestToken?: string): Promise<Product[]> {
  try {
    const query = !token && guestToken ? `?guestToken=${encodeURIComponent(guestToken)}` : '';
    return await apiFetch<Product[]>(`/api/v1/wishlist${query}`, {}, token);
  } catch {
    return [];
  }
}

export async function toggleWishlistApi(
  productId: string,
  token?: string | null,
  guestToken?: string,
): Promise<{ saved: boolean; items: Product[] }> {
  return apiFetch<{ saved: boolean; items: Product[] }>(
    '/api/v1/wishlist/toggle',
    {
      method: 'POST',
      body: JSON.stringify({
        productId,
        guestToken: !token ? guestToken : undefined,
      }),
    },
    token,
  );
}

export async function mergeWishlistGuest(guestToken: string, token: string): Promise<Product[]> {
  return apiFetch<Product[]>(
    '/api/v1/wishlist/merge',
    {
      method: 'POST',
      body: JSON.stringify({ guestToken }),
    },
    token,
  );
}

// -------------------- CUSTOMER PROFILE APIs --------------------

export async function fetchMyOrders(token: string): Promise<Order[]> {
  return apiFetch<Order[]>('/api/v1/orders/my', {}, token);
}

export async function fetchCustomerProfile(token: string): Promise<CustomerProfileSummary> {
  return apiFetch<CustomerProfileSummary>('/api/v1/customer/profile', {}, token);
}

export async function updateCustomerProfile(
  payload: { fullName: string; phone?: string; email?: string },
  token: string,
): Promise<AuthUser> {
  return apiFetch<AuthUser>(
    '/api/v1/customer/profile',
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function changeCustomerPassword(
  payload: { currentPassword: string; newPassword: string },
  token: string,
): Promise<{ updated: boolean }> {
  return apiFetch<{ updated: boolean }>(
    '/api/v1/customer/change-password',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function closeCustomerAccount(
  payload: { password: string; confirmText: string },
  token: string,
): Promise<{ closed: boolean }> {
  return apiFetch<{ closed: boolean }>(
    '/api/v1/customer/close-account',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function fetchCustomerAddresses(token: string): Promise<UserAddress[]> {
  return apiFetch<UserAddress[]>('/api/v1/customer/addresses', {}, token);
}

export async function addCustomerAddress(
  payload: {
    label?: string;
    fullName: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    stateProvince: string;
    postalCode?: string;
    countryCode?: string;
    isDefault?: boolean;
  },
  token: string,
): Promise<UserAddress> {
  return apiFetch<UserAddress>(
    '/api/v1/customer/addresses',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function updateCustomerAddress(
  id: string,
  payload: {
    label?: string;
    fullName: string;
    phone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    stateProvince: string;
    postalCode?: string;
    countryCode?: string;
    isDefault?: boolean;
  },
  token: string,
): Promise<UserAddress> {
  return apiFetch<UserAddress>(
    `/api/v1/customer/addresses/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function setDefaultCustomerAddress(
  id: string,
  token: string,
): Promise<UserAddress[]> {
  return apiFetch<UserAddress[]>(
    `/api/v1/customer/addresses/${encodeURIComponent(id)}/default`,
    { method: 'PATCH' },
    token,
  );
}

export async function deleteCustomerAddress(id: string, token: string): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(
    `/api/v1/customer/addresses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export async function fetchCustomerPaymentMethods(token: string): Promise<UserPaymentMethod[]> {
  return apiFetch<UserPaymentMethod[]>('/api/v1/customer/payment-methods', {}, token);
}

export async function addCustomerPaymentMethod(
  payload: {
    type: PaymentMethodType;
    label: string;
    cardBrand?: string;
    last4?: string;
    expiryMonth?: number;
    expiryYear?: number;
    cardholderName?: string;
    upiId?: string;
    bankName?: string;
    isDefault?: boolean;
  },
  token: string,
): Promise<UserPaymentMethod> {
  return apiFetch<UserPaymentMethod>(
    '/api/v1/customer/payment-methods',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function setDefaultCustomerPaymentMethod(
  id: string,
  token: string,
): Promise<UserPaymentMethod[]> {
  return apiFetch<UserPaymentMethod[]>(
    `/api/v1/customer/payment-methods/${encodeURIComponent(id)}/default`,
    { method: 'PATCH' },
    token,
  );
}

export async function deleteCustomerPaymentMethod(
  id: string,
  token: string,
): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>(
    `/api/v1/customer/payment-methods/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export async function fetchCustomerGiftCards(token: string): Promise<GiftCardWallet> {
  return apiFetch<GiftCardWallet>('/api/v1/customer/gift-cards', {}, token);
}

export async function redeemCustomerGiftCard(
  code: string,
  token: string,
): Promise<GiftCardWallet> {
  return apiFetch<GiftCardWallet>(
    '/api/v1/customer/gift-cards/redeem',
    { method: 'POST', body: JSON.stringify({ code }) },
    token,
  );
}

export async function issueCustomerGiftCard(
  payload: { amountInr: number; note?: string; autoRedeem?: boolean },
  token: string,
): Promise<GiftCardWallet & { issuedCard: GiftCardWallet['cards'][number] }> {
  return apiFetch<GiftCardWallet & { issuedCard: GiftCardWallet['cards'][number] }>(
    '/api/v1/customer/gift-cards/issue',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export async function fetchBuyAgainSuggestions(token: string): Promise<BuyAgainItem[]> {
  return apiFetch<BuyAgainItem[]>('/api/v1/customer/buy-again', {}, token);
}

export async function fetchRecentActivities(token: string): Promise<RecentActivityItem[]> {
  return apiFetch<RecentActivityItem[]>('/api/v1/customer/activity', {}, token);
}

export async function recordProductVisit(productId: string, token: string): Promise<void> {
  try {
    await apiFetch(
      '/api/v1/customer/activity/view',
      { method: 'POST', body: JSON.stringify({ productId }) },
      token,
    );
  } catch {
    // Non-blocking activity telemetry
  }
}

export async function clearRecentActivitiesApi(token: string): Promise<void> {
  await apiFetch('/api/v1/customer/activity', { method: 'DELETE' }, token);
}
