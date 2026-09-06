import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Spinner } from '../components/ui/Spinner'

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const from = (location.state as { from?: Location })?.from?.pathname ?? '/'
  const infoMessage = (location.state as { message?: string })?.message

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      await login(email, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="text-center font-display text-3xl text-ink-900">Bienvenida de nuevo</h1>
      <p className="mt-2 text-center text-sm text-ink-500">Inicia sesión para continuar comprando.</p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-4 rounded-2xl border border-ink-100 bg-white p-6 shadow-card">
        {infoMessage && <div className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">{infoMessage}</div>}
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
        <div>
          <div className="flex items-center justify-between">
            <label className="label" htmlFor="password">
              Contraseña
            </label>
            <Link to="/forgot-password" className="text-xs font-medium text-blush-600 hover:underline">
              ¿Olvidaste tu contraseña?
            </Link>
          </div>
          <input
            id="password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="input"
          />
        </div>
        <button type="submit" disabled={isSubmitting} className="btn-primary w-full">
          {isSubmitting ? <Spinner /> : 'Iniciar sesión'}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-ink-500">
        ¿No tienes cuenta?{' '}
        <Link to="/register" className="font-medium text-blush-600 hover:underline">
          Regístrate
        </Link>
      </p>
    </div>
  )
}
