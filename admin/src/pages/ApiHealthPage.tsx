import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchApiLogs, triggerProductSync, triggerStockSync } from '@/api/admin';
import { useToast } from '@/context/ToastContext';
import { Badge, Button, EmptyState, ErrorBanner, PageHeader, Panel, Select, Spinner } from '@/components/ui';
import type { ApiLog, ApiLogStatus } from '@/types';

const POLL_INTERVAL_MS = 15_000;

const PROVIDERS = ['aliexpress', 'amazon', 'shein', 'ebay'];

function formatTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function ApiHealthPage() {
  const { push } = useToast();
  const [logs, setLogs] = useState<ApiLog[]>([]);
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState<ApiLogStatus | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [syncingProducts, setSyncingProducts] = useState(false);
  const [syncingStock, setSyncingStock] = useState(false);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setError(null);
    try {
      const data = await fetchApiLogs({
        provider: provider || undefined,
        log_status: status || undefined,
        limit: 100,
      });
      setLogs(data);
      setLastUpdated(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los registros');
    } finally {
      setLoading(false);
    }
  }, [provider, status]);

  useEffect(() => {
    load();
  }, [load]);

  const intervalRef = useRef<number | null>(null);
  useEffect(() => {
    if (!autoRefresh) {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = window.setInterval(() => load({ silent: true }), POLL_INTERVAL_MS);
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [autoRefresh, load]);

  const errorCount = logs.filter((l) => l.status === 'error').length;

  const handleSyncProducts = async () => {
    setSyncingProducts(true);
    try {
      const res = await triggerProductSync();
      push(res.message || 'Sincronización de catálogo en cola.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo lanzar la sincronización de catálogo', 'error');
    } finally {
      setSyncingProducts(false);
    }
  };

  const handleSyncStock = async () => {
    setSyncingStock(true);
    try {
      const res = await triggerStockSync();
      push(res.message || 'Sincronización de stock en cola.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo lanzar la sincronización de stock', 'error');
    } finally {
      setSyncingStock(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Estado de APIs"
        description="Registro en vivo de cada llamada a las APIs de proveedores (búsqueda, importación, stock, despacho)."
        actions={
          <>
            <label className="flex items-center gap-1.5 text-xs text-surface-500">
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-surface-300"
              />
              Actualizar cada 15 s
            </label>
            <Button size="sm" variant="secondary" onClick={() => load()} disabled={loading}>
              {loading && <Spinner className="h-3.5 w-3.5" />}
              Actualizar
            </Button>
          </>
        }
      />

      <Panel className="mb-4 flex flex-wrap items-center gap-3 p-4">
        <p className="text-xs font-medium text-surface-600">Sincronización manual</p>
        <Button size="sm" variant="secondary" onClick={handleSyncProducts} disabled={syncingProducts}>
          {syncingProducts && <Spinner className="h-3.5 w-3.5" />}
          Sincronizar catálogo ahora
        </Button>
        <Button size="sm" variant="secondary" onClick={handleSyncStock} disabled={syncingStock}>
          {syncingStock && <Spinner className="h-3.5 w-3.5" />}
          Sincronizar stock ahora
        </Button>
        <p className="text-xs text-surface-400">
          Lanza la tarea en segundo plano ahora, sin esperar a la ejecución programada.
        </p>
      </Panel>

      <Panel className="mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="w-44">
          <label className="mb-1 block text-xs font-medium text-surface-600">Proveedor</label>
          <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="">Todos los proveedores</option>
            {PROVIDERS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-40">
          <label className="mb-1 block text-xs font-medium text-surface-600">Estado</label>
          <Select value={status} onChange={(e) => setStatus(e.target.value as ApiLogStatus | '')}>
            <option value="">Todos los estados</option>
            <option value="success">Éxito</option>
            <option value="error">Error</option>
          </Select>
        </div>
        <div className="ml-auto flex items-center gap-3 text-xs text-surface-400">
          {errorCount > 0 && <Badge tone="error">{errorCount} error{errorCount === 1 ? '' : 's'}</Badge>}
          {lastUpdated && <span>Updated {lastUpdated.toLocaleTimeString()}</span>}
        </div>
      </Panel>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading && logs.length === 0 ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando registros…</span>
        </div>
      ) : logs.length === 0 ? (
        <EmptyState title="Sin registros" hint="Prueba a quitar los filtros o vuelve después de una sincronización." />
      ) : (
        <Panel className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface-50 text-left text-xs text-surface-500">
              <tr>
                <th className="px-4 py-2 font-medium">Hora</th>
                <th className="px-4 py-2 font-medium">Proveedor</th>
                <th className="px-4 py-2 font-medium">Acción</th>
                <th className="px-4 py-2 font-medium">Estado</th>
                <th className="px-4 py-2 font-medium">Mensaje</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-100">
              {logs.map((log) => {
                const isError = log.status === 'error';
                const isExpanded = expandedId === log.id;
                return (
                  <tr
                    key={log.id}
                    className={`cursor-pointer align-top ${isError ? 'bg-red-50/60 hover:bg-red-50' : 'hover:bg-surface-50'}`}
                    onClick={() => setExpandedId(isExpanded ? null : log.id)}
                  >
                    <td className="whitespace-nowrap px-4 py-2 text-xs text-surface-500">
                      {formatTimestamp(log.created_at)}
                    </td>
                    <td className="px-4 py-2 font-medium text-surface-800">{log.provider}</td>
                    <td className="px-4 py-2 text-surface-600">{log.action}</td>
                    <td className="px-4 py-2">
                      <Badge tone={isError ? 'error' : 'success'}>{log.status}</Badge>
                    </td>
                    <td className="px-4 py-2 text-surface-600">
                      <div className={isExpanded ? 'whitespace-pre-wrap break-words' : 'truncate max-w-md'}>
                        {log.message || '—'}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
