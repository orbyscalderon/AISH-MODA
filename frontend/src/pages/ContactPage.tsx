import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth } from '../context/AuthContext'
import { sendContactMessage } from '../lib/api'
import { Spinner } from '../components/ui/Spinner'
import { PolicyLayout, SUPPORT_EMAIL } from '../components/legal/PolicyLayout'

export function ContactPage() {
  const { user } = useAuth()
  const [name, setName] = useState(user?.full_name ?? '')
  const [email, setEmail] = useState(user?.email ?? '')
  const [orderRef, setOrderRef] = useState('')
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('') // honeypot
  const [isSending, setIsSending] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setIsSending(true)
    setResult(null)
    try {
      const { message: reply } = await sendContactMessage({
        name: name.trim(),
        email: email.trim(),
        message: message.trim(),
        ...(orderRef.trim() ? { order_ref: orderRef.trim() } : {}),
        ...(website ? { website } : {}),
      })
      setResult({ ok: true, text: reply })
      setMessage('')
      setOrderRef('')
    } catch (err) {
      setResult({ ok: false, text: err instanceof Error ? err.message : 'No se pudo enviar tu mensaje.' })
    } finally {
      setIsSending(false)
    }
  }

  return (
    <PolicyLayout
      title="Contacto"
      description="Escríbele al equipo de AISH: dudas sobre pedidos, envíos, devoluciones o productos."
      showTemplateNotice={false}
    >
      <p>
        Respondemos en un plazo de 1 a 2 días hábiles. También puedes escribirnos directamente a{' '}
        <a href={`mailto:${SUPPORT_EMAIL}`} className="underline hover:text-blush-600">
          {SUPPORT_EMAIL}
        </a>
        .
      </p>

      <form onSubmit={handleSubmit} className="space-y-4 rounded-2xl border border-ink-100 bg-white p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="contact-name" className="label">
              Nombre
            </label>
            <input id="contact-name" className="input" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label htmlFor="contact-email" className="label">
              Correo
            </label>
            <input id="contact-email" type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        <div>
          <label htmlFor="contact-order" className="label">
            Número de pedido (opcional)
          </label>
          <input id="contact-order" className="input" maxLength={64} value={orderRef} onChange={(e) => setOrderRef(e.target.value)} />
        </div>
        <div>
          <label htmlFor="contact-message" className="label">
            Mensaje
          </label>
          <textarea
            id="contact-message"
            className="input"
            rows={5}
            required
            minLength={10}
            maxLength={5000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        {/* Honeypot: hidden from people, bots fill it in. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label htmlFor="contact-website">Sitio web</label>
          <input id="contact-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </div>
        {result && <p className={`text-sm ${result.ok ? 'text-emerald-700' : 'text-blush-700'}`}>{result.text}</p>}
        <button type="submit" disabled={isSending} className="btn-primary">
          {isSending ? <Spinner /> : 'Enviar mensaje'}
        </button>
      </form>

      <div className="text-xs text-ink-400">
        <p>AISH es operado por OCA HOLDING GROUP, LLC</p>
        <p>30 N Gould St, STE R, Sheridan, WY 82801, USA</p>
      </div>
    </PolicyLayout>
  )
}
