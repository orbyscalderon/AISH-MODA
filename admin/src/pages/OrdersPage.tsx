import { useEffect, useMemo, useState } from 'react';
import { fetchOrders, refundOrder, retryFulfillment, updateOrder } from '@/api/admin';
import { addressLines } from '@/lib/address';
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
import { ORDER_STATUS_LABEL } from '@/lib/statusLabels';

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

function paidTotal(order: Order): number {
  return Number(order.total_amount) + Number(order.tax_amount ?? 0);
}

function refundable(order: Order): number {
  return Math.max(paidTotal(order) - Number(order.refunded_amount ?? 0), 0);
}

/** Refunds need a captured payment - anything past `pending` that isn't already fully refunded. */
function canRefund(order: Order): boolean {
  return order.status !== 'pending' && refundable(order) > 0.004;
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
  const [statusFilter, setStatusFilter] = useState<OrderStatus | '' | 'returns'>('');
  const [selected, setSelected] = useState<Order | null>(null);
  const [draftStatus, setDraftStatus] = useState<OrderStatus>('pending');
  const [draftTracking, setDraftTracking] = useState('');
  const [saving, setSaving] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [refundRestock, setRefundRestock] = useState(false);
  const [refunding, setRefunding] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchOrders();
      setOrders(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los pedidos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(
    () =>
      statusFilter === 'returns'
        ? orders.filter((o) => o.return_requested_at)
        : statusFilter
          ? orders.filter((o) => o.status === statusFilter)
          : orders,
    [orders, statusFilter],
  );

  const openOrder = (order: Order) => {
    setSelected(order);
    setDraftStatus(order.status);
    setDraftTracking(order.tracking_number ?? '');
    setRefundAmount('');
    setRefundReason('');
    setRefundRestock(false);
  };

  const handleRefund = async () => {
    if (!selected) return;
    const amount = refundAmount.trim();
    const label = amount ? `$${amount}` : `el total restante ($${refundable(selected).toFixed(2)})`;
    if (!window.confirm(`¿Reembolsar ${label} al cliente con Stripe? No se puede deshacer.`)) return;
    setRefunding(true);
    try {
      const updated = await refundOrder(selected.id, {
        ...(amount ? { amount } : {}),
        ...(refundReason.trim() ? { reason: refundReason.trim() } : {}),
        restock: refundRestock,
      });
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      setSelected(updated);
      setRefundAmount('');
      push('Reembolso procesado.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo reembolsar', 'error');
    } finally {
      setRefunding(false);
    }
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
      push(`Pedido #${updated.id.slice(0, 8)} actualizado.`, 'success');
      closeModal();
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo actualizar el pedido', 'error');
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
      push('Despacho reintentado.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo reintentar el despacho', 'error');
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Pedidos"
        description="Todos los pedidos de la tienda."
        actions={
          <Button size="sm" variant="secondary" onClick={load} disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Actualizar
          </Button>
        }
      />

      <Panel className="mb-4 flex items-end gap-3 p-4">
        <div className="w-48">
          <label className="mb-1 block text-xs font-medium text-surface-600">Estado</label>
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as OrderStatus | '' | 'returns')}
          >
            <option value="">Todos los estados</option>
            <option value="returns">Devolución solicitada</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABEL[s]}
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
          <span className="text-sm">Cargando pedidos…</span>
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No se encontraron pedidos" hint="Prueba con otro filtro de estado." />
      ) : (
        <Panel className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-50 text-left text-xs text-surface-500">
              <tr>
                <th className="px-4 py-2 font-medium">Pedido</th>
                <th className="px-4 py-2 font-medium">Fecha</th>
                <th className="px-4 py-2 font-medium">Estado</th>
                <th className="px-4 py-2 font-medium">Pago</th>
                <th className="px-4 py-2 font-medium">Rastreo</th>
                <th className="px-4 py-2 font-medium text-right">Total</th>
                <th className="px-4 py-2 font-medium text-right">Artículos</th>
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
                  <td className="space-x-1 px-4 py-2">
                    <Badge tone={statusTone[order.status]}>{ORDER_STATUS_LABEL[order.status]}</Badge>
                    {order.return_requested_at && <Badge tone="warning">devolución</Badge>}
                    {Number(order.refunded_amount ?? 0) > 0 && <Badge tone="neutral">reembolsado</Badge>}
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
          title={`Pedido #${selected.id.slice(0, 8)}`}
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
                  Cancelar
                </Button>
                <Button onClick={handleSave} disabled={saving}>
                  {saving && <Spinner className="h-3.5 w-3.5" />}
                  Guardar cambios
                </Button>
              </div>
            </div>
          }
        >
          <div className="space-y-4">
            {selected.return_requested_at && (
              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
                <p className="font-medium">
                  Devolución solicitada el {formatDate(selected.return_requested_at)}
                </p>
                {selected.return_reason && <p className="mt-0.5 whitespace-pre-line">{selected.return_reason}</p>}
                <p className="mt-1 text-xs">
                  Responde al cliente con las instrucciones y, cuando recibas el artículo, reembolsa abajo.
                </p>
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-surface-400">{selected.user_id ? 'Cliente (id de usuario)' : 'Cliente (invitado)'}</p>
                <p className="font-mono text-xs text-surface-700">
                  {selected.user_id || selected.guest_email || '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-surface-400">Fecha</p>
                <p className="text-surface-700">{formatDate(selected.created_at)}</p>
              </div>
              <div>
                <p className="text-xs text-surface-400">Método de pago</p>
                <p className="text-surface-700">{selected.payment_method || '—'}</p>
              </div>
              <div>
                <p className="text-xs text-surface-400">Total</p>
                <p className="font-medium text-surface-800">{formatMoney(selected.total_amount)}</p>
                {Number(selected.discount_amount ?? 0) > 0 && (
                  <p className="text-xs text-surface-500">
                    Descuento {selected.coupon_code ? `(${selected.coupon_code}) ` : ''}−
                    {formatMoney(selected.discount_amount ?? 0)}
                  </p>
                )}
                {Number(selected.tax_amount ?? 0) > 0 && (
                  <p className="text-xs text-surface-500">+ impuestos {formatMoney(selected.tax_amount ?? 0)}</p>
                )}
                {Number(selected.refunded_amount ?? 0) > 0 && (
                  <p className="text-xs font-medium text-red-600">
                    Reembolsado {formatMoney(selected.refunded_amount ?? 0)}
                  </p>
                )}
              </div>
              {selected.shipping_address && (
                <div className="col-span-2">
                  <p className="text-xs text-surface-400">Enviar a</p>
                  <p className="text-surface-700">{addressLines(selected.shipping_address).join(' · ')}</p>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-surface-100 pt-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Estado</label>
                <Select value={draftStatus} onChange={(e) => setDraftStatus(e.target.value as OrderStatus)}>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {ORDER_STATUS_LABEL[s]}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  Número de rastreo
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
                    <th className="pb-1 font-medium text-right">Cant.</th>
                    <th className="pb-1 font-medium text-right">Precio unitario</th>
                    <th className="pb-1 font-medium text-right">Subtotal</th>
                    <th className="pb-1 font-medium text-right">Despacho</th>
                    <th className="pb-1 font-medium text-right">Compra</th>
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
                      <td className="py-1.5 text-right">
                        {item.purchased_at ? (
                          <span title={item.supplier_order_id ?? undefined}>
                            <Badge tone="success">Comprado</Badge>
                            {item.supplier_order_id && (
                              <span className="ml-1 font-mono text-surface-500">{item.supplier_order_id}</span>
                            )}
                          </span>
                        ) : (
                          <Badge tone="warning">Por comprar</Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {canRefund(selected) && (
              <div className="border-t border-surface-100 pt-4">
                <p className="mb-2 text-xs font-medium text-surface-600">
                  Reembolso (disponible: {formatMoney(refundable(selected))})
                </p>
                <div className="grid grid-cols-3 gap-3">
                  <Input
                    aria-label="Monto a reembolsar"
                    inputMode="decimal"
                    placeholder={`Total: ${refundable(selected).toFixed(2)}`}
                    value={refundAmount}
                    onChange={(e) => setRefundAmount(e.target.value)}
                  />
                  <div className="col-span-2">
                    <Input
                      aria-label="Motivo del reembolso"
                      placeholder="Motivo (interno, opcional)"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                    />
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-xs text-surface-600">
                    <input
                      type="checkbox"
                      checked={refundRestock}
                      onChange={(e) => setRefundRestock(e.target.checked)}
                    />
                    Devolver las unidades al stock
                  </label>
                  <Button variant="danger" size="sm" onClick={handleRefund} disabled={refunding}>
                    {refunding && <Spinner className="h-3.5 w-3.5" />}
                    {refundAmount.trim() ? 'Reembolsar monto' : 'Reembolsar todo'}
                  </Button>
                </div>
                <p className="mt-1 text-xxs text-surface-400">
                  Deja el monto vacío para reembolsar todo. Un reembolso total de un pedido no enviado lo cancela.
                </p>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
