import axios, { AxiosError } from 'axios'
import type {
  AuthResponse,
  CartValidateResponse,
  Category,
  CheckoutResponse,
  Order,
  Product,
  ProductFilters,
  ProductReviewsResponse,
  Review,
  ServerCart,
  ShippingAddress,
  User,
  WishlistResponse,
} from '../types'

export function resolveApiBaseUrl(override: string | undefined): string {
  return override || '/api/v1'
}

export const API_BASE_URL: string = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL as string | undefined)

const TOKEN_KEY = 'aish_token'

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    // ignore storage errors (private browsing, etc.)
  }
}

export const api = axios.create({
  baseURL: API_BASE_URL,
})

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) {
    config.headers = config.headers ?? {}
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export class ApiError extends Error {
  status?: number
  detail?: unknown
  constructor(message: string, status?: number, detail?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

function extractMessage(err: unknown): ApiError {
  if (axios.isAxiosError(err)) {
    const axErr = err as AxiosError<{ detail?: unknown }>
    const status = axErr.response?.status
    const data = axErr.response?.data
    let message = 'Ocurrió un error de conexión. Inténtalo de nuevo.'
    if (data && typeof data === 'object' && 'detail' in data) {
      const d = (data as { detail?: unknown }).detail
      if (typeof d === 'string') message = d
      else if (Array.isArray(d)) {
        message = d
          .map((e) => (typeof e === 'object' && e && 'msg' in e ? String((e as { msg?: unknown }).msg) : String(e)))
          .join(', ')
      } else if (d) {
        message = JSON.stringify(d)
      }
    } else if (axErr.message) {
      message = axErr.message
    }
    return new ApiError(message, status, data)
  }
  return new ApiError('Ocurrió un error inesperado.')
}

// ---------- Auth ----------

export async function registerUser(payload: {
  email: string
  password: string
  full_name?: string
}): Promise<User> {
  try {
    const { data } = await api.post<User>('/auth/register', payload)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function loginUser(email: string, password: string): Promise<AuthResponse> {
  try {
    const body = new URLSearchParams()
    body.set('username', email)
    body.set('password', password)
    const { data } = await api.post<AuthResponse>('/auth/login', body, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function fetchMe(): Promise<User> {
  try {
    const { data } = await api.get<User>('/auth/me')
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function forgotPassword(email: string): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/auth/forgot-password', { email })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function resetPassword(token: string, newPassword: string): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/auth/reset-password', {
      token,
      new_password: newPassword,
    })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function verifyEmail(token: string): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/auth/verify-email', { token })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function resendVerification(email: string): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/auth/resend-verification', { email })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function updateProfile(payload: {
  full_name?: string | null
  default_shipping_address?: ShippingAddress | null
}): Promise<User> {
  try {
    const { data } = await api.patch<User>('/auth/me', payload)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/auth/change-password', {
      current_password: currentPassword,
      new_password: newPassword,
    })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function deleteAccount(password: string): Promise<{ message: string }> {
  try {
    const { data } = await api.delete<{ message: string }>('/auth/me', { data: { password } })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// ---------- Catalog ----------

export async function fetchProducts(filters: ProductFilters): Promise<Product[]> {
  try {
    const params: Record<string, string | number> = {}
    if (filters.q) params.q = filters.q
    if (filters.category_id) params.category_id = filters.category_id
    if (filters.brand) params.brand = filters.brand
    if (filters.size) params.size = filters.size
    if (filters.color) params.color = filters.color
    if (filters.source) params.source = filters.source
    if (filters.min_price !== undefined) params.min_price = filters.min_price
    if (filters.max_price !== undefined) params.max_price = filters.max_price
    params.page = filters.page ?? 1
    params.page_size = filters.page_size ?? 24
    const { data } = await api.get<Product[]>('/products', { params })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function fetchProduct(id: number | string): Promise<Product> {
  try {
    const { data } = await api.get<Product>(`/products/${id}`)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function fetchCategories(): Promise<Category[]> {
  try {
    const { data } = await api.get<Category[]>('/categories')
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// ---------- Cart ----------

export async function validateCart(
  items: { variant_id: number; quantity: number }[],
): Promise<CartValidateResponse> {
  try {
    const { data } = await api.post<CartValidateResponse>('/cart/validate', items)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// Server-persisted cart (cross-device sync + abandoned-cart reminders). The
// client's source of truth stays CartContext's localStorage-backed state;
// these just mirror it to the server in the background for signed-in users.
export async function fetchServerCart(): Promise<ServerCart> {
  try {
    const { data } = await api.get<ServerCart>('/cart')
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function syncServerCart(
  items: { variant_id: number; quantity: number }[],
): Promise<ServerCart> {
  try {
    const { data } = await api.put<ServerCart>('/cart', items)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// ---------- Orders ----------

export async function checkout(payload: {
  items: { variant_id: number; quantity: number }[]
  shipping_address: ShippingAddress
  coupon_code?: string
  guest_email?: string
}): Promise<CheckoutResponse> {
  try {
    const { data } = await api.post<CheckoutResponse>('/orders/checkout', payload)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function fetchOrders(): Promise<Order[]> {
  try {
    const { data } = await api.get<Order[]>('/orders')
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function fetchOrder(id: number | string): Promise<Order> {
  try {
    const { data } = await api.get<Order>(`/orders/${id}`)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// Guest order lookup: no auth, identified by the email supplied at checkout.
export async function fetchOrderGuest(id: number | string, email: string): Promise<Order> {
  try {
    const { data } = await api.get<Order>(`/orders/guest/${id}`, { params: { email } })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function cancelOrder(id: number | string): Promise<Order> {
  try {
    const { data } = await api.post<Order>(`/orders/${id}/cancel`)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function cancelOrderGuest(id: number | string, email: string): Promise<Order> {
  try {
    const { data } = await api.post<Order>(`/orders/guest/${id}/cancel`, null, { params: { email } })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function requestReturn(id: number | string, reason: string): Promise<Order> {
  try {
    const { data } = await api.post<Order>(`/orders/${id}/return-request`, { reason })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function requestReturnGuest(id: number | string, email: string, reason: string): Promise<Order> {
  try {
    const { data } = await api.post<Order>(`/orders/guest/${id}/return-request`, { reason }, { params: { email } })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// ---------- Contact ----------

export async function sendContactMessage(payload: {
  name: string
  email: string
  order_ref?: string
  message: string
  website?: string
}): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/contact', payload)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function subscribeNewsletter(email: string, website?: string): Promise<{ message: string }> {
  try {
    const { data } = await api.post<{ message: string }>('/newsletter', { email, website, source: 'footer' })
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// ---------- Reviews ----------

export async function fetchProductReviews(productId: number | string): Promise<ProductReviewsResponse> {
  try {
    const { data } = await api.get<ProductReviewsResponse>(`/products/${productId}/reviews`)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function submitProductReview(
  productId: number | string,
  payload: { rating: number; comment?: string },
): Promise<Review> {
  try {
    const { data } = await api.post<Review>(`/products/${productId}/reviews`, payload)
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

// ---------- Wishlist ----------

export async function fetchWishlist(): Promise<WishlistResponse> {
  try {
    const { data } = await api.get<WishlistResponse>('/wishlist')
    return data
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function addToWishlist(productId: number | string): Promise<void> {
  try {
    await api.post(`/wishlist/${productId}`)
  } catch (err) {
    throw extractMessage(err)
  }
}

export async function removeFromWishlist(productId: number | string): Promise<void> {
  try {
    await api.delete(`/wishlist/${productId}`)
  } catch (err) {
    throw extractMessage(err)
  }
}
