import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { ApiError, checkout, resendVerification, updateProfile, validateCart } from '../lib/api'
import type { CartValidateResponse, ShippingAddress } from '../types'
import { formatPrice } from '../lib/format'
import { Spinner } from '../components/ui/Spinner'
import { EmptyState } from '../components/ui/EmptyState'
import { usePageMeta } from '../hooks/usePageMeta'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const GUEST_CHECKOUT_EMAIL_KEY = 'aish_guest_checkout_email'

const EMPTY_ADDRESS: ShippingAddress = {
  full_name: '',
  phone: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: '',
}

function validateAddress(addr: ShippingAddress): Partial<Record<keyof ShippingAddress, string>> {
  const errors: Partial<Record<keyof ShippingAddress, string>> = {}
  if (!addr.full_name.trim()) errors.full_name = 'Requerido'
  if (!addr.phone.trim()) errors.phone = 'Requerido'
  else if (!/^[+0-9()\-\s]{7,20}$/.test(addr.phone.trim())) errors.phone = 'Número de teléfono inválido'
  if (!addr.address_line1.trim()) errors.address_line1 = 'Requerido'
  if (!addr.city.trim()) errors.city = 'Requerido'
  if (!addr.state.trim()) errors.state = 'Requerido'
  if (!addr.postal_code.trim()) errors.postal_code = 'Requerido'
  if (!addr.country.trim()) errors.country = 'Requerido'
  return errors
}

export function CheckoutPage() {
  const { user, refreshUser } = useAuth()
  const { items, clearCart } = useCart()
  usePageMeta('Finalizar compra')
  const [searchParams, setSearchParams] = useSearchParams()

  const [validation, setValidation] = useState<CartValidateResponse | null>(null)
  const [isValidating, setIsValidating] = useState(true)
  const [validationError, setValidationError] = useState<string | null>(null)

  const [address, setAddress] = useState<ShippingAddress>(EMPTY_ADDRESS)
  const [saveAddress, setSaveAddress] = useState(true)

  // Prefill from the address saved in the customer's account (once, and only
  // while the form is still untouched).
  useEffect(() => {
    const saved = user?.default_shipping_address
    if (!saved) return
    setAddress((current) =>
      JSON.stringify(current) === JSON.stringify(EMPTY_ADDRESS)
        ? { ...EMPTY_ADDRESS, ...saved, address_line2: saved.address_line2 ?? '' }
        : current,
    )
  }, [user?.default_shipping_address])
  const [errors, setErrors] = useState<Partial<Record<keyof ShippingAddress, string>>>({})
  const [guestEmail, setGuestEmail] = useState('')
  const [guestEmailError, setGuestEmailError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [needsVerification, setNeedsVerification] = useState(false)
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [showCanceledNotice, setShowCanceledNotice] = useState(searchParams.get('canceled') === '1')

  const [couponCode, setCouponCode] = useState('')
  const [couponError, setCouponError] = useState<string | null>(null)
  // There's no endpoint to preview a coupon before submitting, so the discount
  // is only known once the order comes back from a successful checkout. We
  // hold onto it here to show it in the summary for a moment before the
  // redirect to Stripe.
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; amount: number } | null>(null)

  async function handleResendVerification() {
    if (!user) return
    setResendState('sending')
    try {
      await resendVerification(user.email)
    } finally {
      setResendState('sent')
    }
  }

  function dismissCanceledNotice() {
    setShowCanceledNotice(false)
    const next = new URLSearchParams(searchParams)
    next.delete('canceled')
    setSearchParams(next, { replace: true })
  }

  useEffect(() => {
    if (items.length === 0) {
      setIsValidating(false)
      return
    }
    setIsValidating(true)
    setValidationError(null)
    validateCart(items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })))
      .then(setValidation)
      .catch((err) => setValidationError(err?.message ?? 'No se pudo validar el carrito.'))
      .finally(() => setIsValidating(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const changedLines = useMemo(() => {
    if (!validation) return []
    return validation.lines.filter((line) => {
      const original = items.find((i) => i.variant_id === line.variant_id)
      if (!original) return true
      return original.quantity !== line.quantity || original.unit_price !== line.unit_price
    })
  }, [validation, items])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const validationErrors = validateAddress(address)
    setErrors(validationErrors)

    const trimmedGuestEmail = guestEmail.trim()
    let guestEmailValid = true
    if (!user) {
      guestEmailValid = EMAIL_RE.test(trimmedGuestEmail)
      setGuestEmailError(guestEmailValid ? null : 'Ingresa un correo electrónico válido.')
    }

    if (Object.keys(validationErrors).length > 0) return
    if (!user && !guestEmailValid) return
    if (!validation || validation.lines.length === 0) return

    setSubmitError(null)
    setCouponError(null)
    setNeedsVerification(false)
    setIsSubmitting(true)
    const trimmedCoupon = couponCode.trim()
    if (user && saveAddress) {
      // Best effort - never block the purchase on saving the address.
      updateProfile({ default_shipping_address: address })
        .then(() => refreshUser())
        .catch(() => undefined)
    }
    try {
      const { order, checkout_url } = await checkout({
        items: validation.lines.map((l) => ({ variant_id: l.variant_id, quantity: l.quantity })),
        shipping_address: address,
        ...(trimmedCoupon ? { coupon_code: trimmedCoupon } : {}),
        ...(!user ? { guest_email: trimmedGuestEmail } : {}),
      })
      clearCart()
      if (!user) {
        // Stripe's hosted checkout redirects back to our own domain, so this
        // is the only handoff we control — the confirmation page reads it
        // back to look the guest order up via the no-auth guest endpoint.
        try {
          sessionStorage.setItem(GUEST_CHECKOUT_EMAIL_KEY, trimmedGuestEmail)
        } catch {
          // ignore storage errors (private browsing, etc.)
        }
      }
      const discountAmount = order.discount_amount ? Number(order.discount_amount) : 0
      if (order.coupon_code && discountAmount > 0) {
        // Briefly show the applied discount in the summary before leaving for
        // Stripe, since this is the only moment the customer sees it worked.
        setAppliedDiscount({ code: order.coupon_code, amount: discountAmount })
        setTimeout(() => {
          window.location.href = checkout_url
        }, 1500)
        return
      }
      // Redirect to Stripe's hosted checkout page; payment isn't confirmed yet,
      // so we don't navigate to the confirmation screen here.
      window.location.href = checkout_url
    } catch (err) {
      if (err instanceof ApiError && err.status === 502) {
        setSubmitError('No pudimos conectar con la pasarela de pago. Inténtalo de nuevo en unos minutos.')
      } else if (err instanceof ApiError && err.status === 403) {
        setSubmitError(err.message || 'Debes confirmar tu correo antes de poder comprar.')
        setNeedsVerification(true)
      } else if (err instanceof ApiError && err.status === 400 && trimmedCoupon) {
        // The only thing that can make /orders/checkout 400 with a valid,
        // in-stock cart is a bad coupon, so surface it right by the field
        // instead of the generic error banner, and let them fix or clear it.
        setCouponError(err.message || 'No se pudo aplicar el cupón.')
      } else {
        setSubmitError(err instanceof Error ? err.message : 'No se pudo completar el pedido.')
      }
      setIsSubmitting(false)
    }
  }

  function updateField<K extends keyof ShippingAddress>(key: K, value: string) {
    setAddress((prev) => ({ ...prev, [key]: value }))
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16">
        <EmptyState
          title="Tu carrito está vacío"
          description="Agrega productos antes de continuar al pago."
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
      <h1 className="font-display text-3xl text-ink-900">Finalizar compra</h1>

      {showCanceledNotice && (
        <div className="mt-6 flex items-start justify-between gap-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-700">
          <span>El pago fue cancelado. Tu carrito sigue intacto, puedes intentarlo de nuevo cuando quieras.</span>
          <button
            type="button"
            onClick={dismissCanceledNotice}
            className="shrink-0 text-amber-700 hover:text-amber-900"
            aria-label="Cerrar aviso"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[1fr_360px]">
        <form onSubmit={handleSubmit} className="space-y-8">
          {!user && (
            <section>
              <h2 className="font-display text-lg text-ink-900">Contacto</h2>
              <div className="mt-4">
                <label className="label" htmlFor="guest_email">
                  Correo electrónico
                </label>
                <input
                  id="guest_email"
                  type="email"
                  className="input"
                  placeholder="tucorreo@ejemplo.com"
                  value={guestEmail}
                  onChange={(e) => {
                    setGuestEmail(e.target.value)
                    setGuestEmailError(null)
                  }}
                />
                {guestEmailError && <p className="mt-1 text-xs text-blush-600">{guestEmailError}</p>}
                <p className="mt-1 text-xs text-ink-400">
                  Usaremos este correo para tu confirmación de pedido y el seguimiento del envío.
                </p>
                <p className="mt-2 text-xs text-ink-500">
                  ¿Ya tienes cuenta?{' '}
                  <Link to="/login" state={{ from: { pathname: '/checkout' } }} className="font-medium text-blush-600 hover:underline">
                    Inicia sesión
                  </Link>
                </p>
              </div>
            </section>
          )}

          <section>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg text-ink-900">Dirección de envío</h2>
              {user && (
                <label className="flex items-center gap-2 text-xs text-ink-500">
                  <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
                  Guardar en mi cuenta para la próxima vez
                </label>
              )}
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label">Nombre completo</label>
                <input
                  className="input"
                  value={address.full_name}
                  onChange={(e) => updateField('full_name', e.target.value)}
                />
                {errors.full_name && <p className="mt-1 text-xs text-blush-600">{errors.full_name}</p>}
              </div>
              <div>
                <label className="label">Teléfono</label>
                <input className="input" value={address.phone} onChange={(e) => updateField('phone', e.target.value)} />
                {errors.phone && <p className="mt-1 text-xs text-blush-600">{errors.phone}</p>}
              </div>
              <div>
                <label className="label">País</label>
                <input className="input" value={address.country} onChange={(e) => updateField('country', e.target.value)} />
                {errors.country && <p className="mt-1 text-xs text-blush-600">{errors.country}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="label">Dirección línea 1</label>
                <input
                  className="input"
                  value={address.address_line1}
                  onChange={(e) => updateField('address_line1', e.target.value)}
                />
                {errors.address_line1 && <p className="mt-1 text-xs text-blush-600">{errors.address_line1}</p>}
              </div>
              <div className="sm:col-span-2">
                <label className="label">Dirección línea 2 (opcional)</label>
                <input
                  className="input"
                  value={address.address_line2}
                  onChange={(e) => updateField('address_line2', e.target.value)}
                />
              </div>
              <div>
                <label className="label">Ciudad</label>
                <input className="input" value={address.city} onChange={(e) => updateField('city', e.target.value)} />
                {errors.city && <p className="mt-1 text-xs text-blush-600">{errors.city}</p>}
              </div>
              <div>
                <label className="label">Estado / Provincia</label>
                <input className="input" value={address.state} onChange={(e) => updateField('state', e.target.value)} />
                {errors.state && <p className="mt-1 text-xs text-blush-600">{errors.state}</p>}
              </div>
              <div>
                <label className="label">Código postal</label>
                <input
                  className="input"
                  value={address.postal_code}
                  onChange={(e) => updateField('postal_code', e.target.value)}
                />
                {errors.postal_code && <p className="mt-1 text-xs text-blush-600">{errors.postal_code}</p>}
              </div>
            </div>
          </section>

          <section>
            <h2 className="font-display text-lg text-ink-900">Pago</h2>
            <p className="mt-2 text-sm text-ink-500">
              Al confirmar tu pedido te llevaremos a la página de pago segura de Stripe para completar el cobro.
            </p>
          </section>

          {submitError && (
            <div className="rounded-lg bg-blush-50 px-4 py-2.5 text-sm text-blush-700">
              <p>{submitError}</p>
              {needsVerification && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={resendState === 'sending' || resendState === 'sent'}
                  className="mt-2 font-medium text-blush-800 underline hover:no-underline disabled:no-underline disabled:opacity-70"
                >
                  {resendState === 'sent'
                    ? 'Correo de confirmación enviado. Revisa tu bandeja de entrada.'
                    : resendState === 'sending'
                      ? 'Enviando...'
                      : 'Reenviar correo de confirmación'}
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || isValidating || !validation || validation.lines.length === 0}
            className="btn-primary w-full sm:w-auto"
          >
            {isSubmitting ? <Spinner /> : 'Confirmar pedido'}
          </button>
        </form>

        <div className="h-fit rounded-2xl border border-ink-100 bg-white p-6">
          <h2 className="font-display text-lg text-ink-900">Resumen del pedido</h2>

          {isValidating ? (
            <div className="mt-4 flex items-center gap-2 text-sm text-ink-500">
              <Spinner /> Validando disponibilidad...
            </div>
          ) : validationError ? (
            <p className="mt-4 text-sm text-blush-600">{validationError}</p>
          ) : (
            <>
              {changedLines.length > 0 && (
                <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
                  Actualizamos algunas cantidades o precios según la disponibilidad actual.
                </div>
              )}
              <ul className="mt-4 space-y-3 text-sm">
                {validation?.lines.map((line) => {
                  const original = items.find((i) => i.variant_id === line.variant_id)
                  return (
                    <li key={line.variant_id} className="flex justify-between gap-3">
                      <span className="text-ink-600">
                        {original?.product_title ?? line.sku} × {line.quantity}
                        {original && original.quantity !== line.quantity && (
                          <span className="ml-1 text-amber-600">(ajustado)</span>
                        )}
                      </span>
                      <span className="font-medium text-ink-900">{formatPrice(line.subtotal)}</span>
                    </li>
                  )
                })}
              </ul>

              <div className="mt-4 border-t border-ink-100 pt-4">
                <label htmlFor="coupon_code" className="label">
                  Código de descuento
                </label>
                <input
                  id="coupon_code"
                  className="input mt-1"
                  placeholder="Ej. BIENVENIDA10"
                  value={couponCode}
                  onChange={(e) => {
                    setCouponCode(e.target.value)
                    setCouponError(null)
                  }}
                  disabled={isSubmitting || !!appliedDiscount}
                  autoCapitalize="characters"
                />
                {couponError ? (
                  <p className="mt-1 text-xs text-blush-600">{couponError}</p>
                ) : (
                  <p className="mt-1 text-xs text-ink-400">
                    Lo validaremos al confirmar tu pedido.
                  </p>
                )}
              </div>

              {appliedDiscount && (
                <div className="mt-3 flex justify-between text-sm text-emerald-700">
                  <span>Descuento ({appliedDiscount.code})</span>
                  <span className="font-medium">-{formatPrice(appliedDiscount.amount)}</span>
                </div>
              )}
              <div className="mt-4 flex justify-between border-t border-ink-100 pt-4 text-sm">
                <span className="text-ink-500">Total</span>
                <span className="text-lg font-semibold text-ink-900">
                  {formatPrice(Math.max((validation?.total ?? 0) - (appliedDiscount?.amount ?? 0), 0))}
                </span>
              </div>
              <p className="mt-2 text-xs text-ink-400">
                Los impuestos de venta, si aplican a tu estado, se calculan en el siguiente paso según tu dirección.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
