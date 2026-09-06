import type { Product, Variant } from '../types'

export function getPrimaryVariant(product: Product): Variant | undefined {
  if (!product.variants || product.variants.length === 0) return undefined
  const inStock = product.variants.find((v) => v.stock > 0)
  return inStock ?? product.variants[0]
}

export function getPriceRange(product: Product): { min: number; max: number } {
  const prices = (product.variants ?? []).map((v) => v.sale_price)
  if (prices.length === 0) return { min: 0, max: 0 }
  return { min: Math.min(...prices), max: Math.max(...prices) }
}

export function getTotalStock(product: Product): number {
  return (product.variants ?? []).reduce((sum, v) => sum + Math.max(v.stock, 0), 0)
}

export function getPrimaryImage(product: Product): string | undefined {
  const withImage = product.variants?.find((v) => v.image_url)
  return withImage?.image_url ?? undefined
}

export function uniqueSorted(values: (string | null | undefined)[]): string[] {
  const set = new Set<string>()
  values.forEach((v) => {
    if (v) set.add(v)
  })
  return Array.from(set).sort((a, b) => a.localeCompare(b))
}
