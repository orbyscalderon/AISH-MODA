import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { analyticsConfigured, CONSENT_EVENT, getConsent, setConsent } from '../../lib/consent'
import { initAnalytics } from '../../lib/analytics'

export function CookieBanner() {
  const [visible, setVisible] = useState(() => analyticsConfigured() && getConsent() === null)

  useEffect(() => {
    const reopen = () => setVisible(analyticsConfigured())
    window.addEventListener(CONSENT_EVENT, reopen)
    return () => window.removeEventListener(CONSENT_EVENT, reopen)
  }, [])

  if (!visible) return null

  function choose(granted: boolean) {
    const hadGranted = getConsent() === 'granted'
    setConsent(granted ? 'granted' : 'denied')
    setVisible(false)
    if (granted) initAnalytics()
    // Scripts already loaded can't be unloaded - a reload drops them.
    else if (hadGranted) window.location.reload()
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Preferencias de cookies"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-ink-100 bg-white/95 px-4 py-4 shadow-lg backdrop-blur sm:px-6"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-600">
          Usamos cookies de analítica y publicidad (Google Analytics y Meta) para entender cómo usas la tienda y
          mejorarla. Solo se activan si las aceptas.{' '}
          <Link to="/privacy" className="underline hover:text-blush-600">
            Más información
          </Link>
        </p>
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={() => choose(false)} className="btn-outline">
            Rechazar
          </button>
          <button type="button" onClick={() => choose(true)} className="btn-primary">
            Aceptar
          </button>
        </div>
      </div>
    </div>
  )
}
