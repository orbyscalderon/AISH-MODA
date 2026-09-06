import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, forgotPassword } from '../lib/api'
import { Spinner } from '../components/ui/Spinner'

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSent, setIsSent] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      await forgotPassword(email)
      setIsSent(true)
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError('Demasiados intentos. Inténtalo de nuevo en unos minutos.')
      } else {
        // Never imply whether the email exists — show the generic confirmation either way.
        setIsSent(true)
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="text-center font-display text-3xl text-ink-900">¿Olvidaste tu contraseña?</h1>
      <p className="mt-2 text-center text-sm text-ink-500">
        Ingresa tu correo y te enviaremos un enlace para restablecerla.
      </p>

      <div className="mt-8 rounded-2xl border border-ink-100 bg-white p-6 shadow-card">
        {isSent ? (
          <p className="text-sm text-ink-600">
            Si el correo existe en nuestro sistema, te enviamos un enlace para restablecer tu contraseña. Revisa tu
            bandeja de entrada y spam.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="rounded-lg bg-blush-50 px-4 py-2.5 text-sm text-blush-700">{error}</div>}
            <div>
              <label className="label" htmlFor="email">
                Correo electrónico
              </label>
              <input
                id="email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input"
              />
            </div>
            <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
              {isSubmitting ? <Spinner /> : 'Enviar enlace'}
            </button>
          </form>
        )}
      </div>

      <p className="mt-6 text-center text-sm text-ink-500">
        <Link to="/login" className="font-medium text-blush-600 hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </div>
  )
}
