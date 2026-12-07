import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { AishWordmark } from './AishLogo';

const navItems = [
  { to: '/', label: 'Importar productos', icon: '📥', end: true },
  { to: '/dashboard', label: 'Resumen', icon: '📊' },
  { to: '/products', label: 'Productos', icon: '🏷️' },
  { to: '/categories', label: 'Categorías', icon: '🗂️' },
  { to: '/pricing', label: 'Márgenes de precio', icon: '💲' },
  { to: '/coupons', label: 'Cupones', icon: '🎟️' },
  { to: '/api-health', label: 'Estado de APIs', icon: '📡' },
  { to: '/fulfillment', label: 'Compras pendientes', icon: '🛒' },
  { to: '/orders', label: 'Pedidos', icon: '📦' },
  { to: '/customers', label: 'Clientes', icon: '👥' },
  { to: '/reviews', label: 'Reseñas', icon: '⭐' },
  { to: '/newsletter', label: 'Boletín', icon: '✉️' },
  { to: '/credentials', label: 'Credenciales', icon: '🔑' },
  { to: '/audit-log', label: 'Bitácora', icon: '📝' },
  { to: '/security', label: 'Seguridad', icon: '🔐' },
];

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen bg-surface-50">
      <aside className="flex w-60 shrink-0 flex-col border-r border-surface-200 bg-white">
        <div className="flex h-14 flex-col items-start justify-center gap-0.5 border-b border-surface-200 px-4">
          <AishWordmark className="h-7 w-auto" />
          <p className="text-xxs uppercase tracking-wide text-surface-400">Panel de administración</p>
        </div>

        <nav className="flex-1 space-y-0.5 px-2 py-3">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-accent-50 text-accent-700'
                    : 'text-surface-600 hover:bg-surface-100 hover:text-surface-900'
                }`
              }
            >
              <span aria-hidden="true">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-surface-200 p-3">
          <div className="mb-2 truncate px-1 text-xs text-surface-500" title={user?.email}>
            {user?.full_name || user?.email}
          </div>
          <button
            onClick={logout}
            className="w-full rounded-md px-3 py-2 text-left text-sm font-medium text-surface-600 hover:bg-surface-100 hover:text-surface-900"
          >
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-6 py-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
