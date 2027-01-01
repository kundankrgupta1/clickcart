import {
  AuthUser,
  BuyAgainItem,
  CartDeliveryEstimate,
  Category,
  CustomerProfileSummary,
  DeliveryCheckResult,
  GiftCardWallet,
  HeroBanner,
  Order,
  PublicOrderTracking,
  PaymentMethodType,
  Product,
  RecentActivityItem,
  SearchSuggestion,
  UserAddress,
  UserPaymentMethod,
  FilterFacet,
  StorefrontPageData,
  CollectionPageData,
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
  /** Attribute filters as JSON, e.g. {"size":["M"],"screenSize":{"min":40}}. Needs a category. */
  filters?: string;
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
  if (params.filters) search.set('filters', params.filters);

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

export interface EnabledVertical {
  key: string;
  name: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
}

/** FR-BIZ-001: the business verticals the store sells, in menu order. */
export async function fetchEnabledVerticals(): Promise<EnabledVertical[]> {
  try {
    return await apiFetch<EnabledVertical[]>('/api/v1/business/verticals');
  } catch {
    return [];
  }
}

/** found: the data; missing: the API said 404; error: the API could not be reached. */
export type Lookup<T> = { status: 'found'; data: T } | { status: 'missing' } | { status: 'error' };

async function lookup<T>(path: string): Promise<Lookup<T>> {
  try {
    const res = await fetch(`${API_BASE_URL}${path}`, { cache: 'no-store' });
    if (res.status === 404) return { status: 'missing' };
    if (!res.ok) return { status: 'error' };
    const json = (await res.json()) as { data: T };
    return { status: 'found', data: json.data };
  } catch {
    return { status: 'error' };
  }
}

const previewQuery = (preview?: string) => (preview ? `?preview=${encodeURIComponent(preview)}` : '');

/** A landing page: 'home', a vertical key (fashion, electronics, ...) or a campaign slug. */
export const fetchStorefrontPage = (slug: string, preview?: string) =>
  lookup<StorefrontPageData>(`/api/v1/storefront/pages/${encodeURIComponent(slug)}${previewQuery(preview)}`);

export const fetchCollectionPage = (slug: string, preview?: string) =>
  lookup<CollectionPageData>(`/api/v1/collections/${encodeURIComponent(slug)}${previewQuery(preview)}`);

/** Attribute filters for a category listing, with only the values its products have. */
export async function fetchListingFilters(category: string, subcategory?: string): Promise<FilterFacet[]> {
  const search = new URLSearchParams({ category });
  if (subcategory) search.set('subcategory', subcategory);
  try {
    return await apiFetch<FilterFacet[]>(`/api/v1/products/filters?${search.toString()}`);
  } catch {
    return [];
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
    paymentProvider: 'RAZORPAY' | 'COD';
    currency: string;
    guestToken?: string;
    items: Array<{ variantId: string; quantity: number }>;
    couponCode?: string;
    /** FR-INVC-001: a business buyer's GSTIN and registered name, for a B2B tax invoice. */
    buyerGstin?: string;
    buyerBusinessName?: string;
    /** Total the customer reviewed; the order is refused (409) if the server total differs. */
    expectedTotalCents?: number;
  },
  token?: string | null,
  /** FR-ORD-004: the same key on a retry returns the first order instead of placing a second. */
  idempotencyKey?: string,
) {
  return apiFetch<{
    order: Order;
    /** null when a replayed checkout's order is no longer waiting for payment. */
    paymentIntent: {
      provider: 'RAZORPAY';
      referenceId: string;
      mode: 'live' | 'sandbox';
      clientPayload: Record<string, string | number | boolean>;
    } | null;
    replayed?: boolean;
  }>(
    '/api/v1/orders/checkout',
    {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    },
    token,
  );
}

export async function verifyOrderPayment(
  orderNumber: string,
  payload: Record<string, string>,
  token?: string | null,
) {
  return apiFetch<Order>(
    `/api/v1/orders/${encodeURIComponent(orderNumber)}/verify-payment`,
    { method: 'POST', body: JSON.stringify({ payload }) },
    token,
  );
}

export async function trackOrderByNumber(orderNumber: string): Promise<PublicOrderTracking | null> {
  try {
    return await apiFetch<PublicOrderTracking>(`/api/v1/orders/track/${encodeURIComponent(orderNumber)}`);
  } catch {
    return null;
  }
}

/** Full order, only for its signed-in owner (null for anyone else). */
export async function fetchMyOrder(orderNumber: string, token: string): Promise<Order | null> {
  try {
    return await apiFetch<Order>(`/api/v1/orders/my/${encodeURIComponent(orderNumber)}`, {}, token);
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

/** FR-INVC-001: the tax invoices of one of the signed-in customer's orders (one per dispatched package). */
export const fetchMyOrderInvoices = (orderNumber: string, token: string) =>
  apiFetch<Array<{ id: string; invoiceNumber: string; invoiceDate: string; shipmentId: string; totalCents: number; status: string }>>(
    `/api/v1/orders/my/${encodeURIComponent(orderNumber)}/invoices`,
    {},
    token,
  );

/** Downloads an invoice PDF with the customer's token (the link is not public). */
export async function downloadMyInvoice(orderNumber: string, invoice: { id: string; invoiceNumber: string }, token: string) {
  const res = await fetch(`${API_BASE_URL}/api/v1/orders/my/${encodeURIComponent(orderNumber)}/invoices/${invoice.id}/pdf?download=1`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Could not download the invoice. Please try again.');
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = `${invoice.invoiceNumber.replace(/\//g, '-')}.pdf`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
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

// ---------------------------------------------------------------- delivery & serviceability

export async function checkDelivery(payload: {
  productId: string;
  variantId?: string;
  deliveryPincode: string;
  quantity?: number;
}): Promise<DeliveryCheckResult> {
  return apiFetch<DeliveryCheckResult>('/api/v1/delivery/check', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function estimateCartDelivery(payload: {
  deliveryPincode: string;
  items: Array<{ variantId: string; quantity: number }>;
}): Promise<CartDeliveryEstimate> {
  return apiFetch<CartDeliveryEstimate>('/api/v1/cart/estimate-delivery', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------- pricing quote and offers (master §10, §11)

export interface CartQuoteItem {
  variantId: string;
  quantity: number;
  unitPriceCents: number;
  mrpCents: number | null;
  grossCents: number;
  discountCents: number;
  netCents: number;
  taxCents: number;
  offerLabel: string | null;
  discountPercent: number | null;
}

export type CouponResult =
  | { status: 'NONE' }
  | { status: 'APPLIED'; code: string; label: string; discountCents: number; shippingDiscountCents: number }
  | { status: 'REJECTED'; code: string; message: string };

export interface CartQuote {
  items: CartQuoteItem[];
  coupon: CouponResult;
  offers: Array<{ label: string; kind: 'AUTOMATIC' | 'COUPON'; code: string | null; discountCents: number }>;
  totals: {
    grossCents: number;
    automaticDiscountCents: number;
    couponDiscountCents: number;
    discountCents: number;
    itemsNetCents: number;
    shippingCents: number;
    shippingDiscountCents: number;
    shippingPayableCents: number;
    taxCents: number;
    totalCents: number;
  };
  delivery: { deliverable: boolean; message: string; pincode: string } | null;
  notForSale: string[];
}

/** The server's price for the cart: offers, coupon, shipping and the GST included. */
export const fetchCartQuote = (
  body: { items: Array<{ variantId: string; quantity: number }>; couponCode?: string; postalCode?: string; stateProvince?: string },
  token?: string | null,
) => apiFetch<CartQuote>('/api/v1/orders/quote', { method: 'POST', body: JSON.stringify(body) }, token);

export interface ProductOffers {
  productId: string;
  offers: Array<{ id: string; label: string; benefit: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING'; percentBps: number | null; amountCents: number | null; maxDiscountCents: number | null; minOrderCents: number | null; endsAt: string | null }>;
  variants: Array<{ variantId: string; priceCents: number; offerPriceCents: number | null; offerLabel: string | null }>;
}

export async function fetchProductOffers(productId: string): Promise<ProductOffers | null> {
  try {
    return await apiFetch<ProductOffers>(`/api/v1/promotions/product/${productId}`);
  } catch {
    return null;
  }
}

export const fetchGstStates = () => apiFetch<Array<{ code: string; name: string }>>('/api/v1/tax/states');

// -------------------- RETURNS, REFUNDS, BANK ACCOUNT (FR-RET-001) --------------------

export type ReturnReasonCode = 'DAMAGED' | 'DEFECTIVE' | 'WRONG_ITEM' | 'NOT_AS_DESCRIBED' | 'SIZE_FIT' | 'CHANGED_MIND' | 'OTHER';

export interface ReturnLine {
  orderItemId: string;
  productTitle: string;
  sku: string;
  quantity: number;
  isReplacement: boolean;
  refund: boolean;
  replace: boolean;
  maxQuantity: number;
  windowEndsAt: string | null;
  blocked: string | null;
}

export interface CustomerReturn {
  id: string;
  returnNumber: string;
  shipmentNumber: string | null;
  status: string;
  resolution: 'REFUND' | 'REPLACE';
  reasonLabel: string;
  rejectionReason: string | null;
  pickupCourierName: string | null;
  pickupAwbNumber: string | null;
  pickupTrackingUrl: string | null;
  inspectionNote: string | null;
  replacement: { shipmentNumber: string; shipmentStatus: string } | null;
  createdAt: string;
  items: Array<{ id: string; productTitle: string; quantity: number; restockedQty: number; damagedQty: number; rejectedQty: number }>;
}

export interface CustomerRefund {
  id: string;
  refundNumber: string;
  reason: string;
  amountCents: number;
  method: 'RAZORPAY' | 'BANK_TRANSFER' | 'SANDBOX';
  status: 'AWAITING_BANK_DETAILS' | 'READY' | 'SENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED' | 'CANCELLED';
  returnRequestId: string | null;
  creditNoteId: string | null;
  processedAt: string | null;
  bankReference: string | null;
  createdAt: string;
}

export interface CustomerReturnsView {
  reasons: Record<ReturnReasonCode, string>;
  parcels: Array<{ shipmentId: string; shipmentNumber: string; kind: 'ORDER' | 'REPLACEMENT'; status: string; deliveredAt: string | null; items: ReturnLine[] }>;
  returns: CustomerReturn[];
  refunds: CustomerRefund[];
  paymentProvider: string;
}

export const fetchMyOrderReturns = (orderNumber: string, token: string) =>
  apiFetch<CustomerReturnsView>(`/api/v1/orders/my/${encodeURIComponent(orderNumber)}/returns`, {}, token);

export const requestReturn = (
  orderNumber: string,
  body: { shipmentId: string; resolution: 'REFUND' | 'REPLACE'; reason: ReturnReasonCode; note?: string; items: Array<{ orderItemId: string; quantity: number }> },
  token: string,
) => apiFetch<CustomerReturn>(`/api/v1/orders/my/${encodeURIComponent(orderNumber)}/returns`, { method: 'POST', body: JSON.stringify(body) }, token);

export const cancelMyReturn = (orderNumber: string, id: string, token: string) =>
  apiFetch<CustomerReturn>(`/api/v1/orders/my/${encodeURIComponent(orderNumber)}/returns/${id}/cancel`, { method: 'POST', body: '{}' }, token);

export interface RefundBankAccount {
  holderName: string;
  accountMasked: string;
  ifsc: string;
  updatedAt: string;
}

export const fetchRefundBankAccount = (token: string) => apiFetch<RefundBankAccount | null>('/api/v1/customer/bank-account', {}, token);

export const saveRefundBankAccount = (body: { holderName: string; accountNumber: string; confirmAccountNumber: string; ifsc: string }, token: string) =>
  apiFetch<RefundBankAccount>('/api/v1/customer/bank-account', { method: 'PUT', body: JSON.stringify(body) }, token);

/** Downloads a credit note PDF with the customer's token. */
export async function downloadMyCreditNote(orderNumber: string, creditNoteId: string, token: string) {
  const res = await fetch(`${API_BASE_URL}/api/v1/orders/my/${encodeURIComponent(orderNumber)}/credit-notes/${creditNoteId}/pdf`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Could not download the credit note. Please try again.');
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'CreditNote.pdf';
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
