import { useAuth } from '../../context/AuthContext'
import { useWishlist } from '../../context/WishlistContext'
import type { Product } from '../../types'

interface WishlistButtonProps {
  product: Product
  className?: string
}

export function WishlistButton({ product, className = '' }: WishlistButtonProps) {
  const { isAuthenticated } = useAuth()
  const { isInWishlist, toggle } = useWishlist()

  // Wishlist is an account feature; guests never see the toggle.
  if (!isAuthenticated) return null

  const active = isInWishlist(product.id)

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        toggle(product)
      }}
      aria-label={active ? 'Quitar de tu lista de deseos' : 'Guardar en tu lista de deseos'}
      aria-pressed={active}
      className={`flex h-8 w-8 items-center justify-center rounded-full bg-white/90 shadow-sm transition-colors hover:text-blush-600 ${
        active ? 'text-blush-600' : 'text-ink-500'
      } ${className}`}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill={active ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path d="M12 21s-7.5-4.6-10-9.1C0.4 8.4 2 4.5 5.8 4c2-.3 3.9.7 5 2.3C11.9 4.7 13.8 3.7 15.8 4c3.8.5 5.4 4.4 3.8 7.9C19.5 16.4 12 21 12 21z" />
      </svg>
    </button>
  )
}
