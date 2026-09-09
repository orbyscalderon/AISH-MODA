import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { AuthProvider } from './AuthContext'
import { CartProvider, useCart } from './CartContext'
import type { Product, Variant } from '../types'

const STORAGE_KEY = 'aish_cart'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <CartProvider>{children}</CartProvider>
    </AuthProvider>
  )
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 1,
    external_id: 'ext-1',
    source: 'manual',
    title: 'Vestido floral',
    status: 'active',
    variants: [],
    ...overrides,
  }
}

function makeVariant(overrides: Partial<Variant> = {}): Variant {
  return {
    id: 100,
    sku: 'SKU-100',
    sale_price: 25,
    stock: 10,
    ...overrides,
  }
}

describe('CartContext', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('starts empty when localStorage has no saved cart', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    await waitFor(() => expect(result.current.items).toEqual([]))
    expect(result.current.itemCount).toBe(0)
    expect(result.current.subtotal).toBe(0)
  })

  it('adds a new item to the cart', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const product = makeProduct()
    const variant = makeVariant()

    act(() => {
      result.current.addItem(product, variant)
    })

    await waitFor(() => expect(result.current.items).toHaveLength(1))
    expect(result.current.items[0]).toMatchObject({
      variant_id: 100,
      product_title: 'Vestido floral',
      quantity: 1,
      unit_price: 25,
    })
  })

  it('opens the cart drawer when an item is added', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    expect(result.current.isOpen).toBe(false)

    act(() => {
      result.current.addItem(makeProduct(), makeVariant())
    })

    await waitFor(() => expect(result.current.isOpen).toBe(true))
  })

  it('increments quantity when adding an already-present variant', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const product = makeProduct()
    const variant = makeVariant({ stock: 10 })

    act(() => {
      result.current.addItem(product, variant, 2)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.addItem(product, variant, 3)
    })

    await waitFor(() => expect(result.current.items[0].quantity).toBe(5))
    expect(result.current.items).toHaveLength(1)
  })

  it('caps quantity at available stock when adding', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const product = makeProduct()
    const variant = makeVariant({ stock: 3 })

    act(() => {
      result.current.addItem(product, variant, 2)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.addItem(product, variant, 5)
    })

    await waitFor(() => expect(result.current.items[0].quantity).toBe(3))
  })

  it('removes an item from the cart', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const product = makeProduct()
    const variant = makeVariant({ id: 200 })

    act(() => {
      result.current.addItem(product, variant)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.removeItem(200)
    })

    await waitFor(() => expect(result.current.items).toHaveLength(0))
  })

  it('updates the quantity of an existing item', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const product = makeProduct()
    const variant = makeVariant({ id: 300 })

    act(() => {
      result.current.addItem(product, variant)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.updateQuantity(300, 4)
    })

    await waitFor(() => expect(result.current.items[0].quantity).toBe(4))
  })

  it('never lets quantity drop below 1 via updateQuantity', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })
    const product = makeProduct()
    const variant = makeVariant({ id: 400 })

    act(() => {
      result.current.addItem(product, variant)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.updateQuantity(400, 0)
    })

    await waitFor(() => expect(result.current.items[0].quantity).toBe(1))
  })

  it('computes itemCount as the sum of quantities across items', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => {
      result.current.addItem(makeProduct(), makeVariant({ id: 1, stock: 10 }), 2)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.addItem(makeProduct(), makeVariant({ id: 2, stock: 10 }), 3)
    })

    await waitFor(() => expect(result.current.itemCount).toBe(5))
  })

  it('computes subtotal as the sum of quantity * unit_price across items', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => {
      result.current.addItem(makeProduct(), makeVariant({ id: 1, sale_price: 10, stock: 10 }), 2)
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.addItem(makeProduct(), makeVariant({ id: 2, sale_price: 5, stock: 10 }), 4)
    })

    // (2 * 10) + (4 * 5) = 40
    await waitFor(() => expect(result.current.subtotal).toBe(40))
  })

  it('clears all items', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => {
      result.current.addItem(makeProduct(), makeVariant())
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.clearCart()
    })

    await waitFor(() => expect(result.current.items).toEqual([]))
    expect(result.current.itemCount).toBe(0)
  })

  it('persists cart contents to localStorage under aish_cart', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => {
      result.current.addItem(makeProduct(), makeVariant({ id: 500 }))
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    await waitFor(() => {
      const raw = localStorage.getItem(STORAGE_KEY)
      expect(raw).toBeTruthy()
      const parsed = JSON.parse(raw as string)
      expect(parsed).toHaveLength(1)
      expect(parsed[0].variant_id).toBe(500)
    })
  })

  it('loads an existing cart from localStorage on mount', async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        {
          variant_id: 999,
          product_id: 1,
          product_title: 'Bolso',
          sku: 'SKU-999',
          unit_price: 40,
          quantity: 2,
          stock: 10,
        },
      ]),
    )

    const { result } = renderHook(() => useCart(), { wrapper })

    await waitFor(() => expect(result.current.items).toHaveLength(1))
    expect(result.current.items[0].variant_id).toBe(999)
    expect(result.current.itemCount).toBe(2)
    expect(result.current.subtotal).toBe(80)
  })

  it('replaceItems swaps the entire cart contents', async () => {
    const { result } = renderHook(() => useCart(), { wrapper })

    act(() => {
      result.current.addItem(makeProduct(), makeVariant({ id: 1 }))
    })
    await waitFor(() => expect(result.current.items).toHaveLength(1))

    act(() => {
      result.current.replaceItems([
        {
          variant_id: 700,
          product_id: 1,
          product_title: 'Replaced item',
          sku: 'SKU-700',
          unit_price: 15,
          quantity: 3,
          stock: 5,
        },
      ])
    })

    await waitFor(() => expect(result.current.items).toHaveLength(1))
    expect(result.current.items[0].variant_id).toBe(700)
  })
})
