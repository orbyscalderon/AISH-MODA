import { apiDownload, apiRequest, apiUploadFile } from './client';
import type {
  NewsletterSubscriber,
  AdminReview,
  Customer,
  FulfillmentQueueItem,
  ApiLog,
  ApiLogStatus,
  AuditLog,
  Coupon,
  CouponCreatePayload,
  CouponUpdatePayload,
  CredentialPayload,
  CsvImportResult,
  DashboardSummary,
  ManualProductCreatePayload,
  Order,
  OrderStatus,
  PricingRule,
  ProductBatchPayload,
  ProductBatchResult,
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

/** Downloads the full catalog as CSV — one row per variant, with product_id/
 * variant_id columns so the file can be edited and re-imported to bulk-update. */
export function exportProductsCsv(): Promise<{ blob: Blob; filename: string | null }> {
  return apiDownload('/admin/products/export');
}

/** Bulk create/update from a CSV using the export's column schema. Partial
 * success is normal: valid rows are applied even when other rows error out. */
export function importProductsCsv(file: File): Promise<CsvImportResult> {
  return apiUploadFile<CsvImportResult>('/admin/products/import-csv', file);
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

export function fetchCoupons(): Promise<Coupon[]> {
  return apiRequest<Coupon[]>('/admin/coupons');
}

export function createCoupon(payload: CouponCreatePayload): Promise<Coupon> {
  return apiRequest<Coupon>('/admin/coupons', {
    method: 'POST',
    body: payload,
  });
}

export function updateCoupon(couponId: string, patch: CouponUpdatePayload): Promise<Coupon> {
  return apiRequest<Coupon>(`/admin/coupons/${couponId}`, {
    method: 'PATCH',
    body: patch,
  });
}

export function deleteCoupon(couponId: string): Promise<void> {
  return apiRequest<void>(`/admin/coupons/${couponId}`, {
    method: 'DELETE',
  });
}

export function fetchDashboardSummary(days: number): Promise<DashboardSummary> {
  return apiRequest<DashboardSummary>('/admin/dashboard/summary', {
    query: { days },
  });
}

export function fetchAuditLogs(filters: {
  admin_id?: string;
  action?: string;
  limit?: number;
}): Promise<AuditLog[]> {
  return apiRequest<AuditLog[]>('/admin/audit-logs', { query: filters });
}

/** Moderation — removes a review outright (spam, abuse). No soft-delete/edit history. */
export function deleteReview(reviewId: string): Promise<void> {
  return apiRequest<void>(`/admin/reviews/${reviewId}`, {
    method: 'DELETE',
  });
}

/**
 * Applies one action to many products at once. Reports per-id outcomes instead of
 * failing the whole request — ids that don't exist, or (for delete) are blocked by
 * order history, come back in the response rather than as an error.
 */
export function batchUpdateProducts(payload: ProductBatchPayload): Promise<ProductBatchResult> {
  return apiRequest<ProductBatchResult>('/admin/products/batch', {
    method: 'POST',
    body: payload,
  });
}

export function refundOrder(
  orderId: string,
  payload: { amount?: string; reason?: string; restock?: boolean },
): Promise<Order> {
  return apiRequest<Order>(`/admin/orders/${orderId}/refund`, {
    method: 'POST',
    body: payload,
  });
}

export function fetchFulfillmentQueue(): Promise<FulfillmentQueueItem[]> {
  return apiRequest<FulfillmentQueueItem[]>('/admin/fulfillment/queue');
}

export function markItemPurchased(itemId: string, supplierOrderId?: string): Promise<Order> {
  return apiRequest<Order>(`/admin/order-items/${itemId}/mark-purchased`, {
    method: 'POST',
    body: { supplier_order_id: supplierOrderId ?? null },
  });
}

export function fetchCustomers(q?: string): Promise<Customer[]> {
  return apiRequest<Customer[]>('/admin/customers', { query: q ? { q } : {} });
}

export function fetchCustomerOrders(userId: string): Promise<Order[]> {
  return apiRequest<Order[]>(`/admin/customers/${userId}/orders`);
}

export function updateCustomer(userId: string, patch: { is_active: boolean }): Promise<Customer> {
  return apiRequest<Customer>(`/admin/customers/${userId}`, {
    method: 'PATCH',
    body: patch,
  });
}

export function fetchReviews(maxRating?: number): Promise<AdminReview[]> {
  return apiRequest<AdminReview[]>('/admin/reviews', {
    query: maxRating !== undefined ? { max_rating: maxRating } : {},
  });
}

export function fetchNewsletterSubscribers(): Promise<NewsletterSubscriber[]> {
  return apiRequest<NewsletterSubscriber[]>('/admin/newsletter');
}
