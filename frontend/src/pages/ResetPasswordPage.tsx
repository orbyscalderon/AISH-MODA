import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ApiError, resetPassword } from '../lib/api'
import { Spinner } from '../components/ui/Spinner'

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)

    if (!token) {
      setError('El enlace de restablecimiento no es válido. Solicita uno nuevo.')
      return
    }
    if (password.length < 8) {
      setError('La contraseña debe tener al menos 8 caracteres.')
      return
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setIsSubmitting(true)
    try {
      await resetPassword(token, password)
      navigate('/login', { replace: true, state: { message: 'Tu contraseña fue actualizada. Inicia sesión con tu nueva contraseña.' } })
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setError('Demasiados intentos. Inténtalo de nuevo en unos minutos.')
      } else if (err instanceof ApiError && err.status === 400) {
        setError('El enlace de restablecimiento no es válido o expiró. Solicita uno nuevo.')
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo restablecer la contraseña.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="text-center font-display text-3xl text-ink-900">Restablece tu contraseña</h1>
      <p className="mt-2 text-center text-sm text-ink-500">Elige una nueva contraseña para tu cuenta.</p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-4 rounded-2xl border border-ink-100 bg-white p-6 shadow-card">
        {!token && (
          <div className="rounded-lg bg-blush-50 px-4 py-2.5 text-sm text-blush-700">
            El enlace de restablecimiento no es válido. Solicita uno nuevo.
          </div>
        )}
        {error && <div className="rounded-lg bg-blush-50 px-4 py-2.5 text-sm text-blush-700">{error}</div>}
        <div>
          <label className="label" htmlFor="password">
            Nueva contraseña
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
          />
        </div>
        <div>
          <label className="label" htmlFor="confirmPassword">
            Confirmar contraseña
          </label>
          <input
            id="confirmPassword"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="input"
          />
        </div>
        <button type="submit" disabled={isSubmitting || !token} className="btn-primary w-full">
          {isSubmitting ? <Spinner /> : 'Restablecer contraseña'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-500">
        <Link to="/login" className="font-medium text-blush-600 hover:underline">
          Volver a iniciar sesión
        </Link>
      </p>
    </div>
  )
}
