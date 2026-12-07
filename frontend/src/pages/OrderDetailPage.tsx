import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { cancelOrder, fetchOrder, requestReturn } from '../lib/api'
import type { Order } from '../types'
import { FullPageSpinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'
import { OrderView } from '../components/order/OrderView'
import { usePageMeta } from '../hooks/usePageMeta'

export function OrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [order, setOrder] = useState<Order | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  usePageMeta('Detalle del pedido')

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
      <OrderView
        order={order}
        onCancel={() => cancelOrder(order.id)}
        onRequestReturn={(reason) => requestReturn(order.id, reason)}
        onUpdated={setOrder}
      />
    </div>
  )
}
