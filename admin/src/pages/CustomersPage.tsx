import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { fetchCustomerOrders, fetchCustomers, updateCustomer } from '@/api/admin';
import { useToast } from '@/context/ToastContext';
import { Modal } from '@/components/Modal';
import { Badge, Button, EmptyState, ErrorBanner, Input, PageHeader, Panel, Spinner } from '@/components/ui';
import type { Customer, Order } from '@/types';

function formatMoney(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return `$${Number.isFinite(n) ? n.toFixed(2) : '0.00'}`;
}

export function CustomersPage() {
  const { push } = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Customer | null>(null);
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [toggling, setToggling] = useState(false);

  const load = async (q = query) => {
    setLoading(true);
    setError(null);
    try {
      setCustomers(await fetchCustomers(q.trim() || undefined));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los clientes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    load();
  };

  const openCustomer = async (customer: Customer) => {
    setSelected(customer);
    setOrders(null);
    try {
      setOrders(await fetchCustomerOrders(customer.id));
    } catch {
      setOrders([]);
    }
  };

  const toggleActive = async () => {
    if (!selected) return;
    setToggling(true);
    try {
      const updated = await updateCustomer(selected.id, { is_active: !selected.is_active });
      setCustomers((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      setSelected(updated);
      push(updated.is_active ? 'Cliente reactivado.' : 'Cliente bloqueado: ya no puede iniciar sesión.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo actualizar', 'error');
    } finally {
      setToggling(false);
    }
  };

  return (
    <div>
      <PageHeader title="Clientes" description="Cuentas registradas, cuánto han comprado y bloqueo de cuentas." />

      <Panel className="mb-4 p-4">
        <form onSubmit={handleSearch} className="flex items-end gap-3">
          <div className="flex-1">
            <label className="mb-1 block text-xs font-medium text-surface-600">Buscar por correo o nombre</label>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ana@ejemplo.com" />
          </div>
          <Button type="submit" disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Buscar
          </Button>
        </form>
      </Panel>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading && customers.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-10 text-surface-500">
          <Spinner className="h-5 w-5" />
        </div>
      ) : customers.length === 0 ? (
        <EmptyState title="Sin clientes" hint="Ninguna cuenta coincide con la búsqueda." />
      ) : (
        <Panel className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-50 text-left text-xs text-surface-500">
              <tr>
                <th className="px-4 py-2 font-medium">Cliente</th>
                <th className="px-4 py-2 font-medium">Alta</th>
                <th className="px-4 py-2 font-medium">Estado</th>
                <th className="px-4 py-2 text-right font-medium">Pedidos</th>
                <th className="px-4 py-2 text-right font-medium">Gastado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-100">
              {customers.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-surface-50" onClick={() => openCustomer(c)}>
                  <td className="px-4 py-2">
                    <p className="font-medium text-surface-800">{c.full_name || '—'}</p>
                    <p className="text-xs text-surface-500">{c.email}</p>
                  </td>
                  <td className="px-4 py-2 text-xs text-surface-500">{new Date(c.created_at).toLocaleDateString()}</td>
                  <td className="space-x-1 px-4 py-2">
                    {c.is_admin && <Badge tone="info">admin</Badge>}
                    {!c.is_active && <Badge tone="error">bloqueado</Badge>}
                    {c.is_active && !c.is_verified && <Badge tone="warning">sin verificar</Badge>}
                    {c.is_active && c.is_verified && !c.is_admin && <Badge tone="success">activo</Badge>}
                  </td>
                  <td className="px-4 py-2 text-right text-surface-700">{c.order_count}</td>
                  <td className="px-4 py-2 text-right font-medium text-surface-800">{formatMoney(c.total_spent)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {selected && (
        <Modal
          title={selected.full_name || selected.email}
          onClose={() => setSelected(null)}
          footer={
            <div className="flex justify-end gap-2">
              {!selected.is_admin && (
                <Button variant={selected.is_active ? 'danger' : 'secondary'} onClick={toggleActive} disabled={toggling}>
                  {toggling && <Spinner className="h-3.5 w-3.5" />}
                  {selected.is_active ? 'Bloquear cuenta' : 'Reactivar cuenta'}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Cerrar
              </Button>
            </div>
          }
        >
          <p className="text-sm text-surface-600">{selected.email}</p>
          <p className="mt-1 text-xs text-surface-500">
            {selected.order_count} pedido(s) confirmados · {formatMoney(selected.total_spent)} en total
          </p>
          <div className="mt-4 border-t border-surface-100 pt-4">
            <p className="mb-2 text-xs font-medium text-surface-600">Historial de pedidos</p>
            {orders === null ? (
              <Spinner />
            ) : orders.length === 0 ? (
              <p className="text-xs text-surface-400">Sin pedidos.</p>
            ) : (
              <table className="w-full text-xs">
                <tbody className="divide-y divide-surface-100">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-1.5 font-mono text-surface-600">#{o.id.slice(0, 8)}</td>
                      <td className="py-1.5 text-surface-500">{new Date(o.created_at).toLocaleDateString()}</td>
                      <td className="py-1.5">
                        <Badge>{o.status}</Badge>
                      </td>
                      <td className="py-1.5 text-right font-medium text-surface-800">{formatMoney(o.total_amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
