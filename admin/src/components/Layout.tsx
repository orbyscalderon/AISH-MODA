import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';

const navItems = [
  { to: '/', label: 'Product Importer', icon: '📥', end: true },
  { to: '/dashboard', label: 'Dashboard', icon: '📊' },
  { to: '/products', label: 'Products', icon: '🏷️' },
  { to: '/categories', label: 'Categories', icon: '🗂️' },
  { to: '/pricing', label: 'Pricing Rules', icon: '💲' },
  { to: '/coupons', label: 'Coupons', icon: '🎟️' },
  { to: '/api-health', label: 'API Health', icon: '📡' },
  { to: '/orders', label: 'Orders', icon: '📦' },
  { to: '/credentials', label: 'Credentials', icon: '🔑' },
  { to: '/audit-log', label: 'Audit Log', icon: '📝' },
  { to: '/security', label: 'Seguridad', icon: '🔐' },
];

export function Layout() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen bg-surface-50">
      <aside className="flex w-60 shrink-0 flex-col border-r border-surface-200 bg-white">
        <div className="flex h-14 items-center gap-2 border-b border-surface-200 px-4">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-accent-500 text-sm font-bold text-white">
            A
          </div>
          <div className="leading-tight">
            <p className="text-sm font-semibold text-surface-900">Tienda Abelina</p>
            <p className="text-xxs uppercase tracking-wide text-surface-400">Admin backoffice</p>
          </div>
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
            Sign out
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
