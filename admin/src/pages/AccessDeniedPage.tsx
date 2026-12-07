import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui';

export function AccessDeniedPage() {
  const { user, logout } = useAuth();

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-50 px-4">
      <div className="max-w-sm rounded-lg border border-surface-200 bg-white p-8 text-center shadow-panel">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-2xl">
          🚫
        </div>
        <h1 className="text-lg font-semibold text-surface-900">Acceso denegado</h1>
        <p className="mt-2 text-sm text-surface-500">
          {user?.email ? `${user.email} inició sesión` : 'Esta cuenta inició sesión'}, pero no tiene permisos de
          administrador. Este panel es solo para el personal de la tienda.
        </p>
        <Button variant="secondary" className="mt-6 w-full" onClick={logout}>
          Cerrar sesión
        </Button>
      </div>
    </div>
  );
}
