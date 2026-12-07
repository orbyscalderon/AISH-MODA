import { useEffect, useState } from 'react';
import { deleteReview, fetchReviews } from '@/api/admin';
import { useToast } from '@/context/ToastContext';
import { Button, EmptyState, ErrorBanner, PageHeader, Panel, Select, Spinner } from '@/components/ui';
import type { AdminReview } from '@/types';

export function ReviewsPage() {
  const { push } = useToast();
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [maxRating, setMaxRating] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchReviews(maxRating ? Number(maxRating) : undefined)
      .then((data) => !cancelled && setReviews(data))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'No se pudieron cargar las reseñas'))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [maxRating]);

  const handleDelete = async (review: AdminReview) => {
    if (!window.confirm(`¿Eliminar la reseña de ${review.user_email} en "${review.product_title}"?`)) return;
    setDeletingId(review.id);
    try {
      await deleteReview(review.id);
      setReviews((prev) => prev.filter((r) => r.id !== review.id));
      push('Reseña eliminada.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo eliminar', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader title="Reseñas" description="Moderación: las más recientes primero. Elimina spam o contenido ofensivo." />

      <Panel className="mb-4 flex items-end gap-3 p-4">
        <div className="w-56">
          <label className="mb-1 block text-xs font-medium text-surface-600">Calificación</label>
          <Select value={maxRating} onChange={(e) => setMaxRating(e.target.value)}>
            <option value="">Todas</option>
            <option value="2">2 estrellas o menos</option>
            <option value="3">3 estrellas o menos</option>
          </Select>
        </div>
        <p className="ml-auto text-xs text-surface-400">{reviews.length} reseña(s)</p>
      </Panel>

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10 text-surface-500">
          <Spinner className="h-5 w-5" />
        </div>
      ) : reviews.length === 0 ? (
        <EmptyState title="Sin reseñas" />
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <Panel key={review.id} className="flex items-start gap-4 p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="text-amber-500" aria-label={`${review.rating} de 5 estrellas`}>
                    {'★'.repeat(review.rating)}
                    <span className="text-surface-200">{'★'.repeat(5 - review.rating)}</span>
                  </span>{' '}
                  <span className="font-medium text-surface-800">{review.product_title}</span>
                </p>
                <p className="mt-0.5 text-xs text-surface-500">
                  {review.author_name} · {review.user_email} · {new Date(review.created_at).toLocaleDateString()}
                </p>
                {review.comment && <p className="mt-2 whitespace-pre-line text-sm text-surface-700">{review.comment}</p>}
              </div>
              <Button size="sm" variant="danger" onClick={() => handleDelete(review)} disabled={deletingId === review.id}>
                {deletingId === review.id && <Spinner className="h-3.5 w-3.5" />}
                Eliminar
              </Button>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
