import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ApiError, verifyEmail } from '../lib/api'
import { useAuth } from '../context/AuthContext'
import { FullPageSpinner } from '../components/ui/Spinner'

type Status = 'loading' | 'success' | 'error'

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')
  const { isAuthenticated, refreshUser } = useAuth()
  const [status, setStatus] = useState<Status>('loading')
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!token) {
      setStatus('error')
      setMessage('El enlace de confirmación no es válido. Solicita uno nuevo desde tu cuenta.')
      return
    }
    verifyEmail(token)
      .then(async () => {
        setStatus('success')
        if (isAuthenticated) {
          await refreshUser()
        }
      })
      .catch((err) => {
        setStatus('error')
        if (err instanceof ApiError && err.status === 400) {
          setMessage('El enlace de confirmación no es válido o expiró. Solicita uno nuevo desde tu cuenta.')
        } else {
          setMessage(err instanceof Error ? err.message : 'No se pudo confirmar tu correo.')
        }
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  if (status === 'loading') return <FullPageSpinner />

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-16">
      {status === 'success' ? (
        <>
          <h1 className="text-center font-display text-3xl text-ink-900">¡Correo confirmado!</h1>
          <p className="mt-2 text-center text-sm text-ink-500">
            Tu cuenta ha sido verificada. Ya puedes disfrutar de todas las funciones de Tienda Abelina.
          </p>
          <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-ink-100 bg-white p-6 shadow-card">
            <Link to="/" className="btn-primary w-full text-center">
              Ir al inicio
            </Link>
            <Link to="/login" className="text-sm font-medium text-blush-600 hover:underline">
              Iniciar sesión
            </Link>
          </div>
        </>
      ) : (
        <>
          <h1 className="text-center font-display text-3xl text-ink-900">No pudimos confirmar tu correo</h1>
          <p className="mt-2 text-center text-sm text-ink-500">{message}</p>
          <div className="mt-8 flex flex-col items-center gap-3 rounded-2xl border border-ink-100 bg-white p-6 shadow-card">
            <Link to="/login" className="btn-primary w-full text-center">
              Iniciar sesión
            </Link>
            <p className="text-center text-xs text-ink-400">
              Inicia sesión y usa la opción de reenviar correo para solicitar un nuevo enlace de confirmación.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
