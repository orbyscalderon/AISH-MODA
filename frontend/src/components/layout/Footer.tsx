import { Link } from 'react-router-dom'
import { analyticsConfigured, resetConsent } from '../../lib/consent'
import { AishWordmark } from '../brand/AishLogo'
import { NewsletterSignup } from './NewsletterSignup'

export function Footer() {
  return (
    <footer className="mt-24 border-t border-ink-100 bg-white">
      <NewsletterSignup />
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
        <div>
          <AishWordmark className="h-8 w-auto" />
          <p className="mt-3 text-sm leading-relaxed text-ink-500">
            Moda, belleza y accesorios seleccionados a mano para ti. Encuentra tu estilo, sin salir de casa.
          </p>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-400">Comprar</h4>
          <ul className="mt-3 space-y-2 text-sm text-ink-600">
            <li>
              <Link to="/category/moda-femenina-vestidos" className="hover:text-blush-600">Vestidos</Link>
            </li>
            <li>
              <Link to="/category/belleza" className="hover:text-blush-600">Belleza</Link>
            </li>
            <li>
              <Link to="/category/accesorios-bolsos" className="hover:text-blush-600">Bolsos</Link>
            </li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-400">Mi cuenta</h4>
          <ul className="mt-3 space-y-2 text-sm text-ink-600">
            <li>
              <Link to="/account" className="hover:text-blush-600">Mi cuenta</Link>
            </li>
            <li>
              <Link to="/account/orders" className="hover:text-blush-600">Mis pedidos</Link>
            </li>
            <li>
              <Link to="/order-lookup" className="hover:text-blush-600">Rastrear mi pedido</Link>
            </li>
            <li>
              <Link to="/cart" className="hover:text-blush-600">Carrito</Link>
            </li>
            <li>
              <Link to="/login" className="hover:text-blush-600">Iniciar sesión</Link>
            </li>
          </ul>
        </div>
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-ink-400">Ayuda</h4>
          <ul className="mt-3 space-y-2 text-sm text-ink-600">
            <li>
              <Link to="/shipping" className="hover:text-blush-600">Envíos y entregas</Link>
            </li>
            <li>
              <Link to="/returns" className="hover:text-blush-600">Cambios y devoluciones</Link>
            </li>
            <li>
              <Link to="/size-guide" className="hover:text-blush-600">Guía de tallas</Link>
            </li>
            <li>
              <Link to="/faq" className="hover:text-blush-600">Preguntas frecuentes</Link>
            </li>
            <li>
              <Link to="/contact" className="hover:text-blush-600">Contacto</Link>
            </li>
            <li>
              <Link to="/terms" className="hover:text-blush-600">Términos y condiciones</Link>
            </li>
            <li>
              <Link to="/privacy" className="hover:text-blush-600">Política de privacidad</Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-ink-100 py-4 text-center text-xs text-ink-400">
        <p>© {new Date().getFullYear()} AISH, operado por OCA HOLDING GROUP, LLC. Todos los derechos reservados.</p>
        <p className="mt-1 space-x-3">
          <Link to="/terms" className="hover:text-blush-600">Términos</Link>
          <span aria-hidden="true">·</span>
          <Link to="/privacy" className="hover:text-blush-600">Privacidad</Link>
          {analyticsConfigured() && (
            <>
              <span aria-hidden="true">·</span>
              <button type="button" onClick={resetConsent} className="hover:text-blush-600">
                Preferencias de cookies
              </button>
            </>
          )}
        </p>
      </div>
    </footer>
  )
}
