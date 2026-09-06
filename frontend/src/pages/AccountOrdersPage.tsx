import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchOrders } from '../lib/api'
import type { Order } from '../types'
import { formatDate, formatPrice, STATUS_LABELS } from '../lib/format'
import { FullPageSpinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'

const STATUS_STYLES: Record<string, string> = {
  pending: 'bg-amber-50 text-amber-700',
  paid: 'bg-violet-50 text-violet-700',
  processing: 'bg-sky-50 text-sky-700',
  shipped: 'bg-indigo-50 text-indigo-700',
  delivered: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-ink-100 text-ink-500',
}

export function AccountOrdersPage() {
  const [orders, setOrders] = useState<Order[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetchOrders()
      .then(setOrders)
      .catch((err) => setError(err?.message ?? 'No se pudieron cargar tus pedidos.'))
      .finally(() => setIsLoading(false))
  }, [])

  if (isLoading) return <FullPageSpinner />

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl text-ink-900">Mis pedidos</h1>

      {error ? (
        <div className="mt-8">
          <EmptyState title="No se pudieron cargar tus pedidos" description={error} />
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Aún no tienes pedidos"
            description="Cuando realices una compra, aparecerá aquí."
            action={
              <Link to="/" className="btn-primary">
                Ir de compras
              </Link>
            }
          />
        </div>
      ) : (
        <ul className="mt-8 space-y-4">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                to={`/account/orders/${order.id}`}
                className="flex flex-col gap-2 rounded-2xl border border-ink-100 bg-white p-5 transition-shadow hover:shadow-card sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-medium text-ink-900">Pedido #{order.id}</p>
                  <p className="text-sm text-ink-500">{formatDate(order.created_at)}</p>
                </div>
                <div className="flex items-center gap-4">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      STATUS_STYLES[order.status] ?? 'bg-ink-100 text-ink-600'
                    }`}
                  >
                    {STATUS_LABELS[order.status] ?? order.status}
                  </span>
                  <span className="font-semibold text-ink-900">{formatPrice(order.total_amount)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
