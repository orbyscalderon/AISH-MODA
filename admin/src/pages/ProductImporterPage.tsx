import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { importProduct, searchProducts } from '@/api/admin';
import { ApiRequestError } from '@/api/client';
import { useToast } from '@/context/ToastContext';
import { Badge, Button, EmptyState, ErrorBanner, Input, PageHeader, Panel, Select, Spinner } from '@/components/ui';
import type { ProductOut, ProductSource, SearchResult, Source } from '@/types';

const SOURCES: { value: Source; label: string }[] = [
  { value: 'aliexpress', label: 'AliExpress' },
  { value: 'amazon', label: 'Amazon' },
  { value: 'shein', label: 'Shein' },
  { value: 'ebay', label: 'eBay' },
];

const RECENT_IMPORTS_KEY = 'aish_admin_recent_imports';
const MAX_RECENT = 20;

interface RecentImport {
  id: string;
  title: string;
  source: ProductSource;
  external_id: string;
  image_url: string | null;
  variantCount: number;
  importedAt: string;
}

function loadRecentImports(): RecentImport[] {
  try {
    const raw = localStorage.getItem(RECENT_IMPORTS_KEY);
    return raw ? (JSON.parse(raw) as RecentImport[]) : [];
  } catch {
    return [];
  }
}

function saveRecentImports(items: RecentImport[]) {
  try {
    localStorage.setItem(RECENT_IMPORTS_KEY, JSON.stringify(items.slice(0, MAX_RECENT)));
  } catch {
    // ignore storage errors (e.g. private mode quota)
  }
}

function formatPrice(price: number | null): string {
  if (price === null || Number.isNaN(price)) return '—';
  return `$${price.toFixed(2)}`;
}

export function ProductImporterPage() {
  const { push } = useToast();
  const [source, setSource] = useState<Source>('aliexpress');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [importedIds, setImportedIds] = useState<Set<string>>(new Set());
  const [recentImports, setRecentImports] = useState<RecentImport[]>([]);

  useEffect(() => {
    setRecentImports(loadRecentImports());
  }, []);

  const runSearch = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearchError(null);
    setHasSearched(true);
    try {
      const data = await searchProducts(source, query.trim(), 1);
      setResults(data);
    } catch (err) {
      setResults([]);
      const message =
        err instanceof ApiRequestError
          ? err.status === 502
            ? `El proveedor ${source} no está disponible (puede que falten credenciales). ${err.message}`
            : err.message
          : 'La búsqueda falló inesperadamente.';
      setSearchError(message);
    } finally {
      setSearching(false);
    }
  };

  const handleImport = async (result: SearchResult) => {
    setImportingId(result.external_id);
    try {
      const product: ProductOut = await importProduct(result.source, result.external_id);
      setImportedIds((prev) => new Set(prev).add(result.external_id));
      const entry: RecentImport = {
        id: product.id,
        title: product.title,
        source: product.source,
        external_id: product.external_id,
        image_url: result.image_url,
        variantCount: product.variants.length,
        importedAt: new Date().toISOString(),
      };
      setRecentImports((prev) => {
        const next = [entry, ...prev.filter((r) => r.id !== entry.id)].slice(0, MAX_RECENT);
        saveRecentImports(next);
        return next;
      });
      push(`Importado "${product.title}" (${product.variants.length} variante${product.variants.length === 1 ? '' : 's'})`, 'success');
    } catch (err) {
      const message =
        err instanceof ApiRequestError
          ? err.status === 502
            ? `La importación falló: el proveedor ${result.source} devolvió un error.`
            : err.message
          : 'La importación falló inesperadamente.';
      push(message, 'error');
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Importar productos"
        description="Busca en los catálogos de proveedores e importa productos a la tienda."
      />

      <Panel className="mb-6 p-4">
        <form onSubmit={runSearch} className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <label className="mb-1 block text-xs font-medium text-surface-600">Origen</label>
            <Select value={source} onChange={(e) => setSource(e.target.value as Source)}>
              {SOURCES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="min-w-[16rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-surface-600">Búsqueda</label>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ej. labial mate, chaqueta de mezclilla…"
            />
          </div>
          <Button type="submit" disabled={searching || !query.trim()}>
            {searching && <Spinner />}
            Buscar
          </Button>
        </form>
      </Panel>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {searchError && (
            <div className="mb-4">
              <ErrorBanner message={searchError} />
            </div>
          )}

          {searching && (
            <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
              <Spinner className="h-5 w-5" />
              <span className="text-sm">Querying {source}…</span>
            </div>
          )}

          {!searching && hasSearched && results.length === 0 && !searchError && (
            <EmptyState title="Sin resultados" hint="Prueba otra búsqueda u otro proveedor." />
          )}

          {!searching && !hasSearched && (
            <EmptyState
              title="Busca en un proveedor para empezar"
              hint="Aquí aparecerán los resultados de AliExpress, Amazon, Shein o eBay."
            />
          )}

          {!searching && results.length > 0 && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {results.map((r) => {
                const isImported = importedIds.has(r.external_id);
                const isImporting = importingId === r.external_id;
                return (
                  <Panel key={r.external_id} className="flex gap-3 p-3">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md bg-surface-100">
                      {r.image_url ? (
                        <img
                          src={r.image_url}
                          alt={r.title}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-surface-400">
                          Sin imagen
                        </div>
                      )}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col justify-between">
                      <div>
                        <p className="line-clamp-2 text-sm font-medium text-surface-900">{r.title}</p>
                        <p className="mt-0.5 text-xs text-surface-500">
                          {r.brand || 'Unbranded'} · {formatPrice(r.price)}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <Badge tone="neutral">{r.source}</Badge>
                        <Button
                          size="sm"
                          variant={isImported ? 'secondary' : 'primary'}
                          disabled={isImporting}
                          onClick={() => handleImport(r)}
                        >
                          {isImporting && <Spinner className="h-3.5 w-3.5" />}
                          {isImported ? 'Reimportar' : 'Importar'}
                        </Button>
                      </div>
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <h2 className="mb-2 text-sm font-semibold text-surface-700">Importados recientemente</h2>
          <Panel className="divide-y divide-surface-100">
            {recentImports.length === 0 ? (
              <div className="p-4">
                <p className="text-xs text-surface-400">
                  Los productos que importes en esta sesión aparecerán aquí.
                </p>
              </div>
            ) : (
              recentImports.map((item) => (
                <div key={`${item.id}-${item.importedAt}`} className="flex items-center gap-3 p-3">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-surface-100">
                    {item.image_url && (
                      <img src={item.image_url} alt="" className="h-full w-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-surface-800">{item.title}</p>
                    <p className="text-xxs text-surface-400">
                      {item.source} · {item.variantCount} variant{item.variantCount === 1 ? '' : 's'} ·{' '}
                      {new Date(item.importedAt).toLocaleTimeString()}
                    </p>
                  </div>
                  <Link
                    to={`/products/${item.id}`}
                    className="shrink-0 text-xs font-medium text-accent-600 hover:text-accent-700"
                  >
                    Editar
                  </Link>
                </div>
              ))
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
