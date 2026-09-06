import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchOrder } from '../lib/api'
import type { Order } from '../types'
import { formatDate, formatPrice, STATUS_LABELS } from '../lib/format'
import { FullPageSpinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'

export function OrderConfirmationPage() {
  const { id } = useParams<{ id: string }>()
  const [order, setOrder] = useState<Order | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    fetchOrder(id)
      .then(setOrder)
      .catch((err) => setError(err?.message ?? 'No se pudo cargar el pedido.'))
      .finally(() => setIsLoading(false))
  }, [id])

  if (isLoading) return <FullPageSpinner />

  if (error || !order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState title="No pudimos encontrar tu pedido" description={error ?? undefined} />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center">
      <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <h1 className="font-display text-3xl text-ink-900">¡Gracias por tu compra!</h1>
      <p className="mt-2 text-sm text-ink-500">
        Tu pedido <span className="font-medium text-ink-800">#{order.id}</span> fue recibido y está{' '}
        {STATUS_LABELS[order.status] ?? order.status}.
      </p>

      <div className="mt-8 rounded-2xl border border-ink-100 bg-white p-6 text-left">
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-500">Fecha</span>
          <span className="font-medium text-ink-900">{formatDate(order.created_at)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between text-sm">
          <span className="text-ink-500">Método de pago</span>
          <span className="font-medium capitalize text-ink-900">{order.payment_method}</span>
        </div>
        {order.tracking_number && (
          <div className="mt-2 flex items-center justify-between text-sm">
            <span className="text-ink-500">Número de rastreo</span>
            <span className="font-medium text-ink-900">{order.tracking_number}</span>
          </div>
        )}
        <div className="mt-4 divide-y divide-ink-100 border-t border-ink-100 pt-4">
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between py-2 text-sm">
              <span className="text-ink-600">Variante #{item.variant_id} × {item.quantity}</span>
              <span className="font-medium text-ink-900">{formatPrice(item.unit_price * item.quantity)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between border-t border-ink-100 pt-4">
          <span className="font-medium text-ink-700">Total</span>
          <span className="text-lg font-semibold text-ink-900">{formatPrice(order.total_amount)}</span>
        </div>
      </div>

      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link to="/account/orders" className="btn-outline">
          Ver mis pedidos
        </Link>
        <Link to="/" className="btn-primary">
          Seguir comprando
        </Link>
      </div>
    </div>
  )
}
