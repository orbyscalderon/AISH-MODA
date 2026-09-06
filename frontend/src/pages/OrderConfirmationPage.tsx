import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { fetchOrder } from '../lib/api'
import type { Order } from '../types'
import { formatDate, formatPrice, STATUS_LABELS } from '../lib/format'
import { FullPageSpinner, Spinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'

const POLL_INTERVAL_MS = 3000
const POLL_TIMEOUT_MS = 30000

export function OrderConfirmationPage() {
  const { id } = useParams<{ id: string }>()
  const [searchParams] = useSearchParams()
  const sessionId = searchParams.get('session_id')

  const [order, setOrder] = useState<Order | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pollTimedOut, setPollTimedOut] = useState(false)

  const pollStartRef = useRef<number>(Date.now())

  useEffect(() => {
    if (!id) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    async function load() {
      try {
        const data = await fetchOrder(id!)
        if (cancelled) return
        setOrder(data)
        setError(null)

        if (data.status === 'pending') {
          if (Date.now() - pollStartRef.current >= POLL_TIMEOUT_MS) {
            setPollTimedOut(true)
            return
          }
          timer = setTimeout(load, POLL_INTERVAL_MS)
        }
      } catch (err) {
        if (cancelled) return
        setError(err instanceof Error ? err.message : 'No se pudo cargar el pedido.')
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    load()

    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [id])

  if (isLoading) return <FullPageSpinner />

  if (error || !order) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <EmptyState title="No pudimos encontrar tu pedido" description={error ?? undefined} />
      </div>
    )
  }

  const isPending = order.status === 'pending' && !pollTimedOut
  const isCancelled = order.status === 'cancelled'

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 text-center">
      {isPending ? (
        <>
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-blush-100 text-blush-600">
            <Spinner className="h-7 w-7" />
          </div>
          <h1 className="font-display text-3xl text-ink-900">Confirmando tu pago...</h1>
          <p className="mt-2 text-sm text-ink-500">
            Tu pedido <span className="font-medium text-ink-800">#{order.id}</span> está siendo procesado. Esto puede
            tardar unos segundos.
          </p>
        </>
      ) : isCancelled ? (
        <>
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-blush-100 text-blush-600">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 className="font-display text-3xl text-ink-900">El pago no se completó</h1>
          <p className="mt-2 text-sm text-ink-500">
            Tu pedido <span className="font-medium text-ink-800">#{order.id}</span> fue cancelado y no se realizó
            ningún cargo. Puedes intentarlo de nuevo desde tu carrito.
          </p>
        </>
      ) : (
        <>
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
        </>
      )}

      {pollTimedOut && order.status === 'pending' && (
        <p className="mt-2 text-xs text-amber-600">
          Sigue en proceso. Si tarda demasiado, revisa el estado más tarde en tus pedidos.
        </p>
      )}

      {sessionId && <p className="mt-1 text-xs text-ink-300">Referencia de pago: {sessionId}</p>}

      <div className="mt-8 rounded-2xl border border-ink-100 bg-white p-6 text-left">
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-500">Fecha</span>
          <span className="font-medium text-ink-900">{formatDate(order.created_at)}</span>
        </div>
        <div className="mt-2 flex items-center justify-between text-sm">
          <span className="text-ink-500">Estado</span>
          <span className="font-medium capitalize text-ink-900">{STATUS_LABELS[order.status] ?? order.status}</span>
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
