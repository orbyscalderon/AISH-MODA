import { useEffect, useMemo, useState } from 'react';
import { fetchOrders, retryFulfillment, updateOrder } from '@/api/admin';
import { useToast } from '@/context/ToastContext';
import { Modal } from '@/components/Modal';
import {
  Badge,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  PageHeader,
  Panel,
  Select,
  Spinner,
} from '@/components/ui';
import type { Order, OrderStatus } from '@/types';

const STATUSES: OrderStatus[] = ['pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled'];

const statusTone: Record<OrderStatus, 'neutral' | 'success' | 'error' | 'warning' | 'info'> = {
  pending: 'neutral',
  paid: 'info',
  processing: 'warning',
  shipped: 'info',
  delivered: 'success',
  cancelled: 'error',
};

/** total_amount/unit_price are Decimal, serialized as strings by the backend
 * to preserve precision - accept both so a raw field and an already-computed
 * number (e.g. unit_price * quantity) format the same way. */
function formatMoney(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return `$${Number.isFinite(n) ? n.toFixed(2) : '0.00'}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

/** Retry is only meaningful while the order is still being fulfilled and something is left to dispatch. */
function canRetryFulfillment(order: Order): boolean {
  return (
    (order.status === 'paid' || order.status === 'processing') &&
    order.items.some((item) => !item.fulfillment_dispatched)
  );
}

export function OrdersPage() {
  const { push } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | ''>('');
  const [selected, setSelected] = useState<Order | null>(null);
  const [draftStatus, setDraftStatus] = useState<OrderStatus>('pending');
  const [draftTracking, setDraftTracking] = useState('');
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOrders();
      setOrders(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(
    () => (statusFilter ? orders.filter((o) => o.status === statusFilter) : orders),
    [orders, statusFilter],
  );

  const openOrder = (order: Order) => {
    setSelected(order);
    setDraftStatus(order.status);
    setDraftTracking(order.tracking_number ?? '');
  };

  const closeModal = () => setSelected(null);

  const handleSave = async () => {
    if (!selected) return;
    const patch: { status?: OrderStatus; tracking_number?: string } = {};
    if (draftStatus !== selected.status) patch.status = draftStatus;
    const normalizedTracking = draftTracking.trim();
    if (normalizedTracking !== (selected.tracking_number ?? '')) {
      patch.tracking_number = normalizedTracking;
    }
    if (Object.keys(patch).length === 0) {
      closeModal();
      return;
    }
    setSaving(true);
    try {
      const updated = await updateOrder(selected.id, patch);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      push(`Order #${updated.id.slice(0, 8)} updated.`, 'success');
      closeModal();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to update order', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRetryFulfillment = async () => {
    if (!selected) return;
    setRetrying(true);
    try {
      const updated = await retryFulfillment(selected.id);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setSelected(updated);
      push('Fulfillment retried.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to retry fulfillment', 'error');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Orders"
        description="All customer orders across the store."
        actions={
          <Button size="sm" variant="secondary" onClick={load} disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Refresh
          </Button>
        }
      />

      <Panel className="mb-4 flex items-end gap-3 p-4">
        <div className="w-48">
          <label className="mb-1 block text-xs font-medium text-surface-600">Status</label>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as OrderStatus | '')}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </div>
        <p className="ml-auto text-xs text-surface-400">
          {filtered.length} of {orders.length} order{orders.length === 1 ? '' : 's'}
        </p>
      </Panel>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading && orders.length === 0 ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Loading orders…</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No orders found" hint="Try a different status filter." />
      ) : (
        <Panel className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-50 text-left text-xs text-surface-500">
              <tr>
                <th className="px-4 py-2 font-medium">Order</th>
                <th className="px-4 py-2 font-medium">Placed</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Payment</th>
                <th className="px-4 py-2 font-medium">Tracking</th>
                <th className="px-4 py-2 font-medium text-right">Total</th>
                <th className="px-4 py-2 font-medium text-right">Items</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-100">
              {filtered.map((order) => (
                <tr
                  key={order.id}
                  className="cursor-pointer hover:bg-surface-50"
                  onClick={() => openOrder(order)}
                >
                  <td className="px-4 py-2 font-mono text-xs text-surface-700">
                    #{order.id.slice(0, 8)}
                  </td>
                  <td className="px-4 py-2 text-xs text-surface-500">{formatDate(order.created_at)}</td>
                  <td className="px-4 py-2">
                    <Badge tone={statusTone[order.status]}>{order.status}</Badge>
                  </td>
                  <td className="px-4 py-2 text-surface-600">{order.payment_method || '—'}</td>
                  <td className="px-4 py-2 text-surface-600">{order.tracking_number || '—'}</td>
                  <td className="px-4 py-2 text-right font-medium text-surface-800">
                    {formatMoney(order.total_amount)}
                  </td>
                  <td className="px-4 py-2 text-right text-surface-500">{order.items.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}

      {selected && (
        <Modal
          title={`Order #${selected.id.slice(0, 8)}`}
          onClose={closeModal}
          footer={
            <div className="flex items-center justify-between gap-2">
              <div>
                {canRetryFulfillment(selected) && (
                  <Button
                    variant="secondary"
                    onClick={handleRetryFulfillment}
                    disabled={retrying || saving}
                  >
                    {retrying && <Spinner className="h-3.5 w-3.5" />}
                    Reintentar despacho
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={closeModal} disabled={saving}>
                  Cancel
                </Button>
                <Button onClick={handleSave} disabled={saving}>
                  {saving && <Spinner className="h-3.5 w-3.5" />}
                  Save changes
                </Button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-surface-400">{selected.user_id ? 'Customer (user id)' : 'Customer (guest)'}</p>
                <p className="font-mono text-xs text-surface-700">
                  {selected.user_id || selected.guest_email || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-surface-400">Placed</p>
                <p className="text-surface-700">{formatDate(selected.created_at)}</p>
              </div>
              <div>
                <p className="text-xs text-surface-400">Payment method</p>
                <p className="text-surface-700">{selected.payment_method || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-surface-400">Total</p>
                <p className="font-medium text-surface-800">{formatMoney(selected.total_amount)}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-surface-100 pt-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Status</label>
                <Select value={draftStatus} onChange={(e) => setDraftStatus(e.target.value as OrderStatus)}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  Tracking number
                </label>
                <Input
                  value={draftTracking}
                  onChange={(e) => setDraftTracking(e.target.value)}
                  placeholder="e.g. 1Z999AA10123456784"
                />
              </div>
            </div>

            <div className="border-t border-surface-100 pt-4">
              <p className="mb-2 text-xs font-medium text-surface-600">
                Items ({selected.items.length})
              </p>
              <table className="w-full text-xs">
                <thead className="text-left text-surface-400">
                  <tr>
                    <th className="pb-1 font-medium">Variant ID</th>
                    <th className="pb-1 font-medium text-right">Qty</th>
                    <th className="pb-1 font-medium text-right">Unit price</th>
                    <th className="pb-1 font-medium text-right">Subtotal</th>
                    <th className="pb-1 font-medium text-right">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-100">
                  {selected.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-1.5 font-mono text-surface-600">{item.variant_id.slice(0, 8)}</td>
                      <td className="py-1.5 text-right text-surface-600">{item.quantity}</td>
                      <td className="py-1.5 text-right text-surface-600">{formatMoney(item.unit_price)}</td>
                      <td className="py-1.5 text-right font-medium text-surface-800">
                        {formatMoney(Number(item.unit_price) * item.quantity)}
                      </td>
                      <td className="py-1.5 text-right">
                        <Badge tone={item.fulfillment_dispatched ? 'success' : 'warning'}>
                          {item.fulfillment_dispatched ? 'Despachado' : 'Pendiente'}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
