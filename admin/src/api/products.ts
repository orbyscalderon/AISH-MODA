import { apiRequest } from './client';
import type { ProductListParams, ProductOut } from '@/types';

/** Public, no-auth-required product browse/search endpoint — used as an admin picker. */
export function fetchProducts(params: ProductListParams = {}): Promise<ProductOut[]> {
  return apiRequest<ProductOut[]>('/products', {
    query: { ...params },
  });
}

export function fetchProduct(productId: string): Promise<ProductOut> {
  return apiRequest<ProductOut>(`/products/${productId}`);
}
