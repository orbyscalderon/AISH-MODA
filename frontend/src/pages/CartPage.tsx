import { Link, useNavigate } from 'react-router-dom'
import { useCart } from '../context/CartContext'
import { formatPrice } from '../lib/format'
import { QuantityInput } from '../components/ui/QuantityInput'
import { EmptyState } from '../components/ui/EmptyState'

export function CartPage() {
  const { items, subtotal, updateQuantity, removeItem } = useCart()
  const navigate = useNavigate()

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Tu carrito está vacío"
          description="Explora nuestro catálogo y encuentra algo especial."
          action={
            <Link to="/" className="btn-primary">
              Ir de compras
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl text-ink-900">Tu carrito</h1>

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_320px]">
        <ul className="divide-y divide-ink-100">
          {items.map((item) => (
            <li key={item.variant_id} className="flex gap-4 py-5">
              <div className="h-28 w-24 shrink-0 overflow-hidden rounded-xl bg-ink-100">
                {item.image_url ? (
                  <img src={item.image_url} alt={item.product_title} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-ink-300">
                    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                    </svg>
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col justify-between">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium text-ink-900">{item.product_title}</p>
                    <p className="mt-1 text-sm text-ink-500">
                      {[item.size, item.color, item.shade].filter(Boolean).join(' · ') || item.sku}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(item.variant_id)}
                    className="text-sm text-ink-400 hover:text-blush-600"
                  >
                    Quitar
                  </button>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <QuantityInput
                    value={item.quantity}
                    max={Math.max(item.stock, 1)}
                    onChange={(q) => updateQuantity(item.variant_id, q)}
                  />
                  <span className="font-semibold text-ink-900">{formatPrice(item.unit_price * item.quantity)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <div className="h-fit rounded-2xl border border-ink-100 bg-white p-6">
          <h2 className="font-display text-lg text-ink-900">Resumen</h2>
          <div className="mt-4 flex justify-between text-sm text-ink-500">
            <span>Subtotal</span>
            <span className="font-medium text-ink-900">{formatPrice(subtotal)}</span>
          </div>
          <p className="mt-1 text-xs text-ink-400">El envío se calcula en el siguiente paso.</p>
          <button type="button" onClick={() => navigate('/checkout')} className="btn-primary mt-6 w-full">
            Continuar a pago
          </button>
          <Link to="/" className="btn-outline mt-3 block w-full text-center">
            Seguir comprando
          </Link>
        </div>
      </div>
    </div>
  )
}
