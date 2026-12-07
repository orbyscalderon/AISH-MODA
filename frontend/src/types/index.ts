export type ProductSource = 'aliexpress' | 'amazon' | 'shein' | 'ebay' | 'manual'
export type ProductStatus = 'active' | 'inactive' | 'out_of_stock'
export type OrderStatus = 'pending' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | string

export interface Variant {
  id: number
  sku: string
  size?: string | null
  color?: string | null
  shade?: string | null
  sale_price: number
  stock: number
  image_url?: string | null
  image_urls?: string[] | null
}

export interface Product {
  id: number
  external_id: string
  source: ProductSource
  title: string
  description?: string | null
  brand?: string | null
  category_id?: string | null
  status: ProductStatus
  variants: Variant[]
}

// Category ids are UUIDs on the backend - kept as strings end to end (a
// Number() conversion turns them into NaN and silently drops the filter).
export interface Category {
  id: string
  name: string
  slug: string
  parent_id: string | null
  children: Category[]
}

export interface User {
  id: number
  email: string
  full_name?: string | null
  is_active: boolean
  is_admin: boolean
  is_verified: boolean
  default_shipping_address?: ShippingAddress | null
}

export interface AuthResponse {
  access_token: string
  token_type: string
}

export interface CartValidateLine {
  variant_id: number
  sku: string
  unit_price: number
  quantity: number
  available_stock: number
  subtotal: number
}

export interface CartValidateResponse {
  lines: CartValidateLine[]
  total: number
}

export interface ShippingAddress {
  full_name: string
  phone: string
  address_line1: string
  address_line2?: string
  city: string
  state: string
  postal_code: string
  country: string
}

export interface OrderItem {
  id: number
  variant_id: number
  quantity: number
  unit_price: number
  purchased_at?: string | null
}

export interface Order {
  id: number
  user_id: number | null
  guest_email?: string | null
  status: OrderStatus
  payment_method: string
  tracking_number?: string | null
  total_amount: number
  created_at: string
  items: OrderItem[]
  coupon_code: string | null
  discount_amount: string | null
  tax_amount?: string | null
  refunded_amount?: string | null
  shipped_at?: string | null
  delivered_at?: string | null
  return_requested_at?: string | null
  return_reason?: string | null
}

export interface CheckoutResponse {
  order: Order
  checkout_url: string
}

export interface CartItem {
  variant_id: number
  product_id: number
  product_title: string
  sku: string
  size?: string | null
  color?: string | null
  shade?: string | null
  image_url?: string | null
  unit_price: number
  quantity: number
  stock: number
}

export interface ServerCartItem {
  variant_id: number
  sku: string
  title: string
  size?: string | null
  color?: string | null
  shade?: string | null
  sale_price: number
  quantity: number
  image_url?: string | null
}

export interface ServerCart {
  items: ServerCartItem[]
  updated_at: string | null
}

export interface Review {
  id: number
  product_id: number
  user_id: number
  author_name: string
  rating: number
  comment?: string | null
  created_at: string
}

export interface ProductReviewsResponse {
  average_rating: number | null
  review_count: number
  reviews: Review[]
}

export interface WishlistResponse {
  items: Product[]
}

export interface ProductFilters {
  q?: string
  category_id?: string
  brand?: string
  size?: string
  color?: string
  source?: ProductSource
  min_price?: number
  max_price?: number
  page?: number
  page_size?: number
}
