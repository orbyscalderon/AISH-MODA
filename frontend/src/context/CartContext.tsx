import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { fetchServerCart, syncServerCart } from '../lib/api'
import type { CartItem, Product, ServerCartItem, Variant } from '../types'

const STORAGE_KEY = 'abelina_cart'
const SYNC_DEBOUNCE_MS = 800

function serverItemToCartItem(item: ServerCartItem): CartItem {
  return {
    variant_id: item.variant_id,
    // GET /cart doesn't return product_id or stock. product_id isn't read
    // anywhere else in the app after an item is added, so a placeholder is
    // harmless; stock is re-validated for real against /cart/validate at
    // checkout, so a generous placeholder here only affects the max quantity
    // shown in the cart UI until that revalidation happens.
    product_id: 0,
    product_title: item.title,
    sku: item.sku,
    size: item.size,
    color: item.color,
    shade: item.shade,
    image_url: item.image_url,
    unit_price: item.sale_price,
    quantity: item.quantity,
    stock: 99,
  }
}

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
  const { isAuthenticated } = useAuth()
  const [items, setItems] = useState<CartItem[]>(() => loadCart())
  const [isOpen, setIsOpen] = useState(false)
  // Set right after loading the server cart into local state, so the very
  // next sync effect doesn't immediately PUT that same data straight back.
  const skipNextSyncRef = useRef(false)

  useEffect(() => {
    saveCart(items)
  }, [items])

  // On login (or app load, if already authenticated), pull the server's copy
  // of the cart. Merge strategy: if the server has a saved cart and the local
  // one is empty, load the server cart in (picks up a cart from another
  // device/session). If the local cart already has items, we leave it alone
  // and let it win — the customer is actively shopping right now, and a
  // silent line-item merge risks surprising quantity changes. Simple and
  // good enough for a nice-to-have; not a full conflict-resolution system.
  useEffect(() => {
    if (!isAuthenticated) return
    let cancelled = false
    fetchServerCart()
      .then((serverCart) => {
        if (cancelled) return
        if (serverCart.items.length > 0 && items.length === 0) {
          skipNextSyncRef.current = true
          setItems(serverCart.items.map(serverItemToCartItem))
        }
      })
      .catch((err) => {
        console.error('No se pudo cargar el carrito guardado del servidor.', err)
      })
    return () => {
      cancelled = true
    }
    // Only re-run when auth state changes, not on every local cart edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated])

  // Mirror local cart changes to the server for signed-in users, debounced so
  // rapid quantity clicks don't fire a request each time. This is a
  // background convenience (cross-device cart + abandoned-cart emails), so
  // failures are logged and otherwise ignored — never surfaced to the shopper.
  useEffect(() => {
    if (!isAuthenticated) return
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false
      return
    }
    const handle = setTimeout(() => {
      syncServerCart(items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity }))).catch((err) => {
        console.error('No se pudo sincronizar el carrito con el servidor.', err)
      })
    }, SYNC_DEBOUNCE_MS)
    return () => clearTimeout(handle)
  }, [items, isAuthenticated])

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
