import { apiRequest } from './client';
import type {
  ApiLog,
  ApiLogStatus,
  CredentialPayload,
  ManualProductCreatePayload,
  Order,
  OrderStatus,
  PricingRule,
  ProductOut,
  ProductUpdatePayload,
  ProviderCredential,
  SearchResult,
  Source,
  SyncTriggerResponse,
  VariantUpdatePayload,
} from '@/types';

export function searchProducts(
  source: Source,
  q: string,
  page = 1,
): Promise<SearchResult[]> {
  return apiRequest<SearchResult[]>('/admin/search', {
    query: { source, q, page },
  });
}

export function importProduct(
  source: Source,
  external_id: string,
): Promise<ProductOut> {
  return apiRequest<ProductOut>('/admin/import', {
    method: 'POST',
    body: { source, external_id },
  });
}

export function updateProduct(
  productId: string,
  patch: ProductUpdatePayload,
): Promise<ProductOut> {
  return apiRequest<ProductOut>(`/admin/products/${productId}`, {
    method: 'PATCH',
    body: patch,
  });
}

export function updateProductVariant(
  productId: string,
  variantId: string,
  patch: VariantUpdatePayload,
): Promise<ProductOut> {
  return apiRequest<ProductOut>(`/admin/products/${productId}/variants/${variantId}`, {
    method: 'PATCH',
    body: patch,
  });
}

export function fetchPricingRules(): Promise<PricingRule[]> {
  return apiRequest<PricingRule[]>('/admin/pricing-rules');
}

export function upsertPricingRule(
  category_id: string | null,
  margin_percent: number,
): Promise<PricingRule> {
  return apiRequest<PricingRule>('/admin/pricing-rules', {
    method: 'PUT',
    body: { category_id, margin_percent },
  });
}

export function deletePricingRule(ruleId: string): Promise<void> {
  return apiRequest<void>(`/admin/pricing-rules/${ruleId}`, {
    method: 'DELETE',
  });
}

export function fetchApiLogs(filters: {
  provider?: string;
  log_status?: ApiLogStatus;
  limit?: number;
}): Promise<ApiLog[]> {
  return apiRequest<ApiLog[]>('/admin/api-logs', { query: filters });
}

export function fetchOrders(): Promise<Order[]> {
  return apiRequest<Order[]>('/admin/orders');
}

export function updateOrder(
  orderId: string,
  patch: { status?: OrderStatus; tracking_number?: string },
): Promise<Order> {
  return apiRequest<Order>(`/admin/orders/${orderId}`, {
    method: 'PATCH',
    body: patch,
  });
}

/**
 * Re-attempts supplier fulfillment for whichever items still have `fulfillment_dispatched: false`.
 * Only valid while the order is `paid` or `processing`; already-dispatched items are left untouched.
 */
export function retryFulfillment(orderId: string): Promise<Order> {
  return apiRequest<Order>(`/admin/orders/${orderId}/retry-fulfillment`, {
    method: 'POST',
  });
}

export function fetchCredentials(): Promise<ProviderCredential[]> {
  return apiRequest<ProviderCredential[]>('/admin/credentials');
}

export function upsertCredential(
  provider: Source,
  payload: CredentialPayload,
): Promise<ProviderCredential> {
  return apiRequest<ProviderCredential>('/admin/credentials', {
    method: 'PUT',
    body: { provider, payload },
  });
}

export function deleteCredential(provider: Source): Promise<void> {
  return apiRequest<void>(`/admin/credentials/${provider}`, {
    method: 'DELETE',
  });
}

/** Creates a manually-sourced product (own stock, local suppliers — not imported from a provider). */
export function createManualProduct(
  payload: ManualProductCreatePayload,
): Promise<ProductOut> {
  return apiRequest<ProductOut>('/admin/products', {
    method: 'POST',
    body: payload,
  });
}

/** Queues an immediate product-discovery sync instead of waiting for the scheduled cron. */
export function triggerProductSync(): Promise<SyncTriggerResponse> {
  return apiRequest<SyncTriggerResponse>('/admin/sync/products', {
    method: 'POST',
  });
}

/** Queues an immediate stock/price refresh sync instead of waiting for the scheduled cron. */
export function triggerStockSync(): Promise<SyncTriggerResponse> {
  return apiRequest<SyncTriggerResponse>('/admin/sync/stock', {
    method: 'POST',
  });
}
