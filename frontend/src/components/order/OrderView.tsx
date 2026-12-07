import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError } from '../../lib/api'
import type { Order } from '../../types'
import { formatDate, formatPrice, STATUS_LABELS, trackingUrl } from '../../lib/format'
import { Spinner } from '../ui/Spinner'

const CANCELLABLE_STATUSES = ['pending', 'paid', 'processing']
const RETURNABLE_STATUSES = ['shipped', 'delivered']

interface OrderViewProps {
  order: Order
  onCancel: () => Promise<Order>
  onRequestReturn: (reason: string) => Promise<Order>
  onUpdated: (order: Order) => void
}

export function OrderView({ order, onCancel, onRequestReturn, onUpdated }: OrderViewProps) {
  const [isCancelling, setIsCancelling] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [showReturnForm, setShowReturnForm] = useState(false)
  const [returnReason, setReturnReason] = useState('')
  const [isRequestingReturn, setIsRequestingReturn] = useState(false)

  const alreadyPurchased = order.items.some((item) => item.purchased_at)
  const canCancel = CANCELLABLE_STATUSES.includes(order.status) && !alreadyPurchased
  const canRequestReturn = RETURNABLE_STATUSES.includes(order.status) && !order.return_requested_at
  const refunded = Number(order.refunded_amount ?? 0)
  const tax = Number(order.tax_amount ?? 0)
  const discount = Number(order.discount_amount ?? 0)

  async function handleCancel() {
    const confirmed = window.confirm(
      '¿Seguro que deseas cancelar este pedido? Esta acción no se puede deshacer y, si ya fue pagado, iniciará un reembolso.',
    )
    if (!confirmed) return
    setActionError(null)
    setIsCancelling(true)
    try {
      onUpdated(await onCancel())
    } catch (err) {
      if (err instanceof ApiError && (err.status === 502 || err.status === 503)) {
        setActionError('No pudimos procesar el reembolso. Contacta a soporte.')
      } else {
        setActionError(err instanceof Error ? err.message : 'No se pudo cancelar el pedido.')
      }
    } finally {
      setIsCancelling(false)
    }
  }

  async function handleReturn(e: FormEvent) {
    e.preventDefault()
    setActionError(null)
    setIsRequestingReturn(true)
    try {
      onUpdated(await onRequestReturn(returnReason))
      setShowReturnForm(false)
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.')
    } finally {
      setIsRequestingReturn(false)
    }
  }

  return (
    <>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl text-ink-900">Pedido #{String(order.id).slice(0, 8)}</h1>
        <span className="rounded-full bg-blush-50 px-3 py-1 text-xs font-medium text-blush-700">
          {STATUS_LABELS[order.status] ?? order.status}
        </span>
      </div>
      <p className="mt-1 text-sm text-ink-500">Realizado el {formatDate(order.created_at)}</p>
      <p className="mt-1 break-all text-xs text-ink-400">Número de pedido: {order.id}</p>

      {actionError && (
        <div className="mt-4 rounded-lg bg-blush-50 px-4 py-2.5 text-sm text-blush-700">{actionError}</div>
      )}

      {refunded > 0 && (
        <div className="mt-4 rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          Reembolsamos {formatPrice(refunded)} a tu método de pago original.
        </div>
      )}

      {order.return_requested_at && (
        <div className="mt-4 rounded-lg bg-sky-50 px-4 py-2.5 text-sm text-sky-800">
          Recibimos tu solicitud de devolución el {formatDate(order.return_requested_at)}. Te escribiremos por correo
          con las instrucciones.
        </div>
      )}

      {canCancel && (
        <div className="mt-4">
          <button type="button" onClick={handleCancel} disabled={isCancelling} className="btn-outline">
            {isCancelling ? <Spinner /> : 'Cancelar pedido'}
          </button>
        </div>
      )}
      {CANCELLABLE_STATUSES.includes(order.status) && alreadyPurchased && (
        <p className="mt-4 text-sm text-ink-500">
          Tu pedido ya está en camino desde el proveedor, así que no se puede cancelar. Cuando lo recibas podrás
          solicitar una devolución.
        </p>
      )}

      {canRequestReturn && !showReturnForm && (
        <div className="mt-4">
          <button type="button" onClick={() => setShowReturnForm(true)} className="btn-outline">
            Solicitar devolución
          </button>
        </div>
      )}
      {showReturnForm && (
        <form onSubmit={handleReturn} className="mt-4 rounded-xl border border-ink-100 bg-white p-4">
          <label htmlFor="return-reason" className="text-sm font-medium text-ink-800">
            ¿Por qué quieres devolverlo?
          </label>
          <textarea
            id="return-reason"
            value={returnReason}
            onChange={(e) => setReturnReason(e.target.value)}
            minLength={5}
            maxLength={2000}
            required
            rows={3}
            className="input mt-2"
            placeholder="Ej.: la talla no me quedó, llegó dañado…"
          />
          <p className="mt-1 text-xs text-ink-400">
            Tienes 30 días desde la entrega. Consulta la{' '}
            <Link to="/returns" className="underline">
              política de devoluciones
            </Link>
            .
          </p>
          <div className="mt-3 flex gap-2">
            <button type="submit" disabled={isRequestingReturn} className="btn-primary">
              {isRequestingReturn ? <Spinner /> : 'Enviar solicitud'}
            </button>
            <button type="button" onClick={() => setShowReturnForm(false)} className="btn-outline">
              Cancelar
            </button>
          </div>
        </form>
      )}

      {order.tracking_number && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink-100 bg-white p-4 text-sm">
          <div>
            <span className="text-ink-500">Número de rastreo: </span>
            <span className="font-semibold text-ink-900">{order.tracking_number}</span>
          </div>
          <a
            href={trackingUrl(order.tracking_number)}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-outline"
          >
            Rastrear paquete
          </a>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-ink-100 bg-white p-6">
        <h2 className="font-display text-lg text-ink-900">Artículos</h2>
        <div className="mt-4 divide-y divide-ink-100">
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between py-3 text-sm">
              <span className="text-ink-600">
                Artículo {String(item.variant_id).slice(0, 8)} × {item.quantity}
              </span>
              <span className="font-medium text-ink-900">{formatPrice(Number(item.unit_price) * item.quantity)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 space-y-2 border-t border-ink-100 pt-4 text-sm">
          {discount > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-500">Descuento{order.coupon_code ? ` (${order.coupon_code})` : ''}</span>
              <span className="text-ink-900">−{formatPrice(discount)}</span>
            </div>
          )}
          {tax > 0 && (
            <div className="flex justify-between">
              <span className="text-ink-500">Impuestos</span>
              <span className="text-ink-900">{formatPrice(tax)}</span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="font-medium text-ink-700">Total pagado</span>
            <span className="text-lg font-semibold text-ink-900">{formatPrice(Number(order.total_amount) + tax)}</span>
          </div>
        </div>
      </div>
    </>
  )
}
