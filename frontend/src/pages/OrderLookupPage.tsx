import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { cancelOrderGuest, fetchOrderGuest, requestReturnGuest } from '../lib/api'
import type { Order } from '../types'
import { Spinner } from '../components/ui/Spinner'
import { OrderView } from '../components/order/OrderView'
import { usePageMeta } from '../hooks/usePageMeta'

/** Order status for guest checkouts: the full order id (from the confirmation
 * email) plus the email used at checkout. */
export function OrderLookupPage() {
  const [searchParams] = useSearchParams()
  const [orderId, setOrderId] = useState(searchParams.get('order') ?? '')
  const [email, setEmail] = useState(searchParams.get('email') ?? '')
  const [order, setOrder] = useState<Order | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  usePageMeta('Rastrear mi pedido', 'Consulta el estado y el número de seguimiento de tu pedido en AISH.')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setIsLoading(true)
    try {
      setOrder(await fetchOrderGuest(orderId.trim(), email.trim()))
    } catch {
      setOrder(null)
      setError('No encontramos un pedido con esos datos. Revisa el número de pedido y el correo.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      {!order ? (
        <>
          <h1 className="font-display text-3xl text-ink-900">Rastrear mi pedido</h1>
          <p className="mt-2 text-sm text-ink-500">
            ¿Compraste sin cuenta? Ingresa el número de pedido de tu correo de confirmación y el correo que usaste.
            Si tienes cuenta,{' '}
            <Link to="/account/orders" className="underline hover:text-blush-600">
              revisa tus pedidos aquí
            </Link>
            .
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4 rounded-2xl border border-ink-100 bg-white p-6">
            <div>
              <label htmlFor="lookup-order" className="text-sm font-medium text-ink-800">
                Número de pedido
              </label>
              <input
                id="lookup-order"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                required
                className="input mt-1"
                placeholder="Ej.: 3f2b9c4e-…"
              />
            </div>
            <div>
              <label htmlFor="lookup-email" className="text-sm font-medium text-ink-800">
                Correo electrónico
              </label>
              <input
                id="lookup-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="input mt-1"
              />
            </div>
            {error && <p className="text-sm text-blush-700">{error}</p>}
            <button type="submit" disabled={isLoading} className="btn-primary w-full">
              {isLoading ? <Spinner /> : 'Buscar pedido'}
            </button>
          </form>
        </>
      ) : (
        <>
          <button type="button" onClick={() => setOrder(null)} className="text-sm text-ink-500 hover:text-blush-600">
            &larr; Buscar otro pedido
          </button>
          <OrderView
            order={order}
            onCancel={() => cancelOrderGuest(order.id, email.trim())}
            onRequestReturn={(reason) => requestReturnGuest(order.id, email.trim(), reason)}
            onUpdated={setOrder}
          />
        </>
      )}
    </div>
  )
}
