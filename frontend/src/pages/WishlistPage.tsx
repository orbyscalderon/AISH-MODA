import { Link } from 'react-router-dom'
import { useWishlist } from '../context/WishlistContext'
import { ProductGrid } from '../components/product/ProductGrid'
import { FullPageSpinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'

export function WishlistPage() {
  const { items, isLoading } = useWishlist()

  if (isLoading && items.length === 0) return <FullPageSpinner />

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl text-ink-900">Tu lista de deseos</h1>

      {items.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Tu lista de deseos está vacía"
            description="Toca el corazón en cualquier producto para guardarlo aquí."
            action={
              <Link to="/" className="btn-primary">
                Ir de compras
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-8">
          <ProductGrid products={items} />
        </div>
      )}
    </div>
  )
}
