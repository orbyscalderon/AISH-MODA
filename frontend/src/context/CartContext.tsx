import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { CartItem, Product, Variant } from '../types'

const STORAGE_KEY = 'abelina_cart'

interface CartContextValue {
  items: CartItem[]
  itemCount: number
  subtotal: number
  isOpen: boolean
  openCart: () => void
  closeCart: () => void
  addItem: (product: Product, variant: Variant, quantity?: number) => void
  removeItem: (variantId: number) => void
  updateQuantity: (variantId: number, quantity: number) => void
  clearCart: () => void
  replaceItems: (items: CartItem[]) => void
}

const CartContext = createContext<CartContextValue | undefined>(undefined)

function loadCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed as CartItem[]
    return []
  } catch {
    return []
  }
}

function saveCart(items: CartItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    // ignore
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>(() => loadCart())
  const [isOpen, setIsOpen] = useState(false)

  useEffect(() => {
    saveCart(items)
  }, [items])

  const addItem = useCallback((product: Product, variant: Variant, quantity = 1) => {
    setItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.variant_id === variant.id)
      if (existingIdx >= 0) {
        const next = [...prev]
        const existing = next[existingIdx]
        const desired = existing.quantity + quantity
        next[existingIdx] = {
          ...existing,
          quantity: Math.min(desired, Math.max(variant.stock, 1)),
        }
        return next
      }
      const newItem: CartItem = {
        variant_id: variant.id,
        product_id: product.id,
        product_title: product.title,
        sku: variant.sku,
        size: variant.size,
        color: variant.color,
        shade: variant.shade,
        image_url: variant.image_url,
        unit_price: variant.sale_price,
        quantity: Math.min(quantity, Math.max(variant.stock, 1)),
        stock: variant.stock,
      }
      return [...prev, newItem]
    })
    setIsOpen(true)
  }, [])

  const removeItem = useCallback((variantId: number) => {
    setItems((prev) => prev.filter((i) => i.variant_id !== variantId))
  }, [])

  const updateQuantity = useCallback((variantId: number, quantity: number) => {
    setItems((prev) =>
      prev.map((i) =>
        i.variant_id === variantId ? { ...i, quantity: Math.max(1, quantity) } : i,
      ),
    )
  }, [])

  const clearCart = useCallback(() => setItems([]), [])
  const replaceItems = useCallback((next: CartItem[]) => setItems(next), [])

  const openCart = useCallback(() => setIsOpen(true), [])
  const closeCart = useCallback(() => setIsOpen(false), [])

  const itemCount = useMemo(() => items.reduce((sum, i) => sum + i.quantity, 0), [items])
  const subtotal = useMemo(
    () => items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0),
    [items],
  )

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      itemCount,
      subtotal,
      isOpen,
      openCart,
      closeCart,
      addItem,
      removeItem,
      updateQuantity,
      clearCart,
      replaceItems,
    }),
    [items, itemCount, subtotal, isOpen, openCart, closeCart, addItem, removeItem, updateQuantity, clearCart, replaceItems],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error('useCart must be used within a CartProvider')
  return ctx
}
