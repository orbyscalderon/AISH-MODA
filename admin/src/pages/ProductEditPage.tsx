import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fetchProduct, fetchProductReviews } from '@/api/products';
import { deleteReview, updateProduct, updateProductVariant } from '@/api/admin';
import { fetchCategories, flattenCategories } from '@/api/categories';
import { useToast } from '@/context/ToastContext';
import {
  Badge,
  Button,
  ErrorBanner,
  Input,
  PageHeader,
  Panel,
  Select,
  Spinner,
  Textarea,
} from '@/components/ui';
import type {
  FlatCategory,
  ProductOut,
  ProductStatus,
  ProductUpdatePayload,
  ProductVariant,
  ReviewOut,
  VariantUpdatePayload,
} from '@/types';
import { PRODUCT_STATUS_LABEL } from '@/lib/statusLabels';

const STATUSES: ProductStatus[] = ['active', 'inactive', 'out_of_stock'];

const statusTone: Record<ProductStatus, 'neutral' | 'success' | 'error' | 'warning' | 'info'> = {
  active: 'success',
  inactive: 'neutral',
  out_of_stock: 'warning',
};

interface TopDraft {
  title: string;
  description: string;
  brand: string;
  category_id: string;
  status: ProductStatus;
}

interface VariantDraft {
  size: string;
  color: string;
  shade: string;
  sale_price: string;
  stock: string;
  image_url: string;
  /** One URL per line — parsed into a string[] on save. */
  image_urls: string;
}

/** Splits a textarea's lines into a trimmed, non-empty URL list. */
function parseImageUrls(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

function sameStringArray(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function topDraftFrom(p: ProductOut): TopDraft {
  return {
    title: p.title,
    description: p.description ?? '',
    brand: p.brand ?? '',
    category_id: p.category_id ?? '',
    status: p.status,
  };
}

function variantDraftFrom(v: ProductVariant): VariantDraft {
  return {
    size: v.size ?? '',
    color: v.color ?? '',
    shade: v.shade ?? '',
    sale_price: v.sale_price,
    stock: String(v.stock),
    image_url: v.image_url ?? '',
    image_urls: (v.image_urls ?? []).join('\n'),
  };
}

/** '' means "clear the field" (send null) — product/variant fields are nullable strings. */
function normalize(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export function ProductEditPage() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { push } = useToast();

  const [product, setProduct] = useState<ProductOut | null>(null);
  const [categories, setCategories] = useState<FlatCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [topDraft, setTopDraft] = useState<TopDraft | null>(null);
  const [savingTop, setSavingTop] = useState(false);

  const [variantDrafts, setVariantDrafts] = useState<Record<string, VariantDraft>>({});
  const [savingVariantId, setSavingVariantId] = useState<string | null>(null);

  const [reviews, setReviews] = useState<ReviewOut[]>([]);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsError, setReviewsError] = useState<string | null>(null);
  const [deletingReviewId, setDeletingReviewId] = useState<string | null>(null);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([fetchProduct(productId), fetchCategories()])
      .then(([productData, categoryTree]) => {
        if (cancelled) return;
        setProduct(productData);
        setTopDraft(topDraftFrom(productData));
        setVariantDrafts(
          Object.fromEntries(productData.variants.map((v) => [v.id, variantDraftFrom(v)])),
        );
        setCategories(flattenCategories(categoryTree));
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'No se pudo cargar el producto');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  useEffect(() => {
    if (!productId) return;
    let cancelled = false;
    setReviewsLoading(true);
    setReviewsError(null);
    fetchProductReviews(productId)
      .then((summary) => {
        if (cancelled) return;
        setReviews(summary.reviews);
      })
      .catch((err) => {
        if (cancelled) return;
        setReviewsError(err instanceof Error ? err.message : 'No se pudieron cargar las reseñas');
      })
      .finally(() => {
        if (!cancelled) setReviewsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [productId]);

  const handleDeleteReview = async (review: ReviewOut) => {
    setDeletingReviewId(review.id);
    try {
      await deleteReview(review.id);
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
      push('Reseña eliminada.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo eliminar la reseña', 'error');
    } finally {
      setDeletingReviewId(null);
    }
  };

  const topDirty = useMemo(() => {
    if (!product || !topDraft) return false;
    return (
      topDraft.title.trim() !== product.title ||
      normalize(topDraft.description) !== (product.description ?? null) ||
      normalize(topDraft.brand) !== (product.brand ?? null) ||
      (topDraft.category_id || null) !== (product.category_id ?? null) ||
      topDraft.status !== product.status
    );
  }, [product, topDraft]);

  const handleSaveTop = async () => {
    if (!product || !topDraft) return;
    if (!topDraft.title.trim()) {
      push('El título no puede estar vacío.', 'error');
      return;
    }
    const patch: ProductUpdatePayload = {};
    if (topDraft.title.trim() !== product.title) patch.title = topDraft.title.trim();
    if (normalize(topDraft.description) !== (product.description ?? null)) {
      patch.description = normalize(topDraft.description);
    }
    if (normalize(topDraft.brand) !== (product.brand ?? null)) {
      patch.brand = normalize(topDraft.brand);
    }
    if ((topDraft.category_id || null) !== (product.category_id ?? null)) {
      patch.category_id = topDraft.category_id || null;
    }
    if (topDraft.status !== product.status) patch.status = topDraft.status;
    if (Object.keys(patch).length === 0) return;

    setSavingTop(true);
    try {
      const updated = await updateProduct(product.id, patch);
      setProduct(updated);
      setTopDraft(topDraftFrom(updated));
      push('Detalles del producto guardados.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo guardar el producto', 'error');
    } finally {
      setSavingTop(false);
    }
  };

  const variantDirty = (variant: ProductVariant): boolean => {
    const d = variantDrafts[variant.id];
    if (!d) return false;
    return (
      normalize(d.size) !== (variant.size ?? null) ||
      normalize(d.color) !== (variant.color ?? null) ||
      normalize(d.shade) !== (variant.shade ?? null) ||
      d.sale_price.trim() !== variant.sale_price ||
      d.stock.trim() !== String(variant.stock) ||
      normalize(d.image_url) !== (variant.image_url ?? null) ||
      !sameStringArray(parseImageUrls(d.image_urls), variant.image_urls ?? [])
    );
  };

  const setVariantField = (variantId: string, field: keyof VariantDraft, value: string) => {
    setVariantDrafts((prev) => ({
      ...prev,
      [variantId]: { ...prev[variantId], [field]: value },
    }));
  };

  const handleSaveVariant = async (variant: ProductVariant) => {
    if (!product) return;
    const draft = variantDrafts[variant.id];
    if (!draft) return;

    const priceValue = Number(draft.sale_price);
    if (draft.sale_price.trim() === '' || Number.isNaN(priceValue) || priceValue < 0) {
      push('Escribe un precio de venta válido (0 o más).', 'error');
      return;
    }
    const stockValue = Number(draft.stock);
    if (draft.stock.trim() === '' || !Number.isInteger(stockValue) || stockValue < 0) {
      push('Escribe un stock válido (número entero, 0 o más).', 'error');
      return;
    }

    const patch: VariantUpdatePayload = {};
    if (normalize(draft.size) !== (variant.size ?? null)) patch.size = normalize(draft.size);
    if (normalize(draft.color) !== (variant.color ?? null)) patch.color = normalize(draft.color);
    if (normalize(draft.shade) !== (variant.shade ?? null)) patch.shade = normalize(draft.shade);
    if (draft.sale_price.trim() !== variant.sale_price) patch.sale_price = priceValue;
    if (draft.stock.trim() !== String(variant.stock)) patch.stock = stockValue;
    if (normalize(draft.image_url) !== (variant.image_url ?? null)) {
      patch.image_url = normalize(draft.image_url);
    }
    const draftUrls = parseImageUrls(draft.image_urls);
    if (!sameStringArray(draftUrls, variant.image_urls ?? [])) {
      patch.image_urls = draftUrls.length > 0 ? draftUrls : null;
    }
    if (Object.keys(patch).length === 0) return;

    setSavingVariantId(variant.id);
    try {
      const updated = await updateProductVariant(product.id, variant.id, patch);
      setProduct(updated);
      const updatedVariant = updated.variants.find((v) => v.id === variant.id);
      if (updatedVariant) {
        setVariantDrafts((prev) => ({ ...prev, [variant.id]: variantDraftFrom(updatedVariant) }));
      }
      push(`Variante ${variant.sku} actualizada.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo guardar la variante', 'error');
    } finally {
      setSavingVariantId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
        <Spinner className="h-5 w-5" />
        <span className="text-sm">Cargando producto…</span>
      </div>
    );
  }

  if (error || !product || !topDraft) {
    return (
      <div>
        <div className="mb-4">
          <ErrorBanner message={error || 'Producto no encontrado.'} />
        </div>
        <Button variant="secondary" onClick={() => navigate('/products')}>
          Volver a productos
        </Button>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={product.title}
        description={`${product.source} · ${product.external_id}`}
        actions={
          <>
            <Badge tone={statusTone[product.status]}>{PRODUCT_STATUS_LABEL[product.status]}</Badge>
            <Link
              to="/products"
              className="text-sm font-medium text-surface-500 hover:text-surface-800"
            >
              ← Back to products
            </Link>
          </>
        }
      />

      <Panel className="mb-6 p-5">
        <h2 className="mb-3 text-sm font-semibold text-surface-800">Detalles del producto</h2>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-surface-600">Título</label>
            <Input
              value={topDraft.title}
              onChange={(e) => setTopDraft({ ...topDraft, title: e.target.value })}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-surface-600">Descripción</label>
            <Textarea
              rows={4}
              value={topDraft.description}
              onChange={(e) => setTopDraft({ ...topDraft, description: e.target.value })}
              placeholder="Sin descripción"
            />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Marca</label>
              <Input
                value={topDraft.brand}
                onChange={(e) => setTopDraft({ ...topDraft, brand: e.target.value })}
                placeholder="Sin marca"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Categoría</label>
              <Select
                value={topDraft.category_id}
                onChange={(e) => setTopDraft({ ...topDraft, category_id: e.target.value })}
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
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Estado</label>
              <Select
                value={topDraft.status}
                onChange={(e) =>
                  setTopDraft({ ...topDraft, status: e.target.value as ProductStatus })
                }
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {PRODUCT_STATUS_LABEL[s]}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end">
            <Button disabled={!topDirty || savingTop} onClick={handleSaveTop}>
              {savingTop && <Spinner className="h-3.5 w-3.5" />}
              Guardar detalles
            </Button>
          </div>
        </div>
      </Panel>

      <Panel className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-surface-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-surface-800">
            Variants ({product.variants.length})
          </h2>
        </div>
        {product.variants.length === 0 ? (
          <p className="p-5 text-sm text-surface-500">Este producto no tiene variantes.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left text-xs text-surface-500">
                <tr>
                  <th className="px-3 py-2 font-medium">Imagen</th>
                  <th className="px-3 py-2 font-medium">SKU</th>
                  <th className="px-3 py-2 font-medium">Talla</th>
                  <th className="px-3 py-2 font-medium">Color</th>
                  <th className="px-3 py-2 font-medium">Tono</th>
                  <th className="px-3 py-2 font-medium">Precio</th>
                  <th className="px-3 py-2 font-medium">Stock</th>
                  <th className="px-3 py-2 font-medium">Image URL</th>
                  <th className="px-3 py-2 font-medium">URLs de la galería</th>
                  <th className="px-3 py-2 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {product.variants.map((variant) => {
                  const draft = variantDrafts[variant.id] ?? variantDraftFrom(variant);
                  const dirty = variantDirty(variant);
                  return (
                    <tr key={variant.id}>
                      <td className="px-3 py-2">
                        <div className="h-9 w-9 overflow-hidden rounded bg-surface-100">
                          {draft.image_url && (
                            <img
                              src={draft.image_url}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2 font-mono text-xs text-surface-500">
                        {variant.sku}
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          className="w-20"
                          value={draft.size}
                          onChange={(e) => setVariantField(variant.id, 'size', e.target.value)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          className="w-24"
                          value={draft.color}
                          onChange={(e) => setVariantField(variant.id, 'color', e.target.value)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          className="w-24"
                          value={draft.shade}
                          onChange={(e) => setVariantField(variant.id, 'shade', e.target.value)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          className="w-24"
                          value={draft.sale_price}
                          onChange={(e) =>
                            setVariantField(variant.id, 'sale_price', e.target.value)
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="1"
                          className="w-20"
                          value={draft.stock}
                          onChange={(e) => setVariantField(variant.id, 'stock', e.target.value)}
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          className="w-48"
                          value={draft.image_url}
                          onChange={(e) =>
                            setVariantField(variant.id, 'image_url', e.target.value)
                          }
                          placeholder="https://…"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Textarea
                          rows={2}
                          className="w-48 text-xs"
                          value={draft.image_urls}
                          onChange={(e) =>
                            setVariantField(variant.id, 'image_urls', e.target.value)
                          }
                          placeholder={'Una URL por línea…'}
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!dirty || savingVariantId === variant.id}
                          onClick={() => handleSaveVariant(variant)}
                        >
                          {savingVariantId === variant.id && <Spinner className="h-3 w-3" />}
                          Guardar
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel className="mt-6 overflow-hidden">
        <div className="flex items-center justify-between border-b border-surface-200 px-5 py-3">
          <h2 className="text-sm font-semibold text-surface-800">Reseñas ({reviews.length})</h2>
        </div>
        {reviewsLoading ? (
          <div className="flex items-center gap-2 py-8 justify-center text-surface-500">
            <Spinner className="h-4 w-4" />
            <span className="text-sm">Cargando reseñas…</span>
          </div>
        ) : reviewsError ? (
          <div className="p-5">
            <ErrorBanner message={reviewsError} />
          </div>
        ) : reviews.length === 0 ? (
          <p className="p-5 text-sm text-surface-500">Este producto no tiene reseñas.</p>
        ) : (
          <div className="divide-y divide-surface-100">
            {reviews.map((review) => (
              <div key={review.id} className="flex items-start justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge tone="info">{'★'.repeat(review.rating)}</Badge>
                    <span className="text-sm font-medium text-surface-800">
                      {review.author_name}
                    </span>
                    <span className="text-xs text-surface-400">
                      {new Date(review.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  {review.comment && (
                    <p className="mt-1 text-sm text-surface-600">{review.comment}</p>
                  )}
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={deletingReviewId === review.id}
                  onClick={() => handleDeleteReview(review)}
                >
                  {deletingReviewId === review.id && <Spinner className="h-3 w-3" />}
                  Eliminar
                </Button>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
