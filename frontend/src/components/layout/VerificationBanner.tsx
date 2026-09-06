import { useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { resendVerification } from '../../lib/api'
import { Spinner } from '../ui/Spinner'

export function VerificationBanner() {
  const { user, isAuthenticated } = useAuth()
  const [dismissed, setDismissed] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [sentMessage, setSentMessage] = useState<string | null>(null)

  if (!isAuthenticated || !user || user.is_verified || dismissed) return null

  async function handleResend() {
    if (!user) return
    setIsSending(true)
    try {
      const { message } = await resendVerification(user.email)
      setSentMessage(message)
    } catch {
      setSentMessage('No se pudo enviar el correo. Inténtalo de nuevo más tarde.')
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <p>{sentMessage ?? 'Confirma tu correo electrónico para poder comprar en Tienda Abelina.'}</p>
        <div className="flex shrink-0 items-center gap-4">
          {!sentMessage && (
            <button
              type="button"
              onClick={handleResend}
              disabled={isSending}
              className="inline-flex items-center gap-1.5 font-medium text-amber-900 underline hover:no-underline disabled:opacity-50"
            >
              {isSending ? <Spinner className="h-3.5 w-3.5" /> : 'Reenviar correo'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Cerrar aviso"
            className="text-amber-700 hover:text-amber-900"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  )
}
