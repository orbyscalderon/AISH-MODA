import type { ReactNode } from 'react'
import { usePageMeta } from '../../hooks/usePageMeta'

export const SUPPORT_EMAIL = (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined) || 'soporte@aishmoda.com'

export function PolicyLayout({
  title,
  description,
  updated,
  children,
  showTemplateNotice = true,
}: {
  title: string
  description: string
  updated?: string
  children: ReactNode
  showTemplateNotice?: boolean
}) {
  usePageMeta(title, description)
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 lg:px-8">
      {showTemplateNotice && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <strong className="font-semibold">Aviso:</strong> Este documento es una plantilla de referencia. Revisa los
          plazos y condiciones con tu operación real (y con un abogado) antes de publicarlo.
        </div>
      )}
      <h1 className="mt-8 font-display text-3xl text-ink-900">{title}</h1>
      {updated && <p className="mt-2 text-sm text-ink-500">Última actualización: {updated}</p>}
      <div className="mt-8 space-y-8 text-sm leading-relaxed text-ink-600">{children}</div>
    </div>
  )
}

export function PolicySection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-lg text-ink-900">{title}</h2>
      <div className="mt-2 space-y-2">{children}</div>
    </section>
  )
}
