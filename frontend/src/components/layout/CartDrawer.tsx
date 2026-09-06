import { Link } from 'react-router-dom'
import { useCart } from '../../context/CartContext'
import { formatPrice } from '../../lib/format'
import { QuantityInput } from '../ui/QuantityInput'

export function CartDrawer() {
  const { items, isOpen, closeCart, subtotal, updateQuantity, removeItem } = useCart()

  return (
    <>
      <div
        className={`fixed inset-0 z-50 bg-ink-950/40 transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={closeCart}
        aria-hidden="true"
      />
      <aside
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col bg-cream shadow-soft transition-transform duration-300 ${
          isOpen ? 'translate-x-0' : 'translate-x-full'
        }`}
        role="dialog"
        aria-label="Carrito de compras"
      >
        <div className="flex items-center justify-between border-b border-ink-100 px-5 py-4">
          <h2 className="font-display text-lg text-ink-900">Tu carrito ({items.length})</h2>
          <button
            type="button"
            onClick={closeCart}
            className="flex h-8 w-8 items-center justify-center rounded-full text-ink-500 hover:bg-ink-100"
            aria-label="Cerrar carrito"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-ink-500">
              <p className="font-display text-lg text-ink-700">Tu carrito está vacío</p>
              <p className="mt-1 text-sm">Descubre piezas que amarás.</p>
              <Link to="/" onClick={closeCart} className="btn-primary mt-5">
                Ver catálogo
              </Link>
            </div>
          ) : (
            <ul className="space-y-4">
              {items.map((item) => (
                <li key={item.variant_id} className="flex gap-3">
                  <div className="h-20 w-16 shrink-0 overflow-hidden rounded-lg bg-ink-100">
                    {item.image_url ? (
                      <img src={item.image_url} alt={item.product_title} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-ink-300">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                          <rect x="3" y="3" width="18" height="18" rx="2" />
                        </svg>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-medium text-ink-900">{item.product_title}</p>
                      <button
                        type="button"
                        onClick={() => removeItem(item.variant_id)}
                        className="shrink-0 text-ink-400 hover:text-blush-600"
                        aria-label="Quitar del carrito"
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                          <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                        </svg>
                      </button>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-500">
                      {[item.size, item.color, item.shade].filter(Boolean).join(' · ')}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <QuantityInput
                        value={item.quantity}
                        max={Math.max(item.stock, 1)}
                        onChange={(q) => updateQuantity(item.variant_id, q)}
                      />
                      <span className="text-sm font-semibold text-ink-900">
                        {formatPrice(item.unit_price * item.quantity)}
                      </span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-ink-100 px-5 py-4">
            <div className="mb-4 flex items-center justify-between text-sm">
              <span className="text-ink-500">Subtotal</span>
              <span className="text-lg font-semibold text-ink-900">{formatPrice(subtotal)}</span>
            </div>
            <div className="flex flex-col gap-2">
              <Link to="/cart" onClick={closeCart} className="btn-outline w-full">
                Ver carrito
              </Link>
              <Link to="/checkout" onClick={closeCart} className="btn-primary w-full">
                Pagar ahora
              </Link>
            </div>
          </div>
        )}
      </aside>
    </>
  )
}
