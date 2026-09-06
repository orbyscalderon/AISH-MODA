import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <p className="font-display text-6xl text-blush-300">404</p>
      <h1 className="mt-4 font-display text-2xl text-ink-900">Página no encontrada</h1>
      <p className="mt-2 text-sm text-ink-500">La página que buscas no existe o fue movida.</p>
      <Link to="/" className="btn-primary mt-6">
        Volver al inicio
      </Link>
    </div>
  )
}
