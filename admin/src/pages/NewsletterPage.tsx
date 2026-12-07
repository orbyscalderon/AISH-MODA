import { useEffect, useState } from 'react';
import { fetchNewsletterSubscribers } from '@/api/admin';
import { Button, EmptyState, ErrorBanner, PageHeader, Panel, Spinner } from '@/components/ui';
import type { NewsletterSubscriber } from '@/types';

function downloadCsv(rows: NewsletterSubscriber[]) {
  const lines = ['email,origen,fecha', ...rows.map((s) => `${s.email},${s.source ?? ''},${s.created_at.slice(0, 10)}`)];
  const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `boletin-aish-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function NewsletterPage() {
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchNewsletterSubscribers()
      .then(setSubscribers)
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudieron cargar los suscriptores'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader
        title="Boletín"
        description="Correos suscritos desde la tienda. Exporta el CSV para importarlo en tu herramienta de email marketing."
      />
      <Panel className="mb-4 flex items-center gap-3 p-4">
        <p className="text-sm text-surface-600">{subscribers.length} suscriptor(es) activos</p>
        <Button className="ml-auto" size="sm" onClick={() => downloadCsv(subscribers)} disabled={!subscribers.length}>
          Descargar CSV
        </Button>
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
      ) : subscribers.length === 0 ? (
        <EmptyState title="Aún no hay suscriptores" />
      ) : (
        <Panel className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-surface-200 text-xs text-surface-500">
                <th className="px-4 py-2 font-medium">Correo</th>
                <th className="px-4 py-2 font-medium">Origen</th>
                <th className="px-4 py-2 font-medium">Fecha</th>
              </tr>
            </thead>
            <tbody>
              {subscribers.map((s) => (
                <tr key={s.id} className="border-b border-surface-100">
                  <td className="px-4 py-2 text-surface-800">{s.email}</td>
                  <td className="px-4 py-2 text-surface-500">{s.source ?? '—'}</td>
                  <td className="px-4 py-2 text-surface-500">{new Date(s.created_at).toLocaleDateString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
