import { describe, expect, it } from 'vitest'
import {
  getPrimaryImage,
  getPrimaryVariant,
  getPriceRange,
  getTotalStock,
  uniqueSorted,
} from './productHelpers'
import type { Product, Variant } from '../types'

function makeVariant(overrides: Partial<Variant> = {}): Variant {
  return {
    id: 1,
    sku: 'SKU-1',
    sale_price: 10,
    stock: 5,
    ...overrides,
  }
}

function makeProduct(variants: Variant[]): Product {
  return {
    id: 1,
    external_id: 'ext-1',
    source: 'manual',
    title: 'Test product',
    status: 'active',
    variants,
  }
}

describe('getPrimaryVariant', () => {
  it('returns undefined when there are no variants', () => {
    expect(getPrimaryVariant(makeProduct([]))).toBeUndefined()
  })

  it('prefers the first in-stock variant', () => {
    const outOfStock = makeVariant({ id: 1, stock: 0 })
    const inStock = makeVariant({ id: 2, stock: 3 })
    const product = makeProduct([outOfStock, inStock])
    expect(getPrimaryVariant(product)?.id).toBe(2)
  })

  it('falls back to the first variant if none are in stock', () => {
    const a = makeVariant({ id: 1, stock: 0 })
    const b = makeVariant({ id: 2, stock: 0 })
    const product = makeProduct([a, b])
    expect(getPrimaryVariant(product)?.id).toBe(1)
  })
})

describe('getPriceRange', () => {
  it('returns {0, 0} for a product with no variants', () => {
    expect(getPriceRange(makeProduct([]))).toEqual({ min: 0, max: 0 })
  })

  it('returns the same value for min and max when there is one variant', () => {
    const product = makeProduct([makeVariant({ sale_price: 25 })])
    expect(getPriceRange(product)).toEqual({ min: 25, max: 25 })
  })

  it('returns the min and max sale price across variants', () => {
    const product = makeProduct([
      makeVariant({ id: 1, sale_price: 30 }),
      makeVariant({ id: 2, sale_price: 10 }),
      makeVariant({ id: 3, sale_price: 20 }),
    ])
    expect(getPriceRange(product)).toEqual({ min: 10, max: 30 })
  })
})

describe('getTotalStock', () => {
  it('sums stock across all variants', () => {
    const product = makeProduct([
      makeVariant({ id: 1, stock: 5 }),
      makeVariant({ id: 2, stock: 3 }),
    ])
    expect(getTotalStock(product)).toBe(8)
  })

  it('treats negative stock as zero', () => {
    const product = makeProduct([makeVariant({ id: 1, stock: -2 }), makeVariant({ id: 2, stock: 4 })])
    expect(getTotalStock(product)).toBe(4)
  })

  it('returns 0 for a product with no variants', () => {
    expect(getTotalStock(makeProduct([]))).toBe(0)
  })
})

describe('getPrimaryImage', () => {
  it('returns the first variant image url found', () => {
    const product = makeProduct([
      makeVariant({ id: 1, image_url: null }),
      makeVariant({ id: 2, image_url: 'https://example.com/img.jpg' }),
    ])
    expect(getPrimaryImage(product)).toBe('https://example.com/img.jpg')
  })

  it('returns undefined when no variant has an image', () => {
    const product = makeProduct([makeVariant({ image_url: null })])
    expect(getPrimaryImage(product)).toBeUndefined()
  })
})

describe('uniqueSorted', () => {
  it('deduplicates and sorts alphabetically', () => {
    expect(uniqueSorted(['b', 'a', 'b', 'c'])).toEqual(['a', 'b', 'c'])
  })

  it('filters out null, undefined, and empty values', () => {
    expect(uniqueSorted(['x', null, undefined, '', 'a'])).toEqual(['a', 'x'])
  })

  it('returns an empty array for no input', () => {
    expect(uniqueSorted([])).toEqual([])
  })
})
