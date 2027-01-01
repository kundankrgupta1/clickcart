import {
  AnalyticsOverview,
  AdminAccount,
  AdminRole,
  Category,
  CategoryAttributeField,
  HeroBanner,
  HeroLinkType,
  LowStockAlert,
  Order,
  OrderStatus,
  Product,
  SalesReportRow,
  Warehouse,
} from './types';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || 'http://localhost:4000';

export const STOREFRONT_URL =
  process.env.NEXT_PUBLIC_STOREFRONT_URL?.replace(/\/$/, '') || 'http://localhost:3003';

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

/** Admin panel sign-in against the `admins` table (SUPER_ADMIN / ADMIN only; enforced by the API). */
export async function adminLoginRequest(email: string, password: string) {
  const res = await apiFetch<{ accessToken: string; admin: AdminAccount }>('/api/v1/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (res.admin.role !== 'SUPER_ADMIN' && res.admin.role !== 'ADMIN') {
    throw new Error('Access denied: admin panel requires a SUPER_ADMIN or ADMIN account');
  }
  return { accessToken: res.accessToken, user: res.admin };
}

export async function fetchCategories(): Promise<Category[]> {
  return apiFetch<Category[]>('/api/v1/categories');
}

/** All categories and subcategories, inactive included, with their attribute definitions. */
export const fetchAdminCategories = (token?: string | null) =>
  apiFetch<Category[]>('/api/v1/admin/categories', {}, token);

/** Replace the attribute definitions of a category, or of a subcategory when sub is true. */
export const updateAttributeDefinitions = (
  id: string,
  attributes: CategoryAttributeField[],
  sub: boolean,
  token?: string | null,
) =>
  apiFetch<Category[]>(
    `/api/v1/admin/categories/${sub ? 'subcategories/' : ''}${id}/attributes`,
    { method: 'PUT', body: JSON.stringify({ attributes }) },
    token,
  );

export interface BusinessVerticalState {
  key: string;
  name: string;
  enabled: boolean;
  category: { id: string; name: string; slug: string } | null;
  products: number;
  activeProducts: number;
}

export interface BusinessSettingsView {
  onboardingCompletedAt: string | null;
  updatedAt: string;
  verticals: BusinessVerticalState[];
}

/** FR-BIZ-001: the business verticals and which are switched on. */
export const fetchBusinessSettings = (token?: string | null) =>
  apiFetch<BusinessSettingsView>('/api/v1/admin/business-settings', {}, token);

/** Switch verticals on or off (at least one). Hides, never deletes, catalogue data. */
export const updateBusinessSettings = (
  body: { enabledVerticals: string[]; completeOnboarding?: boolean },
  token?: string | null,
) =>
  apiFetch<BusinessSettingsView>(
    '/api/v1/admin/business-settings',
    { method: 'PUT', body: JSON.stringify(body) },
    token,
  );

export interface VariantCombination {
  attributes: Record<string, string>;
  sku: string;
  exists: boolean;
}

/** Every combination of the chosen option values, with suggested unique SKU codes. Creates nothing. */
export const previewVariantCombinations = (
  body: {
    categoryId: string;
    subcategoryId?: string;
    productId?: string;
    values: Record<string, string[]>;
    skuPrefix?: string;
  },
  token?: string | null,
) =>
  apiFetch<{ combinations: VariantCombination[] }>(
    '/api/v1/admin/products/variant-combinations',
    { method: 'POST', body: JSON.stringify(body) },
    token,
  );

export async function fetchAdminAnalytics(token?: string | null): Promise<AnalyticsOverview> {
  return apiFetch<AnalyticsOverview>('/api/v1/admin/analytics/overview', {}, token);
}

export async function fetchLowStockAlerts(token?: string | null): Promise<LowStockAlert[]> {
  return apiFetch<LowStockAlert[]>('/api/v1/admin/inventory/low-stock', {}, token);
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

// ---------------------------------------------------------------- warehouses & warehouse stock

export interface WarehouseInput {
  name: string;
  code: string;
  addressLine?: string;
  city: string;
  state: string;
  pincode: string;
  latitude?: number | null;
  longitude?: number | null;
  priority?: number;
  isActive?: boolean;
  supportedCategories?: string[];
  opensAt?: string;
  closesAt?: string;
  orderCutoff?: string;
  workingDays?: number[];
  prepDays?: number;
  dailyCapacity?: number | null;
  logisticsProviders?: string[];
}

export interface WarehouseStockRow {
  id: string;
  warehouseId: string;
  warehouseCode: string;
  warehouseName: string;
  variantId: string;
  sku: string;
  attributes: Record<string, string>;
  productId: string;
  productTitle: string;
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  damagedQty?: number;
  quarantinedQty?: number;
  inTransitQty?: number;
  shelfLocation: string | null;
  updatedAt: string;
}

export async function fetchWarehouses(token?: string | null): Promise<Warehouse[]> {
  return apiFetch<Warehouse[]>('/api/v1/admin/warehouses', {}, token);
}

export async function createWarehouse(payload: WarehouseInput, token?: string | null) {
  return apiFetch<Warehouse>('/api/v1/admin/warehouses', { method: 'POST', body: JSON.stringify(payload) }, token);
}

export async function updateWarehouse(id: string, payload: Partial<WarehouseInput>, token?: string | null) {
  return apiFetch<Warehouse>(
    `/api/v1/admin/warehouses/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function deleteWarehouse(id: string, token?: string | null) {
  return apiFetch<{ deleted: boolean }>(
    `/api/v1/admin/warehouses/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    token,
  );
}

export async function fetchWarehouseStock(
  query: { warehouseId?: string; q?: string; limit?: number; offset?: number },
  token?: string | null,
): Promise<{ total: number; items: WarehouseStockRow[] }> {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== '') params.set(k, String(v));
  }
  return apiFetch(`/api/v1/admin/inventory/stock?${params.toString()}`, {}, token);
}

// ---------------------------------------------------------------- warehouse staff (WMS accounts)

export const WMS_URL = process.env.NEXT_PUBLIC_WMS_URL?.replace(/\/$/, '') || 'http://localhost:3004';

export type WarehouseStaffRole = 'MANAGER' | 'INVENTORY' | 'PICKER' | 'PACKER' | 'DISPATCHER';

export interface WarehouseStaffMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: WarehouseStaffRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

const staffPath = (warehouseId: string) => `/api/v1/admin/warehouses/${encodeURIComponent(warehouseId)}/staff`;

export async function fetchWarehouseStaff(warehouseId: string, token?: string | null) {
  return apiFetch<WarehouseStaffMember[]>(staffPath(warehouseId), {}, token);
}

export async function createWarehouseStaff(
  warehouseId: string,
  payload: { fullName: string; email: string; phone?: string; password: string; role: WarehouseStaffRole },
  token?: string | null,
) {
  return apiFetch<WarehouseStaffMember>(staffPath(warehouseId), { method: 'POST', body: JSON.stringify(payload) }, token);
}

export async function updateWarehouseStaff(
  warehouseId: string,
  staffId: string,
  payload: { role?: WarehouseStaffRole; isActive?: boolean; fullName?: string; phone?: string },
  token?: string | null,
) {
  return apiFetch<WarehouseStaffMember>(
    `${staffPath(warehouseId)}/${encodeURIComponent(staffId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export async function resetWarehouseStaffPassword(
  warehouseId: string,
  staffId: string,
  password: string,
  token?: string | null,
) {
  return apiFetch<{ reset: boolean }>(
    `${staffPath(warehouseId)}/${encodeURIComponent(staffId)}/reset-password`,
    { method: 'POST', body: JSON.stringify({ password }) },
    token,
  );
}

// ---------------------------------------------------------------- own profile (admins table)

export interface AdminProfile {
  id: string;
  email: string;
  name: string;
  phone: string | null;
  role: AdminRole;
  warehouseId: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  emailVerifiedAt?: string | null;
  passwordChangedAt?: string | null;
  createdAt: string;
}

export const fetchAdminProfile = (token?: string | null) =>
  apiFetch<AdminProfile>('/api/v1/admin/auth/me', {}, token);

export const updateAdminProfile = (body: { name?: string; phone?: string | null }, token?: string | null) =>
  apiFetch<AdminProfile>('/api/v1/admin/auth/me', { method: 'PATCH', body: JSON.stringify(body) }, token);

export const changeAdminPassword = (
  body: { currentPassword: string; newPassword: string },
  token?: string | null,
) => apiFetch<{ updated: true; accessToken: string }>('/api/v1/admin/auth/change-password', { method: 'POST', body: JSON.stringify(body) }, token);

// ---- Central admin accounts (SUPER_ADMIN only) ----

export interface CentralAdminAccount {
  id: string;
  name: string;
  email: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export const fetchAdminAccounts = (token?: string | null) => apiFetch<CentralAdminAccount[]>('/api/v1/admin/admins', {}, token);

export const resetAdminAccountPassword = (id: string, password: string, token?: string | null) =>
  apiFetch<{ reset: true }>(`/api/v1/admin/admins/${id}/reset-password`, { method: 'POST', body: JSON.stringify({ password }) }, token);

// ---------- Collections and storefront pages (FR-MER-001, FR-STF-001) ----------

export type CollectionMode = 'MANUAL' | 'AUTOMATIC';
export type PublishStatus = 'DRAFT' | 'PUBLISHED';
export type CollectionSort = 'FEATURED' | 'NEWEST' | 'BEST_SELLING' | 'PRICE_ASC' | 'PRICE_DESC' | 'RATING';

export interface CollectionRule {
  categoryIds?: string[];
  subcategoryIds?: string[];
  brands?: string[];
  minPriceCents?: number;
  maxPriceCents?: number;
  newWithinDays?: number;
  onlyDiscounted?: boolean;
  attributes?: Record<string, string[]>;
  sort?: CollectionSort;
}

export interface AdminCollection {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  imageR2Key: string | null;
  mode: CollectionMode;
  verticals: string[];
  rule: CollectionRule;
  productLimit: number;
  status: PublishStatus;
  startsAt: string | null;
  endsAt: string | null;
  live: boolean;
  updatedAt: string;
  pickedCount?: number;
  productIds?: string[];
}

export interface CollectionInput {
  name: string;
  slug?: string;
  description?: string;
  imageUrl?: string;
  imageR2Key?: string;
  mode: CollectionMode;
  verticals?: string[];
  rule?: CollectionRule;
  productIds?: string[];
  productLimit?: number;
  status?: PublishStatus;
  startsAt?: string | null;
  endsAt?: string | null;
}

export const fetchAdminCollections = (token?: string | null) =>
  apiFetch<AdminCollection[]>('/api/v1/admin/collections', {}, token);
export const fetchAdminCollection = (id: string, token?: string | null) =>
  apiFetch<AdminCollection>(`/api/v1/admin/collections/${id}`, {}, token);
export const saveAdminCollection = (id: string | null, body: CollectionInput, token?: string | null) =>
  apiFetch<AdminCollection>(
    id ? `/api/v1/admin/collections/${id}` : '/api/v1/admin/collections',
    { method: id ? 'PUT' : 'POST', body: JSON.stringify(body) },
    token,
  );
export const deleteAdminCollection = (id: string, token?: string | null) =>
  apiFetch<{ deleted: boolean }>(`/api/v1/admin/collections/${id}`, { method: 'DELETE' }, token);
/** The products these (unsaved) settings would show now. */
export const previewCollectionProducts = (
  body: Pick<CollectionInput, 'mode' | 'rule' | 'productIds' | 'verticals' | 'productLimit'>,
  token?: string | null,
) =>
  apiFetch<{ products: Product[]; count: number }>(
    '/api/v1/admin/collections/preview',
    { method: 'POST', body: JSON.stringify(body) },
    token,
  );
export const collectionPreviewLink = (id: string, token?: string | null) =>
  apiFetch<{ path: string; expiresAt: string }>(`/api/v1/admin/collections/${id}/preview-link`, { method: 'POST' }, token);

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

export type LinkTarget =
  | { type: 'CATEGORY'; slug: string }
  | { type: 'SUBCATEGORY'; categorySlug: string; slug: string }
  | { type: 'BRAND'; brand: string }
  | { type: 'COLLECTION'; slug: string }
  | { type: 'LISTING'; category?: string; subcategory?: string; brand?: string; maxPrice?: number }
  | { type: 'PRODUCT'; slug: string }
  | { type: 'CAMPAIGN'; slug: string }
  | { type: 'VERTICAL'; key: string };

export interface BannerItem {
  imageUrl: string;
  imageR2Key?: string;
  title?: string;
  subtitle?: string;
  badge?: string;
  link?: LinkTarget;
}

export interface SectionConfig {
  items?: BannerItem[];
  useHeroBanners?: boolean;
  collectionId?: string;
  productIds?: string[];
  limit?: number;
  categoryIds?: string[];
  subcategoryIds?: string[];
  collectionIds?: string[];
  brand?: string;
  imageUrl?: string;
  imageR2Key?: string;
  campaignIds?: string[];
}

export type SectionState = 'SHOWING' | 'OFF' | 'SCHEDULED' | 'ENDED' | 'NO_CONTENT';

export interface AdminSection {
  id: string;
  layout: SectionLayout;
  title: string | null;
  subtitle: string | null;
  config: SectionConfig;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  isSponsored: boolean;
  sponsorName: string | null;
  state: SectionState;
}

export interface SectionInput {
  layout: SectionLayout;
  title?: string;
  subtitle?: string;
  config?: SectionConfig;
  isActive?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
  isSponsored?: boolean;
  sponsorName?: string;
}

export type StorefrontPageKind = 'HOME' | 'VERTICAL' | 'CAMPAIGN';

export interface AdminStorefrontPage {
  id: string;
  slug: string;
  kind: StorefrontPageKind;
  vertical: string | null;
  title: string;
  summary: string | null;
  imageUrl: string | null;
  imageR2Key: string | null;
  status: PublishStatus;
  startsAt: string | null;
  endsAt: string | null;
  live: boolean;
  path: string;
  sectionCount?: number;
  sections?: AdminSection[];
}

export interface PageInput {
  title: string;
  slug?: string;
  summary?: string;
  imageUrl?: string;
  imageR2Key?: string;
  status?: PublishStatus;
  startsAt?: string | null;
  endsAt?: string | null;
}

export interface StorefrontOptions {
  brands: string[];
  collections: Array<{ id: string; name: string; slug: string; status: PublishStatus; live: boolean }>;
  campaigns: Array<{ id: string; title: string; slug: string; status: PublishStatus; live: boolean }>;
  verticals: Array<{ key: string; name: string }>;
}

export const fetchStorefrontOptions = (token?: string | null) =>
  apiFetch<StorefrontOptions>('/api/v1/admin/storefront/options', {}, token);
export const fetchStorefrontPages = (token?: string | null) =>
  apiFetch<AdminStorefrontPage[]>('/api/v1/admin/storefront/pages', {}, token);
export const fetchStorefrontPage = (id: string, token?: string | null) =>
  apiFetch<AdminStorefrontPage>(`/api/v1/admin/storefront/pages/${id}`, {}, token);
export const createCampaignPage = (body: PageInput, token?: string | null) =>
  apiFetch<AdminStorefrontPage>('/api/v1/admin/storefront/pages', { method: 'POST', body: JSON.stringify(body) }, token);
export const updateStorefrontPage = (id: string, body: PageInput, token?: string | null) =>
  apiFetch<AdminStorefrontPage>(`/api/v1/admin/storefront/pages/${id}`, { method: 'PUT', body: JSON.stringify(body) }, token);
export const deleteCampaignPage = (id: string, token?: string | null) =>
  apiFetch<{ deleted: boolean }>(`/api/v1/admin/storefront/pages/${id}`, { method: 'DELETE' }, token);
export const pagePreviewLink = (id: string, token?: string | null) =>
  apiFetch<{ path: string; expiresAt: string }>(`/api/v1/admin/storefront/pages/${id}/preview-link`, { method: 'POST' }, token);
export const addStorefrontSection = (pageId: string, body: SectionInput, token?: string | null) =>
  apiFetch<AdminStorefrontPage>(`/api/v1/admin/storefront/pages/${pageId}/sections`, { method: 'POST', body: JSON.stringify(body) }, token);
export const updateStorefrontSection = (id: string, body: SectionInput, token?: string | null) =>
  apiFetch<AdminStorefrontPage>(`/api/v1/admin/storefront/sections/${id}`, { method: 'PUT', body: JSON.stringify(body) }, token);
export const deleteStorefrontSection = (id: string, token?: string | null) =>
  apiFetch<AdminStorefrontPage>(`/api/v1/admin/storefront/sections/${id}`, { method: 'DELETE' }, token);
export const reorderStorefrontSections = (pageId: string, sectionIds: string[], token?: string | null) =>
  apiFetch<AdminStorefrontPage>(
    `/api/v1/admin/storefront/pages/${pageId}/sections/order`,
    { method: 'PUT', body: JSON.stringify({ sectionIds }) },
    token,
  );

// ---------------------------------------------------------------- GST and tax (FR-TAX-001)

export type TaxClassification = 'TAXABLE' | 'NIL_RATED' | 'EXEMPT' | 'NON_GST';
export type TaxThresholdBasis = 'UNIT_SELLING_PRICE' | 'UNIT_TAXABLE_VALUE';
export type TaxRuleStatus = 'DRAFT' | 'VERIFIED' | 'RETIRED';
export type GstRegistrationType = 'REGULAR' | 'COMPOSITION' | 'CASUAL_TAXABLE' | 'SEZ';
export type GstRegistrationStatus = 'ACTIVE' | 'SUSPENDED' | 'CANCELLED';

export interface GstState {
  code: string;
  name: string;
}

export interface GstRegistrationInput {
  gstin?: string;
  legalName: string;
  tradeName?: string | null;
  registeredAddress: string;
  registrationType: GstRegistrationType;
  status: GstRegistrationStatus;
  /** As on the certificate, e.g. Proprietorship. */
  constitution?: string | null;
  stateJurisdiction?: string | null;
  centralJurisdiction?: string | null;
}

export interface GstRegistrationView extends Required<Omit<GstRegistrationInput, 'tradeName' | 'constitution' | 'stateJurisdiction' | 'centralJurisdiction'>> {
  id: string;
  tradeName: string | null;
  constitution: string | null;
  stateJurisdiction: string | null;
  centralJurisdiction: string | null;
  pan: string;
  stateCode: string;
  stateName: string | null;
  warehouses: Array<{ id: string; name: string; code: string }>;
}

export interface HsnView {
  code: string;
  description: string;
  isActive: boolean;
  classification: TaxClassification;
  productCount: number;
  verifiedRuleCount: number;
}

export interface TaxRuleInput {
  hsnCode: string;
  classification: TaxClassification;
  rateBps: number;
  cessBps: number;
  minValueExclusiveCents: number | null;
  maxValueInclusiveCents: number | null;
  thresholdBasis: TaxThresholdBasis;
  effectiveFrom: string;
  effectiveTo: string | null;
  notificationRef: string | null;
  priority: number;
  notes: string | null;
}

export interface TaxRuleView extends TaxRuleInput {
  id: string;
  status: TaxRuleStatus;
  verifiedByName: string | null;
  verifiedAt: string | null;
  inForceToday: boolean;
  createdAt: string;
}

export interface TaxRuleAuditEntry {
  id: string;
  action: string;
  snapshot: Record<string, unknown>;
  adminId: string | null;
  createdAt: string;
}

export interface TaxCoverage {
  date: string;
  activeProducts: number;
  withoutHsn: number;
  withoutGstSlab: number;
  warehousesWithoutRegistration: number;
  activeWarehouses: number;
  registrations: number;
  ready: boolean;
  products: Array<{ id: string; title: string; brand: string; hsnCode: string | null; gstRateBps: number | null; categoryName: string; reason: 'NO_HSN' | 'NO_GST_SLAB' }>;
  warehouses: Array<{ id: string; name: string; code: string; state: string; stateCode: string | null; gstRegistrationId: string | null }>;
}

const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

export const fetchGstStates = () => apiFetch<GstState[]>('/api/v1/tax/states');
export const fetchTaxCoverage = (token?: string | null) => apiFetch<TaxCoverage>('/api/v1/admin/tax/coverage', {}, token);
export const fetchGstRegistrations = (token?: string | null) => apiFetch<GstRegistrationView[]>('/api/v1/admin/tax/registrations', {}, token);
export const createGstRegistration = (body: GstRegistrationInput, token?: string | null) =>
  apiFetch<GstRegistrationView>('/api/v1/admin/tax/registrations', json('POST', body), token);
export const updateGstRegistration = (id: string, body: GstRegistrationInput, token?: string | null) =>
  apiFetch<GstRegistrationView>(`/api/v1/admin/tax/registrations/${id}`, json('PUT', body), token);
export const setWarehouseGstRegistration = (warehouseId: string, gstRegistrationId: string | null, token?: string | null) =>
  apiFetch<{ id: string; gstRegistrationId: string | null }>(`/api/v1/admin/warehouses/${warehouseId}/gst-registration`, json('PUT', { gstRegistrationId }), token);
export const fetchHsnCodes = (token?: string | null) => apiFetch<HsnView[]>('/api/v1/admin/tax/hsn', {}, token);
export const createHsnCode = (body: { code: string; description: string; classification: TaxClassification; isActive: boolean }, token?: string | null) =>
  apiFetch<HsnView>('/api/v1/admin/tax/hsn', json('POST', body), token);
export const updateHsnCode = (code: string, body: { description: string; classification: TaxClassification; isActive: boolean }, token?: string | null) =>
  apiFetch<HsnView>(`/api/v1/admin/tax/hsn/${code}`, json('PUT', body), token);
export const fetchTaxRules = (token?: string | null) => apiFetch<TaxRuleView[]>('/api/v1/admin/tax/rules', {}, token);
export const createTaxRule = (body: TaxRuleInput, token?: string | null) => apiFetch<TaxRuleView>('/api/v1/admin/tax/rules', json('POST', body), token);
export const updateTaxRule = (id: string, body: TaxRuleInput, token?: string | null) =>
  apiFetch<TaxRuleView>(`/api/v1/admin/tax/rules/${id}`, json('PUT', body), token);
export const verifyTaxRule = (id: string, body: { verifiedByName: string; notificationRef: string; confirmChecked: boolean }, token?: string | null) =>
  apiFetch<TaxRuleView>(`/api/v1/admin/tax/rules/${id}/verify`, json('POST', body), token);
export const endTaxRule = (id: string, effectiveTo: string, token?: string | null) =>
  apiFetch<TaxRuleView>(`/api/v1/admin/tax/rules/${id}/end`, json('POST', { effectiveTo }), token);
export const retireTaxRule = (id: string, token?: string | null) => apiFetch<TaxRuleView>(`/api/v1/admin/tax/rules/${id}/retire`, { method: 'POST' }, token);
export const fetchTaxRuleAudit = (id: string, token?: string | null) => apiFetch<TaxRuleAuditEntry[]>(`/api/v1/admin/tax/rules/${id}/audit`, {}, token);

// ---------------------------------------------------------------- promotions (master §11)

export type PromotionKind = 'AUTOMATIC' | 'COUPON';
export type PromotionBenefit = 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
export type PromotionScope = 'ALL' | 'PRODUCTS' | 'CATEGORIES' | 'BRANDS';
export type PromotionStatus = 'DRAFT' | 'ACTIVE' | 'PAUSED';

export interface PromotionInput {
  name: string;
  label: string;
  kind: PromotionKind;
  code: string | null;
  benefit: PromotionBenefit;
  percentBps: number | null;
  amountCents: number | null;
  maxDiscountCents: number | null;
  minOrderCents: number | null;
  appliesTo: PromotionScope;
  productIds: string[];
  categoryIds: string[];
  brands: string[];
  startsAt: string | null;
  endsAt: string | null;
  usageLimit: number | null;
  perCustomerLimit: number | null;
  combinableWithAutomatic: boolean;
  priority: number;
  status: PromotionStatus;
}

export interface PromotionView extends PromotionInput {
  id: string;
  state: 'DRAFT' | 'PAUSED' | 'SCHEDULED' | 'ENDED' | 'LIVE';
  uses?: number;
  discountGivenCents?: number;
  createdAt: string;
}

export const fetchPromotions = (token?: string | null) => apiFetch<PromotionView[]>('/api/v1/admin/promotions', {}, token);
export const fetchPromotion = (id: string, token?: string | null) => apiFetch<PromotionView>(`/api/v1/admin/promotions/${id}`, {}, token);
export const createPromotion = (body: PromotionInput, token?: string | null) => apiFetch<PromotionView>('/api/v1/admin/promotions', json('POST', body), token);
export const updatePromotion = (id: string, body: PromotionInput, token?: string | null) =>
  apiFetch<PromotionView>(`/api/v1/admin/promotions/${id}`, json('PUT', body), token);
export const deletePromotion = (id: string, token?: string | null) => apiFetch<{ deleted: boolean }>(`/api/v1/admin/promotions/${id}`, { method: 'DELETE' }, token);

// ---------------------------------------------------------------- Phase 4: calendar, transfers, reconciliation

export interface WarehouseHoliday {
  id: string;
  warehouseId: string;
  date: string;
  reason: string;
}

export const fetchWarehouseHolidays = (warehouseId: string, token?: string | null) =>
  apiFetch<WarehouseHoliday[]>(`/api/v1/admin/warehouses/${warehouseId}/holidays`, {}, token);
export const addWarehouseHoliday = (warehouseId: string, body: { date: string; reason: string }, token?: string | null) =>
  apiFetch<WarehouseHoliday>(`/api/v1/admin/warehouses/${warehouseId}/holidays`, json('POST', body), token);
export const removeWarehouseHoliday = (warehouseId: string, holidayId: string, token?: string | null) =>
  apiFetch<{ deleted: boolean }>(`/api/v1/admin/warehouses/${warehouseId}/holidays/${holidayId}`, { method: 'DELETE' }, token);
export const fetchWarehouseCalendar = (warehouseId: string, token?: string | null) =>
  apiFetch<{ at: string; indiaDate: string; processingStartDate: string | null; dispatchReadyDate: string | null }>(
    `/api/v1/admin/warehouses/${warehouseId}/calendar`,
    {},
    token,
  );

export type StockTransferStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'IN_TRANSIT'
  | 'PARTIALLY_RECEIVED'
  | 'RECEIVED'
  | 'CLOSED';
export type TransferTaxTreatment = 'SAME_REGISTRATION' | 'DISTINCT_REGISTRATIONS' | 'NOT_DETERMINED';
export type TransferDocumentType = 'DELIVERY_CHALLAN' | 'TAX_INVOICE';

export interface StockTransferSummary {
  id: string;
  transferNumber: string;
  status: StockTransferStatus;
  reason: string | null;
  sourceWarehouse: { id: string; code: string; name: string } | null;
  destinationWarehouse: { id: string; code: string; name: string } | null;
  itemCount?: number;
  taxTreatment: TransferTaxTreatment | null;
  documentType: TransferDocumentType | null;
  documentNumber: string | null;
  ewayBillNumber: string | null;
  taxAcknowledgedBy: string | null;
  carrierName: string | null;
  carrierReference: string | null;
  declaredValueCents: number | null;
  hasDiscrepancy: boolean;
  createdAt: string;
  approvedAt: string | null;
  dispatchedAt: string | null;
  receivedAt: string | null;
  closedAt: string | null;
}

export interface StockTransferItemView {
  id: string;
  variantId: string;
  sku: string;
  title: string;
  attributes: Record<string, string>;
  requestedQty: number;
  dispatchedQty: number;
  receivedQty: number;
  damagedQty: number;
  shortQty: number;
  outstandingQty: number;
  unitValueCents: number | null;
  sourceAvailableQty: number;
}

export interface StockTransferDetail extends StockTransferSummary {
  sourceGstin: string | null;
  destinationGstin: string | null;
  currentTaxTreatment: TransferTaxTreatment;
  items: StockTransferItemView[];
  events: Array<{ id: string; event: string; actorName: string | null; note: string | null; details: Record<string, unknown> | null; createdAt: string }>;
}

export interface DispatchTransferInput {
  items?: Array<{ variantId: string; quantity: number }>;
  documentType: TransferDocumentType;
  documentNumber: string;
  ewayBillNumber?: string;
  carrierName?: string;
  carrierReference?: string;
  acknowledgeTaxNotDetermined?: boolean;
}

/** A fresh key per user action; resending the same action (e.g. after a network error) reuses it. */
export const newIdempotencyKey = () =>
  `adm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const keyed = (method: string, body: unknown, key?: string) => ({
  method,
  body: JSON.stringify(body),
  headers: key ? { 'Idempotency-Key': key } : undefined,
});
const tPath = (id = '') => `/api/v1/admin/stock-transfers${id ? `/${id}` : ''}`;

export const fetchStockTransfers = (q: { status?: string; warehouseId?: string; limit?: number; offset?: number }, token?: string | null) => {
  const p = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => v !== undefined && v !== '' && p.set(k, String(v)));
  return apiFetch<{ total: number; items: StockTransferSummary[] }>(`${tPath()}?${p}`, {}, token);
};
export const fetchStockTransfer = (id: string, token?: string | null) => apiFetch<StockTransferDetail>(tPath(id), {}, token);
export const createStockTransfer = (
  body: { sourceWarehouseId: string; destinationWarehouseId: string; reason?: string; items: Array<{ variantId: string; quantity: number; unitValueCents?: number }> },
  key: string,
  token?: string | null,
) => apiFetch<StockTransferDetail>(tPath(), keyed('POST', body, key), token);
export const stockTransferAction = (
  id: string,
  action: 'approve' | 'reject' | 'cancel' | 'close',
  body: { note?: string },
  key: string,
  token?: string | null,
) => apiFetch<StockTransferDetail>(`${tPath(id)}/${action}`, keyed('POST', body, key), token);
export const dispatchStockTransfer = (id: string, body: DispatchTransferInput, key: string, token?: string | null) =>
  apiFetch<StockTransferDetail>(`${tPath(id)}/dispatch`, keyed('POST', body, key), token);
export const receiveStockTransfer = (
  id: string,
  body: { items: Array<{ variantId: string; receivedQty: number; damagedQty: number }>; note?: string },
  key: string,
  token?: string | null,
) => apiFetch<StockTransferDetail>(`${tPath(id)}/receive`, keyed('POST', body, key), token);

export interface ReconciliationReport {
  checkedAt: string;
  rowsChecked: number;
  balanced: boolean;
  mismatchCount: number;
  mismatches: Array<{ warehouseCode: string; sku: string; diffs: Record<string, { held: number; ledger: number }> }>;
  variantMismatches: Array<{ sku: string; variantStock: number; variantReserved: number; warehouseStock: number; warehouseReserved: number }>;
  legacyMovementsWithoutWarehouse: number;
}
export const fetchReconciliation = (token?: string | null) =>
  apiFetch<ReconciliationReport>('/api/v1/admin/inventory/reconciliation', {}, token);

// ---------------------------------------------------------------- bulk product import (FR-CAT-IMPORT)

/** One row to import. Every cell is text, as read from the file or typed in the review table. */
export interface ImportRow {
  rowNumber: number;
  title?: string;
  category?: string;
  brand?: string;
  sku?: string;
  sellingPrice?: string;
  mrp?: string;
  stockQty?: string;
  hsnCode?: string;
  gstSlab?: string;
  description?: string;
  attributes?: string;
}

export interface ImportRowResult {
  rowNumber: number;
  sku: string | null;
  title: string | null;
  status: 'OK' | 'ERROR';
  errors: string[];
  warnings: string[];
  productKey: string | null;
}

export interface ImportPlanView {
  rows: ImportRowResult[];
  products: Array<{
    key: string;
    title: string;
    brand: string;
    categoryName: string;
    status: 'ACTIVE' | 'DRAFT';
    draftReasons: string[];
    gstRateBps: number | null;
    hsnCode: string | null;
    basePriceCents: number;
    rows: Array<{ rowNumber: number; sku: string; stockQty: number }>;
  }>;
  summary: { rows: number; validRows: number; errorRows: number; products: number; active: number; drafts: number; units: number; skus?: number };
  warehouse: { id: string; code: string; name: string } | null;
  created?: Array<{ productId: string; title: string; status: 'ACTIVE' | 'DRAFT'; skus: string[]; units: number }>;
}

export interface ImportRequest {
  rows: ImportRow[];
  warehouseId?: string;
  publishComplete?: boolean;
}

export const validateProductImport = (body: ImportRequest, token?: string | null) =>
  apiFetch<ImportPlanView>('/api/v1/admin/products/import/validate', { method: 'POST', body: JSON.stringify(body) }, token);
export const commitProductImport = (body: ImportRequest, token?: string | null) =>
  apiFetch<ImportPlanView>('/api/v1/admin/products/import/commit', { method: 'POST', body: JSON.stringify(body) }, token);

// ---------------------------------------------------------------- logistics (FR-LOG-001, FR-DEL-001)

export type ShippingZoneKey = 'LOCAL' | 'REGIONAL' | 'ZONAL' | 'NATIONAL' | 'SPECIAL';
export interface ZoneRateRule {
  serviceable: boolean;
  transitDaysMin: number;
  transitDaysMax: number;
  firstSlabCents: number;
  additionalSlabCents: number;
  codAvailable: boolean;
}
export interface LogisticsSettingsView {
  defaultProvider: string;
  fallbackProvider: string | null;
  allowFallback: boolean;
  deliveryBufferDays: number;
  pickupDays: number[];
  courierDeliveryDays: number[];
  rateCard: Record<ShippingZoneKey, ZoneRateRule>;
  unserviceablePincodes: string[];
  manualCouriers: string[];
  version: number;
  updatedAt: string;
}
export interface LogisticsProviderView {
  code: string;
  displayName: string;
  mode: 'MANUAL' | 'API';
  capabilities: string[];
  credentialFields: Array<{ key: string; label: string; secret: boolean; required: boolean }>;
  isEnabled: boolean;
  credentialsSaved: boolean;
  credentialsMasked: Record<string, string>;
  pickupLocations: Record<string, string>;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
}
export interface LogisticsView {
  settings: LogisticsSettingsView;
  credentialsKeyConfigured: boolean;
  providers: LogisticsProviderView[];
}

export const fetchLogistics = (token?: string | null) => apiFetch<LogisticsView>('/api/v1/admin/logistics', {}, token);
export const updateLogisticsSettings = (body: Partial<Omit<LogisticsSettingsView, 'version' | 'updatedAt'>>, token?: string | null) =>
  apiFetch<LogisticsView>('/api/v1/admin/logistics/settings', { method: 'PUT', body: JSON.stringify(body) }, token);
export const testLogisticsProvider = (code: string, token?: string | null) =>
  apiFetch<{ ok: boolean; message: string }>(`/api/v1/admin/logistics/providers/${code}/test`, { method: 'POST' }, token);

/** Manual mode: the courier and AWB from the courier's receipt. */
export const setShipmentCourier = (shipmentId: string, body: { courierName: string; awbNumber: string; trackingUrl?: string }, token?: string | null) =>
  apiFetch<unknown>(`/api/v1/admin/shipments/${shipmentId}/courier`, { method: 'PUT', body: JSON.stringify(body) }, token);
export const setShipmentStatus = (
  shipmentId: string,
  body: { status: 'PICKED_UP' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'RTO'; note?: string; location?: string },
  token?: string | null,
) => apiFetch<{ shipmentStatus: string; orderStatus: string }>(`/api/v1/admin/shipments/${shipmentId}/status`, { method: 'POST', body: JSON.stringify(body) }, token);

/* ---------------------------------------------------------------- payments (Phase 6, FR-PAY-007) */

export interface ReconciliationIssue {
  kind: string;
  severity: 'action' | 'check';
  orderNumber: string | null;
  orderId: string | null;
  message: string;
}
export interface ReconciliationReport {
  generatedAt: string;
  window: { from: string; to: string; days: number };
  gateway: { mode: string; checked: boolean; ordersLookedUp: number; note: string };
  ordersInWindow: number;
  paidOrders: number;
  webhookEvents: Record<string, number>;
  issues: ReconciliationIssue[];
}
export interface PaymentEventView {
  id: string;
  source: 'WEBHOOK' | 'CLIENT_CALLBACK';
  gatewayEventId: string;
  eventType: string;
  orderId: string | null;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  amountCents: number | null;
  currency: string | null;
  outcome: string;
  message: string | null;
  receivedAt: string;
}
export const fetchPaymentReconciliation = (days: number, token?: string | null) =>
  apiFetch<ReconciliationReport>(`/api/v1/admin/payments/reconciliation?days=${days}`, {}, token);
export const fetchPaymentEvents = (limit: number, token?: string | null) =>
  apiFetch<PaymentEventView[]>(`/api/v1/admin/payments/events?limit=${limit}`, {}, token);

// ---- Business registration (first run only) and account recovery ----

export interface SetupStatus {
  registered: boolean;
  businessName: string | null;
  setupTokenRequired: boolean;
  /** 'log' means codes are printed in the API log (development without RESEND_API_KEY). */
  emailDelivery: 'resend' | 'log' | 'unavailable';
  verticals: { key: string; name: string }[];
  constitutions: string[];
}

export interface OtpSent {
  sent: boolean;
  via?: 'resend' | 'log';
  message?: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export interface BusinessAddressInput {
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
}

export interface BusinessDetailsInput {
  businessName: string;
  legalName?: string;
  username: string;
  constitution?: string;
  contactEmail?: string;
  contactPhone?: string;
  address: BusinessAddressInput;
  gstin?: string;
  website?: string;
}

export interface OnboardingInput {
  admin: { name: string; email: string; phone: string; password: string };
  emailVerificationToken: string;
  business: BusinessDetailsInput;
  enabledVerticals: string[];
}

const setupHeaders = (setupToken?: string) => (setupToken ? { 'x-setup-token': setupToken } : undefined);

export const fetchSetupStatus = () => apiFetch<SetupStatus>('/api/v1/setup/status');

export const sendSetupEmailOtp = (email: string, setupToken?: string) =>
  apiFetch<OtpSent>('/api/v1/setup/email-otp', { ...json('POST', { email }), headers: setupHeaders(setupToken) });

export const verifySetupEmailOtp = (email: string, code: string, setupToken?: string) =>
  apiFetch<{ verified: true; verificationToken: string; expiresInSeconds: number }>('/api/v1/setup/email-otp/verify', {
    ...json('POST', { email, code }),
    headers: setupHeaders(setupToken),
  });

export const fetchUsernameSuggestion = (name: string) =>
  apiFetch<{ username: string }>(`/api/v1/setup/username-suggestion?name=${encodeURIComponent(name)}`);

export const checkUsername = (username: string) =>
  apiFetch<{ username: string; available: boolean; problem: string | null }>(
    `/api/v1/setup/username-check?username=${encodeURIComponent(username)}`,
  );

export const completeOnboarding = (body: OnboardingInput, setupToken?: string) =>
  apiFetch<{ registered: true; email: string; username: string; businessName: string }>('/api/v1/setup/complete', {
    ...json('POST', body),
    headers: setupHeaders(setupToken),
  });

export const requestPasswordReset = (email: string) =>
  apiFetch<OtpSent>('/api/v1/admin/auth/forgot-password', json('POST', { email }));

export const verifyPasswordResetCode = (email: string, code: string) =>
  apiFetch<{ verified: true; resetToken: string; expiresInSeconds: number }>('/api/v1/admin/auth/verify-reset-otp', json('POST', { email, code }));

export const resetPasswordWithToken = (resetToken: string, newPassword: string) =>
  apiFetch<{ reset: true; email: string }>('/api/v1/admin/auth/reset-password', json('POST', { resetToken, newPassword }));

export const requestEmailChange = (newEmail: string, token?: string | null) =>
  apiFetch<OtpSent>('/api/v1/admin/auth/me/email-otp', json('POST', { newEmail }), token);

export const confirmEmailChange = (newEmail: string, code: string, token?: string | null) =>
  apiFetch<AdminProfile>('/api/v1/admin/auth/me/email', json('POST', { newEmail, code }), token);

export interface BusinessProfileView {
  registered: boolean;
  registeredAt: string | null;
  businessName: string | null;
  legalName: string | null;
  username: string | null;
  constitution: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  address: (BusinessAddressInput & { stateCode: string; country: 'IN' }) | null;
  gstin: string | null;
  pan: string | null;
  website: string | null;
  constitutions: string[];
}

export const fetchBusinessProfile = (token?: string | null) =>
  apiFetch<BusinessProfileView>('/api/v1/admin/business-profile', {}, token);

export const updateBusinessProfile = (body: BusinessDetailsInput, token?: string | null) =>
  apiFetch<BusinessProfileView>('/api/v1/admin/business-profile', json('PUT', body), token);

// ---- Invoices (FR-INVC-001) ----

export type IrnStatus = 'NOT_APPLICABLE' | 'PENDING' | 'REGISTERED' | 'CANCELLED';

export interface InvoiceParty {
  name: string;
  gstin: string | null;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  stateCode: string | null;
  pincode: string;
  phone: string | null;
}

export interface InvoiceSummary {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  status: 'ISSUED' | 'CANCELLED';
  orderId: string;
  orderNumber: string;
  shipmentId: string;
  isB2b: boolean;
  billTo: InvoiceParty;
  placeOfSupplyCode: string;
  intraState: boolean;
  taxableCents: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  totalCents: number;
  warnings: string[];
  irnStatus: IrnStatus;
  irn: string | null;
  irnAckNo: string | null;
  awbNumber: string | null;
  courierName: string | null;
}

export interface InvoiceListResult {
  items: InvoiceSummary[];
  total: number;
  page: number;
  limit: number;
  totals: { taxableCents: number; cgstCents: number; sgstCents: number; igstCents: number; totalCents: number };
}

export interface InvoiceListQuery {
  from?: string;
  to?: string;
  q?: string;
  b2b?: 'true' | 'false';
  irnStatus?: IrnStatus;
  warnings?: 'true';
  page?: number;
}

const qs = (q: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') p.set(k, String(v));
  const str = p.toString();
  return str ? `?${str}` : '';
};

export const fetchInvoices = (query: InvoiceListQuery, token?: string | null) =>
  apiFetch<InvoiceListResult>(`/api/v1/admin/invoices${qs({ ...query })}`, {}, token);

export const fetchOrderInvoices = (orderId: string, token?: string | null) =>
  apiFetch<Pick<InvoiceSummary, 'id' | 'invoiceNumber' | 'invoiceDate' | 'shipmentId' | 'totalCents' | 'status' | 'irnStatus' | 'isB2b'>[]>(
    `/api/v1/admin/orders/${orderId}/invoices`,
    {},
    token,
  );

export const fetchEInvoiceJson = (id: string, token?: string | null) =>
  apiFetch<{ invoiceNumber: string; json: Record<string, unknown>; problems: string[] }>(`/api/v1/admin/invoices/${id}/e-invoice`, {}, token);

export const recordInvoiceIrn = (
  id: string,
  body: { response?: string; irn?: string; ackNo?: string; ackDate?: string; signedQrCode?: string },
  token?: string | null,
) => apiFetch<InvoiceSummary>(`/api/v1/admin/invoices/${id}/irn`, json('PUT', body), token);

/** Fetches a PDF with the admin token and opens it in a new tab (or downloads it). */
export async function openAdminPdf(path: string, token: string | null | undefined, download?: string) {
  const res = await fetch(`${API_BASE_URL}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    throw new Error(Array.isArray(j.message) ? j.message.join(', ') : j.message || `Could not load the PDF (${res.status})`);
  }
  const url = URL.createObjectURL(await res.blob());
  if (download) {
    const a = document.createElement('a');
    a.href = url;
    a.download = download;
    a.click();
  } else {
    window.open(url, '_blank', 'noopener');
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export interface InvoiceSettingsView {
  invoicePrefix: string;
  prefixLocked: boolean;
  nextInvoiceNumber: string;
  invoiceJurisdiction: string | null;
  invoiceFooter: string | null;
  eInvoicingEnabled: boolean;
  signature: { mime: string; updatedAt: string | null } | null;
  seller: { name: string | null; contactEmail: string | null; contactPhone: string | null; website: string | null };
}

export const fetchInvoiceSettings = (token?: string | null) => apiFetch<InvoiceSettingsView>('/api/v1/admin/invoice-settings', {}, token);

export const updateInvoiceSettings = (
  body: { invoicePrefix?: string; invoiceJurisdiction?: string | null; invoiceFooter?: string | null; eInvoicingEnabled?: boolean },
  token?: string | null,
) => apiFetch<InvoiceSettingsView>('/api/v1/admin/invoice-settings', json('PUT', body), token);

export async function uploadInvoiceSignature(file: File, token?: string | null): Promise<InvoiceSettingsView> {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch(`${API_BASE_URL}/api/v1/admin/invoice-settings/signature`, {
    method: 'PUT',
    body: form,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const j = (await res.json().catch(() => ({}))) as { data?: InvoiceSettingsView; message?: string | string[] };
  if (!res.ok) throw new Error(Array.isArray(j.message) ? j.message.join(', ') : j.message || 'Upload failed');
  return j.data as InvoiceSettingsView;
}

export const removeInvoiceSignature = (token?: string | null) =>
  apiFetch<InvoiceSettingsView>('/api/v1/admin/invoice-settings/signature', { method: 'DELETE' }, token);

/** The stored signature as an object URL for a preview (admins only). */
export async function fetchInvoiceSignatureUrl(token?: string | null): Promise<string | null> {
  const res = await fetch(`${API_BASE_URL}/api/v1/admin/invoice-settings/signature`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: 'no-store' });
  if (!res.ok) return null;
  return URL.createObjectURL(await res.blob());
}

// ---- Returns, refunds, credit notes, COD (FR-RET-001, FR-PAY-008) ----

export type ReturnStatus =
  | 'REQUESTED'
  | 'APPROVED'
  | 'REJECTED'
  | 'PICKUP_SCHEDULED'
  | 'INSPECTED'
  | 'REPLACEMENT_UNAVAILABLE'
  | 'COMPLETED'
  | 'CANCELLED';
export type ReturnResolution = 'REFUND' | 'REPLACE';
export type ReturnReason = 'DAMAGED' | 'DEFECTIVE' | 'WRONG_ITEM' | 'NOT_AS_DESCRIBED' | 'SIZE_FIT' | 'CHANGED_MIND' | 'OTHER';

export interface ReturnItemView {
  id: string;
  orderItemId: string;
  quantity: number;
  restockedQty: number;
  damagedQty: number;
  rejectedQty: number;
  refundCents: number;
  productTitle: string;
  sku: string;
  variantAttributes: Record<string, string>;
}

export interface ReturnView {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string | null;
  customerName: string | null;
  paymentProvider: string | null;
  shipmentId: string;
  shipmentNumber: string | null;
  warehouseId: string;
  status: ReturnStatus;
  resolution: ReturnResolution;
  reason: ReturnReason;
  reasonLabel: string;
  customerNote: string | null;
  requestedBy: 'CUSTOMER' | 'ADMIN';
  policyOverrideNote: string | null;
  rejectionReason: string | null;
  pickupCourierName: string | null;
  pickupAwbNumber: string | null;
  pickupTrackingUrl: string | null;
  pickupAddress: Record<string, string> | null;
  inspectedAt: string | null;
  inspectionNote: string | null;
  refundId: string | null;
  replacement: { id: string; shipmentNumber: string; shipmentStatus: string; awbNumber: string | null; courierName: string | null } | null;
  deliveredAt: string | null;
  createdAt: string;
  items: ReturnItemView[];
}

export type RefundStatus = 'AWAITING_BANK_DETAILS' | 'READY' | 'SENDING' | 'PROCESSING' | 'PROCESSED' | 'FAILED' | 'CANCELLED';
export type RefundMethod = 'RAZORPAY' | 'BANK_TRANSFER' | 'SANDBOX';

export interface RefundView {
  id: string;
  refundNumber: string;
  orderId: string;
  orderNumber?: string | null;
  customerName?: string | null;
  returnRequestId: string | null;
  reason: 'RETURN' | 'ORDER_CANCELLED' | 'PAID_AFTER_CANCELLATION';
  method: RefundMethod;
  status: RefundStatus;
  amountCents: number;
  gatewayPaymentId: string | null;
  gatewayRefundId: string | null;
  bankReference: string | null;
  creditNoteId: string | null;
  failureReason: string | null;
  note: string | null;
  sentAt: string | null;
  processedAt: string | null;
  createdAt: string;
  accountName?: string | null;
  bank?: { holderName: string; accountNumber: string; ifsc: string } | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export const fetchReturns = (query: { status?: string; q?: string; page?: number }, token?: string | null) =>
  apiFetch<Paged<ReturnView>>(`/api/v1/admin/returns${qs({ ...query })}`, {}, token);
export const fetchOrderReturns = (orderId: string, token?: string | null) => apiFetch<ReturnView[]>(`/api/v1/admin/orders/${orderId}/returns`, {}, token);
export const createAdminReturn = (
  orderId: string,
  body: { shipmentId: string; resolution: ReturnResolution; reason: ReturnReason; note?: string; overrideNote?: string; items: Array<{ orderItemId: string; quantity: number }> },
  token?: string | null,
) => apiFetch<ReturnView>(`/api/v1/admin/orders/${orderId}/returns`, json('POST', body), token);
export const approveReturn = (id: string, note: string | undefined, token?: string | null) =>
  apiFetch<ReturnView>(`/api/v1/admin/returns/${id}/approve`, json('POST', { note }), token);
export const rejectReturn = (id: string, reason: string, token?: string | null) =>
  apiFetch<ReturnView>(`/api/v1/admin/returns/${id}/reject`, json('POST', { reason }), token);
export const scheduleReturnPickup = (id: string, body: { courierName: string; awbNumber: string; trackingUrl?: string }, token?: string | null) =>
  apiFetch<ReturnView>(`/api/v1/admin/returns/${id}/pickup`, json('POST', body), token);
export const inspectReturn = (
  id: string,
  body: { items: Array<{ returnItemId: string; restocked: number; damaged: number; rejected: number }>; note?: string },
  token?: string | null,
) => apiFetch<ReturnView>(`/api/v1/admin/returns/${id}/inspect`, json('POST', body), token);
export const retryReplacement = (id: string, token?: string | null) => apiFetch<ReturnView>(`/api/v1/admin/returns/${id}/retry-replacement`, json('POST', {}), token);
export const refundInstead = (id: string, token?: string | null) => apiFetch<ReturnView>(`/api/v1/admin/returns/${id}/refund-instead`, json('POST', {}), token);

export const fetchRefunds = (query: { status?: string; method?: string; q?: string; page?: number }, token?: string | null) =>
  apiFetch<Paged<RefundView>>(`/api/v1/admin/refunds${qs({ ...query })}`, {}, token);
export const fetchRefund = (id: string, token?: string | null) => apiFetch<RefundView>(`/api/v1/admin/refunds/${id}`, {}, token);
export const fetchOrderRefunds = (orderId: string, token?: string | null) => apiFetch<RefundView[]>(`/api/v1/admin/orders/${orderId}/refunds`, {}, token);
export const refundCancelledOrder = (orderId: string, token?: string | null) => apiFetch<RefundView>(`/api/v1/admin/orders/${orderId}/refunds`, json('POST', {}), token);
export const sendRefund = (id: string, token?: string | null) => apiFetch<RefundView>(`/api/v1/admin/refunds/${id}/send`, json('POST', {}), token);
export const recordRefundBankTransfer = (id: string, reference: string, token?: string | null) =>
  apiFetch<RefundView>(`/api/v1/admin/refunds/${id}/bank-transfer`, json('POST', { reference }), token);
export const confirmRazorpayRefund = (id: string, gatewayRefundId: string, token?: string | null) =>
  apiFetch<RefundView>(`/api/v1/admin/refunds/${id}/confirm-razorpay`, json('POST', { gatewayRefundId }), token);
export const markRefundFailed = (id: string, note: string, token?: string | null) =>
  apiFetch<RefundView>(`/api/v1/admin/refunds/${id}/mark-failed`, json('POST', { note }), token);
export const cancelRefund = (id: string, note: string, token?: string | null) => apiFetch<RefundView>(`/api/v1/admin/refunds/${id}/cancel`, json('POST', { note }), token);

export const recordCodRemittance = (orderId: string, body: { amountCents: number; reference: string }, token?: string | null) =>
  apiFetch<Order>(`/api/v1/admin/orders/${orderId}/cod-remittance`, json('POST', body), token);

export interface CreditNoteSummary {
  id: string;
  creditNoteNumber: string;
  noteDate: string;
  status: 'ISSUED' | 'CANCELLED';
  reason: 'SALES_RETURN' | 'POST_SALE_ADJUSTMENT';
  invoiceId: string;
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  isB2b: boolean;
  billTo: InvoiceParty;
  placeOfSupplyCode: string;
  intraState: boolean;
  taxableCents: number;
  cgstCents: number;
  sgstCents: number;
  utgstCents: number;
  igstCents: number;
  totalCents: number;
  warnings: string[];
  irnStatus: IrnStatus;
  irn: string | null;
  irnAckNo: string | null;
}

export const fetchCreditNotes = (query: { from?: string; to?: string; q?: string; page?: number }, token?: string | null) =>
  apiFetch<Paged<CreditNoteSummary> & { totals: InvoiceListResult['totals'] }>(`/api/v1/admin/credit-notes${qs({ ...query })}`, {}, token);
export const fetchOrderCreditNotes = (orderId: string, token?: string | null) => apiFetch<CreditNoteSummary[]>(`/api/v1/admin/orders/${orderId}/credit-notes`, {}, token);
export const fetchCreditNoteEInvoiceJson = (id: string, token?: string | null) =>
  apiFetch<{ creditNoteNumber: string; json: Record<string, unknown>; problems: string[] }>(`/api/v1/admin/credit-notes/${id}/e-invoice`, {}, token);
export const recordCreditNoteIrn = (
  id: string,
  body: { response?: string; irn?: string; ackNo?: string; ackDate?: string; signedQrCode?: string },
  token?: string | null,
) => apiFetch<CreditNoteSummary>(`/api/v1/admin/credit-notes/${id}/irn`, json('PUT', body), token);
