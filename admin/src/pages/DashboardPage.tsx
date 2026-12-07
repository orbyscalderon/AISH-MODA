import { useCallback, useEffect, useState } from 'react';
import { fetchDashboardSummary } from '@/api/admin';
import { EmptyState, ErrorBanner, PageHeader, Panel, Select, Spinner } from '@/components/ui';
import type { DashboardSummary, RevenueByDay } from '@/types';

const DAY_OPTIONS = [7, 30, 90];

function formatMoney(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return `$${Number.isFinite(n) ? n.toFixed(2) : '0.00'}`;
}

function formatShortDate(iso: string): string {
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Panel className="p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-surface-400">{label}</p>
      <p className="mt-1.5 text-2xl font-semibold text-surface-900">{value}</p>
    </Panel>
  );
}

function RevenueChart({ data }: { data: RevenueByDay[] }) {
  const max = Math.max(1, ...data.map((d) => Number(d.revenue)));
  return (
    <div className="flex h-40 items-end gap-1 overflow-x-auto pb-1">
      {data.map((d) => {
        const height = Math.max(3, Math.round((Number(d.revenue) / max) * 150));
        return (
          <div
            key={d.date}
            className="flex min-w-[8px] flex-1 flex-col items-center justify-end"
            title={`${d.date}: ${formatMoney(d.revenue)} · ${d.order_count} order${d.order_count === 1 ? '' : 's'}`}
          >
            <div
              className="w-full rounded-t bg-accent-400 transition-colors hover:bg-accent-500"
              style={{ height: `${height}px` }}
            />
          </div>
        );
      })}
    </div>
  );
}

export function DashboardPage() {
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchDashboardSummary(days);
      setSummary(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el resumen');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Resumen"
        description="Rendimiento de ventas de la tienda."
        actions={
          <div className="w-36">
            <Select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {DAY_OPTIONS.map((d) => (
                <option key={d} value={d}>
                  Last {d} days
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading && !summary ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando resumen…</span>
        </div>
      ) : !summary ? (
        <EmptyState title="Sin datos" />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatTile label="Ingresos totales" value={formatMoney(summary.total_revenue)} />
            <StatTile label="Pedidos totales" value={String(summary.total_orders)} />
            <StatTile label="Ticket promedio" value={formatMoney(summary.average_order_value)} />
          </div>

          <Panel className="p-5">
            <h2 className="mb-3 text-sm font-semibold text-surface-800">Ingresos por día</h2>
            {summary.revenue_by_day.length === 0 ? (
              <EmptyState title="Sin ingresos en este periodo" />
            ) : (
              <>
                <RevenueChart data={summary.revenue_by_day} />
                <div className="mt-4 max-h-56 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-white text-left text-surface-400">
                      <tr>
                        <th className="py-1.5 font-medium">Fecha</th>
                        <th className="py-1.5 font-medium text-right">Pedidos</th>
                        <th className="py-1.5 font-medium text-right">Ingresos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-surface-100">
                      {[...summary.revenue_by_day].reverse().map((d) => (
                        <tr key={d.date}>
                          <td className="py-1.5 text-surface-600">{formatShortDate(d.date)}</td>
                          <td className="py-1.5 text-right text-surface-600">{d.order_count}</td>
                          <td className="py-1.5 text-right font-medium text-surface-800">
                            {formatMoney(d.revenue)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </Panel>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Panel className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-surface-800">Productos más vendidos</h2>
              {summary.top_products.length === 0 ? (
                <EmptyState title="Sin ventas de productos en este periodo" />
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-surface-400">
                    <tr>
                      <th className="py-1.5 font-medium">#</th>
                      <th className="py-1.5 font-medium">Producto</th>
                      <th className="py-1.5 font-medium text-right">Unidades</th>
                      <th className="py-1.5 font-medium text-right">Ingresos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-100">
                    {summary.top_products.slice(0, 10).map((p, idx) => (
                      <tr key={p.product_id}>
                        <td className="py-1.5 text-surface-400">{idx + 1}</td>
                        <td className="py-1.5 text-surface-700">{p.title}</td>
                        <td className="py-1.5 text-right text-surface-600">{p.units_sold}</td>
                        <td className="py-1.5 text-right font-medium text-surface-800">
                          {formatMoney(p.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>

            <Panel className="p-5">
              <h2 className="mb-3 text-sm font-semibold text-surface-800">Ingresos por categoría</h2>
              {summary.revenue_by_category.length === 0 ? (
                <EmptyState title="Sin ventas por categoría en este periodo" />
              ) : (
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-surface-400">
                    <tr>
                      <th className="py-1.5 font-medium">Categoría</th>
                      <th className="py-1.5 font-medium text-right">Ingresos</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-100">
                    {summary.revenue_by_category.map((c) => (
                      <tr key={c.category}>
                        <td className="py-1.5 text-surface-700">{c.category}</td>
                        <td className="py-1.5 text-right font-medium text-surface-800">
                          {formatMoney(c.revenue)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
