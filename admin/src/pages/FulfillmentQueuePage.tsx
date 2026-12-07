import { useEffect, useMemo, useState } from 'react';
import { fetchFulfillmentQueue, markItemPurchased } from '@/api/admin';
import { useToast } from '@/context/ToastContext';
import { Badge, Button, EmptyState, ErrorBanner, Input, PageHeader, Panel, Spinner } from '@/components/ui';
import { addressLines } from '@/lib/address';
import type { FulfillmentQueueItem, ShippingAddress } from '@/types';

const SOURCE_LABELS: Record<string, string> = {
  shein: 'Shein',
  aliexpress: 'AliExpress',
  amazon: 'Amazon',
  ebay: 'eBay',
  manual: 'Propio',
};

function formatMoney(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return `$${Number.isFinite(n) ? n.toFixed(2) : '0.00'}`;
}

function hoursSince(iso: string): number {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
}

interface OrderGroup {
  orderId: string;
  createdAt: string;
  address: Partial<ShippingAddress>;
  items: FulfillmentQueueItem[];
}

export function FulfillmentQueuePage() {
  const { push } = useToast();
  const [items, setItems] = useState<FulfillmentQueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [supplierRefs, setSupplierRefs] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await fetchFulfillmentQueue());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la cola');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const groups = useMemo<OrderGroup[]>(() => {
    const byOrder = new Map<string, OrderGroup>();
    for (const item of items) {
      const group = byOrder.get(item.order_id) ?? {
        orderId: item.order_id,
        createdAt: item.order_created_at,
        address: item.shipping_address,
        items: [],
      };
      group.items.push(item);
      byOrder.set(item.order_id, group);
    }
    return Array.from(byOrder.values());
  }, [items]);

  const copyAddress = async (address: Partial<ShippingAddress>) => {
    try {
      await navigator.clipboard.writeText(addressLines(address).join('\n'));
      push('Dirección copiada.', 'success');
    } catch {
      push('No se pudo copiar; selecciónala a mano.', 'error');
    }
  };

  const handleMarkPurchased = async (item: FulfillmentQueueItem) => {
    setSavingId(item.order_item_id);
    try {
      await markItemPurchased(item.order_item_id, supplierRefs[item.order_item_id]?.trim() || undefined);
      setItems((prev) => prev.filter((i) => i.order_item_id !== item.order_item_id));
      push(`"${item.product_title}" marcado como comprado.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo marcar como comprado', 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Compras pendientes"
        description="Pedidos pagados cuyos artículos todavía hay que comprar al proveedor. Cómpralo, pega el número de pedido del proveedor y márcalo como comprado."
        actions={
          <Button size="sm" variant="secondary" onClick={load} disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Actualizar
          </Button>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-10 text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando…</span>
        </div>
      ) : groups.length === 0 ? (
        <EmptyState title="Todo al día" hint="No hay artículos pendientes de comprar." />
      ) : (
        <div className="space-y-4">
          <p className="text-xs text-surface-500">
            {items.length} artículo{items.length === 1 ? '' : 's'} en {groups.length} pedido
            {groups.length === 1 ? '' : 's'}
          </p>
          {groups.map((group) => {
            const age = hoursSince(group.createdAt);
            return (
              <Panel key={group.orderId} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <p className="font-mono text-xs text-surface-700">Pedido #{group.orderId.slice(0, 8)}</p>
                    <p className="mt-0.5 text-xs text-surface-500">
                      Pagado hace {age < 24 ? `${age} h` : `${Math.floor(age / 24)} d`}{' '}
                      {age >= 48 && <Badge tone="error">Atrasado</Badge>}
                    </p>
                  </div>
                  <div className="min-w-[220px] rounded-md bg-surface-50 p-3 text-xs text-surface-700">
                    <p className="mb-1 font-medium text-surface-500">Enviar a</p>
                    {addressLines(group.address).map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    <Button size="sm" variant="ghost" className="mt-1 -ml-2" onClick={() => copyAddress(group.address)}>
                      Copiar dirección
                    </Button>
                  </div>
                </div>

                <div className="mt-3 divide-y divide-surface-100 border-t border-surface-100">
                  {group.items.map((item) => (
                    <div key={item.order_item_id} className="flex flex-wrap items-center gap-3 py-3">
                      {item.image_url ? (
                        <img src={item.image_url} alt="" className="h-14 w-14 rounded object-cover" />
                      ) : (
                        <div className="h-14 w-14 rounded bg-surface-100" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-surface-800">{item.product_title}</p>
                        <p className="text-xs text-surface-500">
                          {item.variant_label} · Cant. {item.quantity} · Costo {formatMoney(item.cost_price)} · Venta{' '}
                          {formatMoney(item.unit_price)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <Badge tone="info">{SOURCE_LABELS[item.source] ?? item.source}</Badge>
                          {item.dispatch_failed && <Badge tone="warning">Falló la compra automática</Badge>}
                          {item.supplier_url && (
                            <a
                              href={item.supplier_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-medium text-accent-600 hover:underline"
                            >
                              Abrir en {SOURCE_LABELS[item.source] ?? 'proveedor'} ↗
                            </a>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="w-44">
                          <Input
                            aria-label={`Número de pedido del proveedor para ${item.product_title}`}
                            placeholder="N.º pedido proveedor"
                            value={supplierRefs[item.order_item_id] ?? ''}
                            onChange={(e) =>
                              setSupplierRefs((prev) => ({ ...prev, [item.order_item_id]: e.target.value }))
                            }
                          />
                        </div>
                        <Button
                          size="sm"
                          onClick={() => handleMarkPurchased(item)}
                          disabled={savingId === item.order_item_id}
                        >
                          {savingId === item.order_item_id && <Spinner className="h-3.5 w-3.5" />}
                          Marcar comprado
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
