// Domain types mirroring the FastAPI backend schemas.

export type Source = 'aliexpress' | 'amazon' | 'shein' | 'ebay';

/** Products can also originate from manual entry, unlike search/import/credential sources. */
export type ProductSource = Source | 'manual';

export type ProductStatus = 'active' | 'inactive' | 'out_of_stock';

export type ApiAction = 'search' | 'import' | 'sync_stock' | 'fulfillment';
export type ApiLogStatus = 'success' | 'error';

export type OrderStatus =
  | 'pending'
  | 'paid'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface User {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_admin: boolean;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}

export interface SearchResult {
  external_id: string;
  source: Source;
  title: string;
  brand: string | null;
  image_url: string | null;
  price: number | null;
}

export interface ProductVariant {
  id: string;
  sku: string;
  size: string | null;
  color: string | null;
  shade: string | null;
  /** Serialized as a decimal string by the backend (e.g. "12.99"). */
  sale_price: string;
  stock: number;
  image_url: string | null;
  image_urls: string[] | null;
}

export interface ProductOut {
  id: string;
  external_id: string;
  source: ProductSource;
  title: string;
  description: string | null;
  brand: string | null;
  category_id: string | null;
  status: ProductStatus;
  variants: ProductVariant[];
}

/** PATCH /admin/products/{id} body — send only the fields that changed. */
export interface ProductUpdatePayload {
  title?: string;
  description?: string | null;
  brand?: string | null;
  category_id?: string | null;
  status?: ProductStatus;
}

/** PATCH /admin/products/{id}/variants/{variantId} body — send only the fields that changed. */
export interface VariantUpdatePayload {
  size?: string | null;
  color?: string | null;
  shade?: string | null;
  sale_price?: number;
  stock?: number;
  image_url?: string | null;
  image_urls?: string[] | null;
}

export type ProductBatchAction = 'activate' | 'deactivate' | 'delete' | 'set_category';

/** POST /admin/products/batch body — `category_id` is required (and only used) for set_category. */
export interface ProductBatchPayload {
  product_ids: string[];
  action: ProductBatchAction;
  category_id?: string | null;
}

/**
 * POST /admin/products/batch response. Per-id outcome rather than a single pass/fail:
 * `not_found` ids simply didn't match a product, `blocked` ids matched a delete request
 * but were skipped because they're referenced by order history.
 */
export interface ProductBatchResult {
  updated: string[];
  not_found: string[];
  blocked: string[];
}

export interface PricingRule {
  id: string;
  category_id: string | null;
  margin_percent: number;
}

export interface ApiLog {
  id: string;
  provider: string;
  action: ApiAction;
  status: ApiLogStatus;
  message: string | null;
  created_at: string;
}

export interface OrderItem {
  id: string;
  variant_id: string;
  quantity: number;
  /** Decimal, serialized as a string by the backend to preserve precision. */
  unit_price: string;
  /** True once this item's supplier fulfillment call has succeeded — retry only touches false items. */
  fulfillment_dispatched: boolean;
  /** api_purchase | affiliate_redirect | manual_notification */
  fulfillment_strategy?: string | null;
  /** Set once the item was really bought from the supplier (automatically or via "mark purchased"). */
  purchased_at?: string | null;
  supplier_order_id?: string | null;
}

export interface Order {
  id: string;
  user_id: string | null;
  guest_email: string | null;
  status: OrderStatus;
  payment_method: string | null;
  tracking_number: string | null;
  /** Decimal, serialized as a string by the backend to preserve precision. */
  total_amount: string;
  created_at: string;
  items: OrderItem[];
  coupon_code?: string | null;
  discount_amount?: string | null;
  /** Sales tax added by Stripe Tax on top of total_amount. */
  tax_amount?: string | null;
  refunded_amount?: string | null;
  shipping_address?: ShippingAddress | null;
  shipped_at?: string | null;
  delivered_at?: string | null;
  return_requested_at?: string | null;
  return_reason?: string | null;
}

export interface ShippingAddress {
  full_name: string;
  phone: string;
  address_line1: string;
  address_line2?: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  children: Category[];
}

export interface FlatCategory {
  id: string;
  name: string;
  depth: number;
}

/** A category row flattened for the admin tree table, keeping slug/parent for edit actions. */
export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  depth: number;
}

/** POST /admin/categories body. */
export interface CategoryCreatePayload {
  name: string;
  slug?: string;
  parent_id?: string | null;
}

/** PATCH /admin/categories/{id} body — send only the fields that changed. */
export interface CategoryUpdatePayload {
  name?: string;
  parent_id?: string | null;
}

/** Query params accepted by the public GET /products browse/search endpoint. */
export interface ProductListParams {
  q?: string;
  category_id?: string;
  brand?: string;
  source?: ProductSource;
  page?: number;
  page_size?: number;
}

/** One row of the `variants` array in POST /admin/products (manual product creation). */
export interface ManualVariantCreatePayload {
  sku: string;
  size?: string;
  color?: string;
  shade?: string;
  /** Sent as a decimal string, same as sale_price — no automatic margin calculation. */
  cost_price: string;
  sale_price: string;
  stock: number;
  image_url?: string;
  image_urls?: string[];
}

/** POST /admin/products body — creates a manually-sourced product (source becomes "manual"). */
export interface ManualProductCreatePayload {
  title: string;
  description?: string;
  brand?: string;
  category_id?: string | null;
  variants: ManualVariantCreatePayload[];
}

/** 202 response from POST /admin/sync/products and POST /admin/sync/stock. */
export interface SyncTriggerResponse {
  message: string;
}

export interface ApiError {
  status: number;
  message: string;
}

export interface ProviderCredential {
  id: string;
  provider: Source;
  is_active: boolean;
  updated_at: string;
}

export type CredentialPayload = Record<string, string>;

/** POST /auth/2fa/setup response — the secret is shown once and never exposed again. */
export interface TwoFactorSetupResponse {
  secret: string;
  provisioning_uri: string;
}

export type DiscountType = 'percent' | 'fixed';

export interface Coupon {
  id: string;
  code: string;
  discount_type: DiscountType;
  /** Serialized as a decimal string by the backend (e.g. "20.00"). */
  discount_value: string;
  min_order_amount: string | null;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  is_active: boolean;
}

/** POST /admin/coupons body — `code` is uppercased server-side regardless of casing sent. */
export interface CouponCreatePayload {
  code: string;
  discount_type: DiscountType;
  discount_value: string;
  min_order_amount?: string;
  max_uses?: number;
  expires_at?: string;
  is_active?: boolean;
}

/** PATCH /admin/coupons/{id} body — send only the fields that changed; `code` isn't editable. */
export interface CouponUpdatePayload {
  discount_type?: DiscountType;
  discount_value?: string;
  min_order_amount?: string | null;
  max_uses?: number | null;
  expires_at?: string | null;
  is_active?: boolean;
}

export interface RevenueByDay {
  date: string;
  revenue: string;
  order_count: number;
}

export interface TopProduct {
  product_id: string;
  title: string;
  units_sold: number;
  revenue: string;
}

export interface RevenueByCategory {
  category: string;
  revenue: string;
}

/** GET /admin/dashboard/summary response. */
export interface DashboardSummary {
  total_revenue: string;
  total_orders: number;
  average_order_value: string;
  revenue_by_day: RevenueByDay[];
  top_products: TopProduct[];
  revenue_by_category: RevenueByCategory[];
}

/** POST /admin/products/import-csv response — partial success is expected: valid
 * rows are created/updated even when other rows in the same file error out. */
export interface CsvImportRowError {
  row: number;
  message: string;
}

export interface CsvImportResult {
  created: number;
  updated: number;
  errors: CsvImportRowError[];
}

/** GET /admin/audit-logs row — `details` is free-form JSON that varies per action. */
export interface AuditLog {
  id: string;
  admin_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: Record<string, unknown> | null;
  created_at: string;
}

/** GET /products/{product_id}/reviews row (public endpoint, no auth required). */
export interface ReviewOut {
  id: string;
  product_id: string;
  user_id: string;
  author_name: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

/** GET /products/{product_id}/reviews response. */
export interface ReviewSummaryOut {
  average_rating: number | null;
  review_count: number;
  reviews: ReviewOut[];
}

export interface CredentialFieldSpec {
  key: string;
  label: string;
}

/** Field shape per provider, matching the backend's expected payload keys. */
export const CREDENTIAL_FIELDS: Record<Source, CredentialFieldSpec[]> = {
  aliexpress: [
    { key: 'app_key', label: 'App key' },
    { key: 'app_secret', label: 'App secret' },
  ],
  amazon: [
    { key: 'access_key', label: 'Access key' },
    { key: 'secret_key', label: 'Secret key' },
    { key: 'partner_tag', label: 'Partner tag' },
  ],
  shein: [{ key: 'rapidapi_key', label: 'RapidAPI key' }],
  ebay: [{ key: 'rapidapi_key', label: 'RapidAPI key' }],
};

export interface FulfillmentQueueItem {
  order_item_id: string;
  order_id: string;
  order_created_at: string;
  order_status: OrderStatus;
  product_id: string;
  product_title: string;
  source: Source;
  external_id: string;
  supplier_url: string | null;
  variant_label: string;
  sku: string;
  image_url: string | null;
  quantity: number;
  unit_price: string;
  cost_price: string;
  fulfillment_strategy: string | null;
  dispatch_failed: boolean;
  shipping_address: Partial<ShippingAddress>;
}

export interface Customer {
  id: string;
  email: string;
  full_name: string | null;
  is_active: boolean;
  is_admin: boolean;
  is_verified: boolean;
  created_at: string;
  order_count: number;
  total_spent: string;
}

export interface AdminReview {
  id: string;
  product_id: string;
  product_title: string;
  user_email: string;
  author_name: string;
  rating: number;
  comment: string | null;
  created_at: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  source: string | null;
  is_active: boolean;
  created_at: string;
}
