import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { fetchProducts } from '@/api/products';
import { fetchCategories, flattenCategories } from '@/api/categories';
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
import type { FlatCategory, ProductOut, ProductStatus } from '@/types';

const PAGE_SIZE = 20;

const statusTone: Record<ProductStatus, 'neutral' | 'success' | 'error' | 'warning' | 'info'> = {
  active: 'success',
  inactive: 'neutral',
  out_of_stock: 'warning',
};

export function ProductsPage() {
  const navigate = useNavigate();
  const [products, setProducts] = useState<ProductOut[]>([]);
  const [categories, setCategories] = useState<FlatCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [q, setQ] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [page, setPage] = useState(1);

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
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load products');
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

  return (
    <div>
      <PageHeader
        title="Products"
        description="Search the catalog to edit an existing product's details, category, status, or variants."
      />

      <Panel className="mb-6 p-4">
        <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[16rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-surface-600">Search</label>
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Title contains…"
            />
          </div>
          <div className="w-56">
            <label className="mb-1 block text-xs font-medium text-surface-600">Category</label>
            <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {'— '.repeat(c.depth)}
                  {c.name}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-48">
            <label className="mb-1 block text-xs font-medium text-surface-600">Brand</label>
            <Input
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Nike"
            />
          </div>
          <Button type="submit" disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Search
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
          <span className="text-sm">Loading products…</span>
        </div>
      ) : products.length === 0 ? (
        <EmptyState title="No products found" hint="Try a different search, category, or brand." />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left text-xs text-surface-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Product</th>
                  <th className="px-4 py-2 font-medium">Brand</th>
                  <th className="px-4 py-2 font-medium">Category</th>
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium text-right">Variants</th>
                  <th className="px-4 py-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {products.map((p) => (
                  <tr
                    key={p.id}
                    className="cursor-pointer hover:bg-surface-50"
                    onClick={() => openProduct(p)}
                  >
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
                      <Badge tone={statusTone[p.status]}>{p.status.replace('_', ' ')}</Badge>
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
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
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
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={products.length < PAGE_SIZE || loading}
              onClick={() => load(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
