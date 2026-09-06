import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ApiError, cancelOrder, fetchOrder } from '../lib/api'
import type { Order } from '../types'
import { formatDate, formatPrice, STATUS_LABELS } from '../lib/format'
import { FullPageSpinner, Spinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'

const CANCELLABLE_STATUSES = ['pending', 'paid', 'processing']

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [order, setOrder] = useState<Order | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isCancelling, setIsCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    fetchOrder(id)
      .then(setOrder)
      .catch((err) => setError(err?.message ?? 'No se pudo cargar el pedido.'))
      .finally(() => setIsLoading(false))
  }, [id])

  async function handleCancel() {
    if (!order) return
    const confirmed = window.confirm(
      '¿Seguro que deseas cancelar este pedido? Esta acción no se puede deshacer y, si ya fue pagado, iniciará un reembolso.',
    )
    if (!confirmed) return

    setCancelError(null)
    setIsCancelling(true)
    try {
      const updated = await cancelOrder(order.id)
      setOrder(updated)
    } catch (err) {
      if (err instanceof ApiError && (err.status === 502 || err.status === 503)) {
        setCancelError('No pudimos procesar el reembolso. Contacta a soporte.')
      } else {
        setCancelError(err instanceof Error ? err.message : 'No se pudo cancelar el pedido.')
      }
    } finally {
      setIsCancelling(false)
    }
  }

  if (isLoading) return <FullPageSpinner />

  if (error || !order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState
          title="Pedido no encontrado"
          description={error ?? undefined}
          action={
            <Link to="/account/orders" className="btn-primary">
              Volver a mis pedidos
            </Link>
          }
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <Link to="/account/orders" className="text-sm text-ink-500 hover:text-blush-600">
        &larr; Mis pedidos
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-ink-900">Pedido #{order.id}</h1>
        <span className="rounded-full bg-blush-50 px-3 py-1 text-xs font-medium text-blush-700">
          {STATUS_LABELS[order.status] ?? order.status}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink-500">Realizado el {formatDate(order.created_at)}</p>

      {cancelError && (
        <div className="mt-4 rounded-lg bg-blush-50 px-4 py-2.5 text-sm text-blush-700">{cancelError}</div>
      )}

      {CANCELLABLE_STATUSES.includes(order.status) && (
        <div className="mt-4">
          <button type="button" onClick={handleCancel} disabled={isCancelling} className="btn-outline">
            {isCancelling ? <Spinner /> : 'Cancelar pedido'}
          </button>
        </div>
      )}

      {order.tracking_number && (
        <div className="mt-6 rounded-xl border border-ink-100 bg-white p-4 text-sm">
          <span className="text-ink-500">Número de rastreo: </span>
          <span className="font-semibold text-ink-900">{order.tracking_number}</span>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-ink-100 bg-white p-6">
        <h2 className="font-display text-lg text-ink-900">Artículos</h2>
        <div className="mt-4 divide-y divide-ink-100">
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between py-3 text-sm">
              <span className="text-ink-600">Variante #{item.variant_id} × {item.quantity}</span>
              <span className="font-medium text-ink-900">{formatPrice(item.unit_price * item.quantity)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between border-t border-ink-100 pt-4">
          <span className="text-ink-500">Método de pago</span>
          <span className="font-medium capitalize text-ink-900">{order.payment_method}</span>
        </div>
        <div className="mt-2 flex justify-between">
          <span className="font-medium text-ink-700">Total</span>
          <span className="text-lg font-semibold text-ink-900">{formatPrice(order.total_amount)}</span>
        </div>
      </div>
    </div>
  )
}
