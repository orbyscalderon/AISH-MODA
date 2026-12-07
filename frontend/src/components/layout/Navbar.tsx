import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useCart } from '../../context/CartContext'
import { AishWordmark } from '../brand/AishLogo'

export function Navbar() {
  const { isAuthenticated, user, logout } = useAuth()
  const { itemCount, openCart } = useCart()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(searchParams.get('q') ?? '')
  const [menuOpen, setMenuOpen] = useState(false)

  function handleSearch(e: FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (query.trim()) params.set('q', query.trim())
    navigate(`/?${params.toString()}`)
    setMenuOpen(false)
  }

  return (
    <header className="sticky top-0 z-40 border-b border-ink-100 bg-cream/90 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <button
          type="button"
          className="mr-1 flex h-9 w-9 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100 lg:hidden"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Abrir menú"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
          </svg>
        </button>

        <Link to="/" className="shrink-0">
          <AishWordmark className="h-9 w-auto" />
        </Link>

        <nav className="ml-4 hidden items-center gap-6 text-sm font-medium text-ink-600 lg:flex">
          <Link to="/" className="link-underline hover:text-blush-600">
            Catálogo
          </Link>
          <Link to="/category/moda-femenina-vestidos" className="link-underline hover:text-blush-600">
            Vestidos
          </Link>
          <Link to="/category/belleza" className="link-underline hover:text-blush-600">
            Belleza
          </Link>
          <Link to="/category/accesorios-bolsos" className="link-underline hover:text-blush-600">
            Bolsos
          </Link>
        </nav>

        <form onSubmit={handleSearch} className="ml-auto hidden max-w-sm flex-1 sm:flex">
          <div className="relative w-full">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar vestidos, maquillaje, bolsos..."
              className="input py-2 pl-9 pr-4"
            />
            <svg
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.35-4.35" strokeLinecap="round" />
            </svg>
          </div>
        </form>

        <div className="ml-auto flex items-center gap-1 sm:ml-3">
          {isAuthenticated ? (
            <div className="group relative">
              <button
                type="button"
                className="flex h-9 w-9 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100"
                aria-label="Mi cuenta"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="12" cy="8" r="4" />
                  <path d="M4 20c0-4 4-6 8-6s8 2 8 6" strokeLinecap="round" />
                </svg>
              </button>
              <div className="invisible absolute right-0 z-50 mt-1 w-52 rounded-xl border border-ink-100 bg-white p-2 opacity-0 shadow-soft transition-all group-hover:visible group-hover:opacity-100">
                <p className="truncate px-3 py-1.5 text-xs text-ink-400">{user?.email}</p>
                <Link to="/account" className="block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-blush-50 hover:text-blush-700">
                  Mi cuenta
                </Link>
                <Link to="/account/orders" className="block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-blush-50 hover:text-blush-700">
                  Mis pedidos
                </Link>
                <Link to="/wishlist" className="block rounded-lg px-3 py-2 text-sm text-ink-700 hover:bg-blush-50 hover:text-blush-700">
                  Lista de deseos
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    logout()
                    navigate('/')
                  }}
                  className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink-700 hover:bg-blush-50 hover:text-blush-700"
                >
                  Cerrar sesión
                </button>
              </div>
            </div>
          ) : (
            <Link to="/login" className="hidden text-sm font-medium text-ink-700 hover:text-blush-600 sm:block">
              Iniciar sesión
            </Link>
          )}

          <button
            type="button"
            onClick={openCart}
            className="relative flex h-9 w-9 items-center justify-center rounded-full text-ink-700 hover:bg-ink-100"
            aria-label="Ver carrito"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 6h15l-1.5 9h-12z" strokeLinejoin="round" />
              <path d="M6 6l-1-3H2" strokeLinecap="round" />
              <circle cx="9" cy="20" r="1.4" />
              <circle cx="17" cy="20" r="1.4" />
            </svg>
            {itemCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-blush-600 px-1 text-[10px] font-semibold text-white">
                {itemCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {menuOpen && (
        <div className="border-t border-ink-100 bg-cream px-4 py-3 lg:hidden">
          <form onSubmit={handleSearch} className="mb-3">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar productos..."
              className="input"
            />
          </form>
          <nav className="flex flex-col gap-2 text-sm font-medium text-ink-700">
            <Link to="/" onClick={() => setMenuOpen(false)}>
              Catálogo
            </Link>
            <Link to="/category/moda-femenina-vestidos" onClick={() => setMenuOpen(false)}>
              Vestidos
            </Link>
            <Link to="/category/belleza" onClick={() => setMenuOpen(false)}>
              Belleza
            </Link>
            <Link to="/category/accesorios-bolsos" onClick={() => setMenuOpen(false)}>
              Bolsos
            </Link>
            {!isAuthenticated && (
              <Link to="/login" onClick={() => setMenuOpen(false)}>
                Iniciar sesión
              </Link>
            )}
          </nav>
        </div>
      )}
    </header>
  )
}
