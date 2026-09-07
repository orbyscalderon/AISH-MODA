import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useAuth } from './AuthContext'
import { addToWishlist, fetchWishlist, removeFromWishlist } from '../lib/api'
import type { Product } from '../types'

interface WishlistContextValue {
  items: Product[]
  isLoading: boolean
  isInWishlist: (productId: number) => boolean
  toggle: (product: Product) => Promise<void>
  refresh: () => Promise<void>
}

const WishlistContext = createContext<WishlistContextValue | undefined>(undefined)

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth()
  const [items, setItems] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(false)
  // Ids currently being toggled, so a double-click doesn't fire duplicate requests.
  const [pendingIds, setPendingIds] = useState<Set<number>>(new Set())

  const refresh = useCallback(async () => {
    if (!isAuthenticated) {
      setItems([])
      return
    }
    setIsLoading(true)
    try {
      const data = await fetchWishlist()
      setItems(data.items)
    } catch {
      // The wishlist badge/heart state is a nice-to-have; a failed fetch just
      // means hearts render as empty until the next refresh, never a hard error.
    } finally {
      setIsLoading(false)
    }
  }, [isAuthenticated])

  useEffect(() => {
    refresh()
  }, [refresh])

  const isInWishlist = useCallback((productId: number) => items.some((p) => p.id === productId), [items])

  const toggle = useCallback(
    async (product: Product) => {
      if (!isAuthenticated || pendingIds.has(product.id)) return
      setPendingIds((prev) => new Set(prev).add(product.id))
      const alreadyIn = items.some((p) => p.id === product.id)
      try {
        if (alreadyIn) {
          setItems((prev) => prev.filter((p) => p.id !== product.id))
          await removeFromWishlist(product.id)
        } else {
          setItems((prev) => [...prev, product])
          await addToWishlist(product.id)
        }
      } catch {
        // Roll back to the server's actual state on failure.
        await refresh()
      } finally {
        setPendingIds((prev) => {
          const next = new Set(prev)
          next.delete(product.id)
          return next
        })
      }
    },
    [isAuthenticated, items, pendingIds, refresh],
  )

  const value = useMemo<WishlistContextValue>(
    () => ({ items, isLoading, isInWishlist, toggle, refresh }),
    [items, isLoading, isInWishlist, toggle, refresh],
  )

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>
}

export function useWishlist(): WishlistContextValue {
  const ctx = useContext(WishlistContext)
  if (!ctx) throw new Error('useWishlist must be used within a WishlistProvider')
  return ctx
}
