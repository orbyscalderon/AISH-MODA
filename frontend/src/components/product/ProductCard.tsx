import { Link } from 'react-router-dom'
import type { Product } from '../../types'
import { formatPrice, SOURCE_LABELS } from '../../lib/format'
import { getPriceRange, getPrimaryImage, getTotalStock } from '../../lib/productHelpers'
import { WishlistButton } from '../ui/WishlistButton'

export function ProductCard({ product }: { product: Product }) {
  const { min, max } = getPriceRange(product)
  const image = getPrimaryImage(product)
  const totalStock = getTotalStock(product)
  const outOfStock = product.status === 'out_of_stock' || totalStock <= 0

  return (
    <Link
      to={`/product/${product.id}`}
      className="group flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white transition-shadow duration-200 hover:shadow-soft"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden bg-ink-100">
        {image ? (
          <img
            src={image}
            alt={product.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-ink-300">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path d="M3 16l5-5 4 4 3-3 6 6" />
            </svg>
          </div>
        )}
        <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-ink-600 shadow-sm">
          {SOURCE_LABELS[product.source] ?? product.source}
        </span>
        <WishlistButton product={product} className="absolute right-3 top-3" />
        {outOfStock && (
          <span className="absolute inset-x-0 bottom-0 bg-ink-900/85 py-1.5 text-center text-[11px] font-medium uppercase tracking-wide text-white">
            Agotado
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        {product.brand && (
          <span className="text-[11px] font-semibold uppercase tracking-wide text-blush-500">{product.brand}</span>
        )}
        <h3 className="line-clamp-2 text-sm font-medium text-ink-900">{product.title}</h3>
        <div className="mt-auto pt-2 text-sm font-semibold text-ink-900">
          {min === max ? formatPrice(min) : `${formatPrice(min)} – ${formatPrice(max)}`}
        </div>
      </div>
    </Link>
  )
}
