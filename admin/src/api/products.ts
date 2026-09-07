import { apiRequest } from './client';
import type { ProductListParams, ProductOut, ReviewSummaryOut } from '@/types';

/** Public, no-auth-required product browse/search endpoint — used as an admin picker. */
export function fetchProducts(params: ProductListParams = {}): Promise<ProductOut[]> {
  return apiRequest<ProductOut[]>('/products', {
    query: { ...params },
  });
}

export function fetchProduct(productId: string): Promise<ProductOut> {
  return apiRequest<ProductOut>(`/products/${productId}`);
}

/**
 * Public, no-auth-required per-product reviews endpoint. There is no admin list-all-reviews
 * endpoint, so moderation is done product-by-product from this call.
 */
export function fetchProductReviews(productId: string): Promise<ReviewSummaryOut> {
  return apiRequest<ReviewSummaryOut>(`/products/${productId}/reviews`);
}
