import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchProducts } from '@/api/products';
import { fetchCategories, flattenCategories } from '@/api/categories';
import { batchUpdateProducts, createManualProduct, exportProductsCsv, importProductsCsv } from '@/api/admin';
import { ApiRequestError } from '@/api/client';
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
  Textarea,
} from '@/components/ui';
import type {
  CsvImportRowError,
  FlatCategory,
  ManualVariantCreatePayload,
  ProductBatchAction,
  ProductOut,
  ProductStatus,
} from '@/types';
import { PRODUCT_STATUS_LABEL } from '@/lib/statusLabels';

const PAGE_SIZE = 20;

const statusTone: Record<ProductStatus, 'neutral' | 'success' | 'error' | 'warning' | 'info'> = {
  active: 'success',
  inactive: 'neutral',
  out_of_stock: 'warning',
};

interface ManualVariantRow {
  key: string;
  sku: string;
  size: string;
  color: string;
  shade: string;
  cost_price: string;
  sale_price: string;
  stock: string;
  image_url: string;
  /** One URL per line — parsed into a string[] on submit. */
  image_urls: string;
}

let manualRowSeq = 0;
function emptyManualVariantRow(): ManualVariantRow {
  manualRowSeq += 1;
  return {
    key: `row-${manualRowSeq}`,
    sku: '',
    size: '',
    color: '',
    shade: '',
    cost_price: '',
    sale_price: '',
    stock: '',
    image_url: '',
    image_urls: '',
  };
}

/** Splits a textarea's lines into a trimmed, non-empty URL list. */
function parseImageUrls(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

export function ProductsPage() {
  const navigate = useNavigate();
  const { push } = useToast();
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [categories, setCategories] = useState<FlatCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [page, setPage] = useState(1);

  const [exportingCsv, setExportingCsv] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [csvImportErrors, setCsvImportErrors] = useState<CsvImportRowError[] | null>(null);
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);

  const [manualOpen, setManualOpen] = useState(false);
  const [manualTitle, setManualTitle] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualBrand, setManualBrand] = useState('');
  const [manualCategoryId, setManualCategoryId] = useState('');
  const [manualVariants, setManualVariants] = useState<ManualVariantRow[]>([
    emptyManualVariantRow(),
  ]);
  const [creatingManual, setCreatingManual] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [bulkActionPending, setBulkActionPending] = useState<ProductBatchAction | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, c.name));
    return map;
  }, [categories]);

  useEffect(() => {
    fetchCategories()
      .then((tree) => setCategories(flattenCategories(tree)))
      .catch(() => {
        // Category names are a nice-to-have in this table; ignore load failures.
      });
  }, []);

  const load = async (targetPage: number) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchProducts({
        q: q.trim() || undefined,
        category_id: categoryId || undefined,
        brand: brand.trim() || undefined,
        page: targetPage,
        page_size: PAGE_SIZE,
      });
      setProducts(data);
      setPage(targetPage);
      setSelectedIds(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    load(1);
  };

  const openProduct = (product: ProductOut) => {
    navigate(`/products/${product.id}`);
  };

  const allOnPageSelected = products.length > 0 && products.every((p) => selectedIds.has(p.id));

  useEffect(() => {
    if (!selectAllRef.current) return;
    const someSelected = products.some((p) => selectedIds.has(p.id));
    selectAllRef.current.indeterminate = someSelected && !allOnPageSelected;
  }, [products, selectedIds, allOnPageSelected]);

  const toggleSelected = (productId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (allOnPageSelected) return new Set();
      const next = new Set(prev);
      products.forEach((p) => next.add(p.id));
      return next;
    });
  };

  const runBatchAction = async (action: ProductBatchAction, categoryId?: string) => {
    if (selectedIds.size === 0) return;
    if (action === 'delete') {
      const confirmed = window.confirm(
        `¿Eliminar ${selectedIds.size} producto${selectedIds.size === 1 ? '' : 's'}? Los que tienen pedidos se omitirán.`,
      );
      if (!confirmed) return;
    }

    setBulkActionPending(action);
    try {
      const result = await batchUpdateProducts({
        product_ids: Array.from(selectedIds),
        action,
        category_id: action === 'set_category' ? categoryId : undefined,
      });

      const parts = [`${result.updated.length} updated`];
      if (result.blocked.length > 0) {
        parts.push(`${result.blocked.length} skipped (has order history)`);
      }
      if (result.not_found.length > 0) {
        parts.push(`${result.not_found.length} not found`);
      }
      const summary = parts.join(', ');
      push(summary, result.blocked.length > 0 || result.not_found.length > 0 ? 'info' : 'success');

      setBulkCategoryId('');
      await load(page);
    } catch (err) {
      push(err instanceof Error ? err.message : 'La acción masiva falló', 'error');
    } finally {
      setBulkActionPending(null);
    }
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const { blob, filename } = await exportProductsCsv();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || 'products_export.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      push('Catálogo exportado.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudieron exportar los productos', 'error');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleImportCsvClick = () => {
    csvFileInputRef.current?.click();
  };

  const handleImportCsvFileChosen = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file later
    if (!file) return;

    setImportingCsv(true);
    setCsvImportErrors(null);
    try {
      const result = await importProductsCsv(file);
      const summary = `Import finished: ${result.created} created, ${result.updated} updated${
        result.errors.length ? `, ${result.errors.length} row error${result.errors.length === 1 ? '' : 's'}` : ''
      }.`;
      push(summary, result.errors.length > 0 ? 'error' : 'success');
      setCsvImportErrors(result.errors.length > 0 ? result.errors : null);
      if (result.created > 0 || result.updated > 0) {
        load(page);
      }
    } catch (err) {
      const message =
        err instanceof ApiRequestError ? err.message : 'La importación del CSV falló inesperadamente.';
      push(message, 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  const resetManualForm = () => {
    setManualTitle('');
    setManualDescription('');
    setManualBrand('');
    setManualCategoryId('');
    setManualVariants([emptyManualVariantRow()]);
  };

  const openManualModal = () => {
    resetManualForm();
    setManualOpen(true);
  };

  const closeManualModal = () => {
    if (creatingManual) return;
    setManualOpen(false);
  };

  const addManualVariantRow = () => {
    setManualVariants((prev) => [...prev, emptyManualVariantRow()]);
  };

  const removeManualVariantRow = (key: string) => {
    setManualVariants((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.key !== key)));
  };

  const setManualVariantField = (key: string, field: keyof ManualVariantRow, value: string) => {
    setManualVariants((prev) => prev.map((r) => (r.key === key ? { ...r, [field]: value } : r)));
  };

  const handleCreateManual = async () => {
    if (!manualTitle.trim()) {
      push('El título es obligatorio.', 'error');
      return;
    }
    if (manualVariants.length === 0) {
      push('Agrega al menos una variante.', 'error');
      return;
    }

    const variantsPayload: ManualVariantCreatePayload[] = [];
    for (const row of manualVariants) {
      if (!row.sku.trim()) {
        push('Cada variante necesita un SKU.', 'error');
        return;
      }
      const cost = Number(row.cost_price);
      if (row.cost_price.trim() === '' || Number.isNaN(cost) || cost < 0) {
        push(`Escribe un precio de costo válido para el SKU ${row.sku}.`, 'error');
        return;
      }
      const sale = Number(row.sale_price);
      if (row.sale_price.trim() === '' || Number.isNaN(sale) || sale < 0) {
        push(`Escribe un precio de venta válido para el SKU ${row.sku}.`, 'error');
        return;
      }
      const stock = Number(row.stock);
      if (row.stock.trim() === '' || !Number.isInteger(stock) || stock < 0) {
        push(`Escribe un stock válido (entero, 0 o más) para el SKU ${row.sku}.`, 'error');
        return;
      }
      const urls = parseImageUrls(row.image_urls);
      variantsPayload.push({
        sku: row.sku.trim(),
        size: row.size.trim() || undefined,
        color: row.color.trim() || undefined,
        shade: row.shade.trim() || undefined,
        cost_price: row.cost_price.trim(),
        sale_price: row.sale_price.trim(),
        stock,
        image_url: row.image_url.trim() || undefined,
        image_urls: urls.length > 0 ? urls : undefined,
      });
    }

    setCreatingManual(true);
    try {
      const product = await createManualProduct({
        title: manualTitle.trim(),
        description: manualDescription.trim() || undefined,
        brand: manualBrand.trim() || undefined,
        category_id: manualCategoryId || null,
        variants: variantsPayload,
      });
      push(`Producto "${product.title}" creado.`, 'success');
      setManualOpen(false);
      resetManualForm();
      navigate(`/products/${product.id}`);
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo crear el producto', 'error');
    } finally {
      setCreatingManual(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Productos"
        description="Busca en el catálogo para editar detalles, categoría, estado o variantes de un producto."
        actions={
          <>
            <input
              ref={csvFileInputRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={handleImportCsvFileChosen}
            />
            <Button
              size="sm"
              variant="secondary"
              onClick={handleImportCsvClick}
              disabled={importingCsv}
            >
              {importingCsv && <Spinner className="h-3.5 w-3.5" />}
              Importar CSV
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={handleExportCsv}
              disabled={exportingCsv}
            >
              {exportingCsv && <Spinner className="h-3.5 w-3.5" />}
              Exportar CSV
            </Button>
            <Button size="sm" onClick={openManualModal}>
              Nuevo producto manual
            </Button>
          </>
        }
      />

      {csvImportErrors && (
        <Panel className="mb-6 border-red-200 p-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-medium text-red-700">
              {csvImportErrors.length} row{csvImportErrors.length === 1 ? '' : 's'} failed to import
            </p>
            <Button size="sm" variant="ghost" onClick={() => setCsvImportErrors(null)}>
              Descartar
            </Button>
          </div>
          <ul className="max-h-48 space-y-1 overflow-y-auto text-xs text-surface-600">
            {csvImportErrors.map((e, idx) => (
              <li key={`${e.row}-${idx}`}>
                <span className="font-medium text-surface-800">Row {e.row}:</span> {e.message}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel className="mb-6 p-4">
        <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[16rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-surface-600">Buscar</label>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="El título contiene…"
            />
          </div>
          <div className="w-56">
            <label className="mb-1 block text-xs font-medium text-surface-600">Categoría</label>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Todas las categorías</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {'— '.repeat(c.depth)}
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-48">
            <label className="mb-1 block text-xs font-medium text-surface-600">Marca</label>
            <Input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="ej. Nike"
            />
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

      {loading ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando productos…</span>
        </div>
      ) : products.length === 0 ? (
        <EmptyState title="No se encontraron productos" hint="Prueba otra búsqueda, categoría o marca." />
      ) : (
        <>
          {selectedIds.size > 0 && (
            <Panel className="mb-3 flex flex-wrap items-center gap-3 p-3">
              <p className="text-xs font-medium text-surface-700">
                {selectedIds.size} selected
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={bulkActionPending !== null}
                  onClick={() => runBatchAction('activate')}
                >
                  {bulkActionPending === 'activate' && <Spinner className="h-3.5 w-3.5" />}
                  Activar
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={bulkActionPending !== null}
                  onClick={() => runBatchAction('deactivate')}
                >
                  {bulkActionPending === 'deactivate' && <Spinner className="h-3.5 w-3.5" />}
                  Desactivar
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={bulkActionPending !== null}
                  onClick={() => runBatchAction('delete')}
                >
                  {bulkActionPending === 'delete' && <Spinner className="h-3.5 w-3.5" />}
                  Eliminar
                </Button>
                <div className="flex items-center gap-1.5">
                  <Select
                    className="w-48"
                    value={bulkCategoryId}
                    onChange={(e) => setBulkCategoryId(e.target.value)}
                    disabled={bulkActionPending !== null}
                  >
                    <option value="">Mover a categoría…</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {'— '.repeat(c.depth)}
                        {c.name}
                      </option>
                    ))}
                  </Select>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={bulkActionPending !== null || !bulkCategoryId}
                    onClick={() => runBatchAction('set_category', bulkCategoryId)}
                  >
                    {bulkActionPending === 'set_category' && <Spinner className="h-3.5 w-3.5" />}
                    Mover
                  </Button>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={bulkActionPending !== null}
                  onClick={() => setSelectedIds(new Set())}
                >
                  Quitar selección
                </Button>
              </div>
            </Panel>
          )}

          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-50 text-left text-xs text-surface-500">
                  <tr>
                    <th className="w-10 px-4 py-2 font-medium">
                      <input
                        ref={selectAllRef}
                        type="checkbox"
                        aria-label="Seleccionar todos los productos de esta página"
                        checked={allOnPageSelected}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-surface-300"
                      />
                    </th>
                    <th className="px-4 py-2 font-medium">Producto</th>
                    <th className="px-4 py-2 font-medium">Marca</th>
                    <th className="px-4 py-2 font-medium">Categoría</th>
                    <th className="px-4 py-2 font-medium">Origen</th>
                    <th className="px-4 py-2 font-medium">Estado</th>
                    <th className="px-4 py-2 font-medium text-right">Variantes</th>
                    <th className="px-4 py-2 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-100">
                  {products.map((p) => (
                    <tr
                      key={p.id}
                      className="cursor-pointer hover:bg-surface-50"
                      onClick={() => openProduct(p)}
                    >
                      <td className="px-4 py-2" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Seleccionar ${p.title}`}
                          checked={selectedIds.has(p.id)}
                          onChange={() => toggleSelected(p.id)}
                          className="h-4 w-4 rounded border-surface-300"
                        />
                      </td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded bg-surface-100">
                            {p.variants[0]?.image_url && (
                              <img
                                src={p.variants[0].image_url}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            )}
                          </div>
                          <p className="line-clamp-2 max-w-xs text-surface-900">{p.title}</p>
                        </div>
                      </td>
                      <td className="px-4 py-2 text-surface-600">{p.brand || '—'}</td>
                      <td className="px-4 py-2 text-surface-600">
                        {(p.category_id && categoryNameById.get(p.category_id)) || '—'}
                      </td>
                      <td className="px-4 py-2">
                        <Badge tone="neutral">{p.source}</Badge>
                      </td>
                      <td className="px-4 py-2">
                        <Badge tone={statusTone[p.status]}>{PRODUCT_STATUS_LABEL[p.status]}</Badge>
                      </td>
                      <td className="px-4 py-2 text-right text-surface-500">{p.variants.length}</td>
                      <td className="px-4 py-2 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProduct(p);
                          }}
                        >
                          Editar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}

      {!loading && products.length > 0 && (
        <div className="mt-4 flex items-center justify-between">
          <p className="text-xs text-surface-400">Page {page}</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1 || loading}
              onClick={() => load(page - 1)}
            >
              Anterior
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={products.length < PAGE_SIZE || loading}
              onClick={() => load(page + 1)}
            >
              Siguiente
            </Button>
          </div>
        </div>
      )}

      {manualOpen && (
        <Modal
          title="Nuevo producto manual"
          onClose={closeManualModal}
          wide
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeManualModal} disabled={creatingManual}>
                Cancelar
              </Button>
              <Button onClick={handleCreateManual} disabled={creatingManual}>
                {creatingManual && <Spinner className="h-3.5 w-3.5" />}
                Crear producto
              </Button>
            </div>
          }
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleCreateManual();
            }}
            className="space-y-4"
          >
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Título</label>
              <Input value={manualTitle} onChange={(e) => setManualTitle(e.target.value)} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Descripción</label>
              <Textarea
                rows={3}
                value={manualDescription}
                onChange={(e) => setManualDescription(e.target.value)}
                placeholder="Opcional"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Marca</label>
                <Input
                  value={manualBrand}
                  onChange={(e) => setManualBrand(e.target.value)}
                  placeholder="Opcional"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Categoría</label>
                <Select
                  value={manualCategoryId}
                  onChange={(e) => setManualCategoryId(e.target.value)}
                >
                  <option value="">Sin categoría</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {'— '.repeat(c.depth)}
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="border-t border-surface-100 pt-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-xs font-medium text-surface-600">
                  Variants ({manualVariants.length})
                </p>
                <Button size="sm" variant="secondary" type="button" onClick={addManualVariantRow}>
                  + Add variant
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-left text-surface-400">
                    <tr>
                      <th className="pb-1 pr-2 font-medium">SKU</th>
                      <th className="pb-1 pr-2 font-medium">Talla</th>
                      <th className="pb-1 pr-2 font-medium">Color</th>
                      <th className="pb-1 pr-2 font-medium">Tono</th>
                      <th className="pb-1 pr-2 font-medium">Precio de costo</th>
                      <th className="pb-1 pr-2 font-medium">Precio de venta</th>
                      <th className="pb-1 pr-2 font-medium">Stock</th>
                      <th className="pb-1 pr-2 font-medium">Image URL</th>
                      <th className="pb-1 pr-2 font-medium">URLs de la galería</th>
                      <th className="pb-1 font-medium text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-surface-100">
                    {manualVariants.map((row) => (
                      <tr key={row.key}>
                        <td className="py-1.5 pr-2">
                          <Input
                            className="w-24"
                            value={row.sku}
                            onChange={(e) => setManualVariantField(row.key, 'sku', e.target.value)}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            className="w-16"
                            value={row.size}
                            onChange={(e) => setManualVariantField(row.key, 'size', e.target.value)}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            className="w-20"
                            value={row.color}
                            onChange={(e) => setManualVariantField(row.key, 'color', e.target.value)}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            className="w-20"
                            value={row.shade}
                            onChange={(e) => setManualVariantField(row.key, 'shade', e.target.value)}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20"
                            value={row.cost_price}
                            onChange={(e) =>
                              setManualVariantField(row.key, 'cost_price', e.target.value)
                            }
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20"
                            value={row.sale_price}
                            onChange={(e) =>
                              setManualVariantField(row.key, 'sale_price', e.target.value)
                            }
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            type="number"
                            min={0}
                            step="1"
                            className="w-16"
                            value={row.stock}
                            onChange={(e) => setManualVariantField(row.key, 'stock', e.target.value)}
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Input
                            className="w-36"
                            value={row.image_url}
                            onChange={(e) =>
                              setManualVariantField(row.key, 'image_url', e.target.value)
                            }
                            placeholder="https://…"
                          />
                        </td>
                        <td className="py-1.5 pr-2">
                          <Textarea
                            rows={2}
                            className="w-40 text-xs"
                            value={row.image_urls}
                            onChange={(e) =>
                              setManualVariantField(row.key, 'image_urls', e.target.value)
                            }
                            placeholder={'Una URL por línea…'}
                          />
                        </td>
                        <td className="py-1.5 text-right">
                          <Button
                            size="sm"
                            variant="danger"
                            type="button"
                            disabled={manualVariants.length <= 1}
                            onClick={() => removeManualVariantRow(row.key)}
                          >
                            Quitar
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
