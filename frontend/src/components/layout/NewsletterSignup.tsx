import { useState, type FormEvent } from 'react'
import { subscribeNewsletter } from '../../lib/api'

export function NewsletterSignup() {
  const [email, setEmail] = useState('')
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'done' | 'error'>('idle')
  const [message, setMessage] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setStatus('sending')
    try {
      const res = await subscribeNewsletter(email.trim(), website || undefined)
      setMessage(res.message)
      setStatus('done')
      setEmail('')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : String(err))
      setStatus('error')
    }
  }

  return (
    <div className="border-b border-ink-100 bg-blush-50/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
        <div>
          <h3 className="font-display text-lg text-ink-900">Recibe novedades y ofertas</h3>
          <p className="text-sm text-ink-500">Nuevas colecciones y descuentos exclusivos, sin spam.</p>
        </div>
        <form onSubmit={onSubmit} className="flex w-full max-w-md gap-2" aria-label="Suscripción al boletín">
          <label htmlFor="newsletter-email" className="sr-only">Correo electrónico</label>
          <input
            id="newsletter-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="tu@correo.com"
            className="input flex-1"
          />
          {/* Honeypot: invisible para personas, los bots lo llenan */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            className="hidden"
            name="website"
          />
          <button type="submit" className="btn-primary" disabled={status === 'sending'}>
            {status === 'sending' ? 'Enviando…' : 'Suscribirme'}
          </button>
        </form>
      </div>
      {message && (
        <p
          role="status"
          className={`mx-auto max-w-7xl px-4 pb-4 text-sm sm:px-6 lg:px-8 ${status === 'error' ? 'text-red-600' : 'text-green-700'}`}
        >
          {message}
        </p>
      )}
    </div>
  )
}
