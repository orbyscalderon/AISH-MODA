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
  unit_price: number;
  /** True once this item's supplier fulfillment call has succeeded — retry only touches false items. */
  fulfillment_dispatched: boolean;
}

export interface Order {
  id: string;
  user_id: string;
  status: OrderStatus;
  payment_method: string | null;
  tracking_number: string | null;
  total_amount: number;
  created_at: string;
  items: OrderItem[];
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
