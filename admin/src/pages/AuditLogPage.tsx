import { useCallback, useEffect, useState } from 'react';
import { fetchAuditLogs } from '@/api/admin';
import { Button, EmptyState, ErrorBanner, Input, PageHeader, Panel, Select, Spinner } from '@/components/ui';
import type { AuditLog } from '@/types';

const KNOWN_ACTIONS = [
  'product.update',
  'variant.update',
  'pricing_rule.upsert',
  'pricing_rule.delete',
  'category.create',
  'category.update',
  'category.delete',
  'credentials.upsert',
  'credentials.delete',
  'order.update',
  'order.retry_fulfillment',
  'coupon.create',
  'coupon.update',
  'coupon.delete',
];

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [action, setAction] = useState('');
  const [adminId, setAdminId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAuditLogs({
        action: action || undefined,
        admin_id: adminId.trim() || undefined,
        limit: 100,
      });
      setLogs(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la bitácora');
    } finally {
      setLoading(false);
    }
  }, [action, adminId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Bitácora"
        description="Historial de acciones de los administradores."
        actions={
          <Button size="sm" variant="secondary" onClick={load} disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Actualizar
          </Button>
        }
      />

      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="w-56">
          <label className="mb-1 block text-xs font-medium text-surface-600">Acción</label>
          <Select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">Todas las acciones</option>
            {KNOWN_ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-56">
          <label className="mb-1 block text-xs font-medium text-surface-600">Admin ID</label>
          <Input
            value={adminId}
            onChange={(e) => setAdminId(e.target.value)}
            placeholder="Filtrar por UUID del administrador"
          />
        </div>
        <p className="ml-auto text-xs text-surface-400">{logs.length} entries</p>
      </Panel>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading && logs.length === 0 ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando bitácora…</span>
        </div>
      ) : logs.length === 0 ? (
        <EmptyState title="Sin entradas en la bitácora" hint="Prueba a quitar los filtros." />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left text-xs text-surface-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Hora</th>
                  <th className="px-4 py-2 font-medium">Administrador</th>
                  <th className="px-4 py-2 font-medium">Acción</th>
                  <th className="px-4 py-2 font-medium">Entidad</th>
                  <th className="px-4 py-2 font-medium">Detalles</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {logs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  return (
                    <tr
                      key={log.id}
                      className="cursor-pointer align-top hover:bg-surface-50"
                      onClick={() => setExpandedId(isExpanded ? null : log.id)}
                    >
                      <td className="whitespace-nowrap px-4 py-2 text-xs text-surface-500">
                        {formatTimestamp(log.created_at)}
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-surface-600">
                        {log.admin_id.slice(0, 8)}
                      </td>
                      <td className="px-4 py-2 font-medium text-surface-800">{log.action}</td>
                      <td className="px-4 py-2 text-xs text-surface-600">
                        {log.entity_type}
                        <span className="ml-1 font-mono text-surface-400">
                          {log.entity_id.slice(0, 8)}
                        </span>
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-surface-600">
                        <div className={isExpanded ? 'whitespace-pre-wrap break-words' : 'truncate max-w-md'}>
                          {log.details ? JSON.stringify(log.details) : '—'}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
