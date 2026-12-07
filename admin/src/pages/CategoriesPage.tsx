import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  buildCategoryRows,
  createCategory,
  deleteCategory,
  descendantIds,
  fetchAdminCategories,
  updateCategory,
} from '@/api/categories';
import { ApiRequestError } from '@/api/client';
import { useToast } from '@/context/ToastContext';
import {
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  PageHeader,
  Panel,
  Select,
  Spinner,
} from '@/components/ui';
import type { Category, CategoryRow } from '@/types';

const NO_PARENT = '';

interface RowDraft {
  name: string;
  parent_id: string;
}

function toDraft(row: CategoryRow): RowDraft {
  return { name: row.name, parent_id: row.parent_id ?? NO_PARENT };
}

export function CategoriesPage() {
  const { push } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newName, setNewName] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [creating, setCreating] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const rows = useMemo(() => buildCategoryRows(categories), [categories]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminCategories();
      setCategories(data);
      setDrafts({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las categorías');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const draftFor = (row: CategoryRow): RowDraft => drafts[row.id] ?? toDraft(row);

  const setDraftField = (row: CategoryRow, field: keyof RowDraft, value: string) => {
    setDrafts((prev) => ({ ...prev, [row.id]: { ...draftFor(row), [field]: value } }));
  };

  const isDirty = (row: CategoryRow): boolean => {
    const d = drafts[row.id];
    if (!d) return false;
    return d.name !== row.name || d.parent_id !== (row.parent_id ?? NO_PARENT);
  };

  /** A category can't become its own parent or the parent of one of its own descendants. */
  const parentOptionsFor = (row: CategoryRow): CategoryRow[] => {
    const excluded = descendantIds(categories, row.id);
    return rows.filter((r) => !excluded.has(r.id));
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      push('Escribe un nombre de categoría.', 'error');
      return;
    }
    setCreating(true);
    try {
      await createCategory({ name: newName.trim(), parent_id: newParentId || null });
      setNewName('');
      setNewParentId('');
      push('Categoría creada.', 'success');
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo crear la categoría', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleSave = async (row: CategoryRow) => {
    const draft = draftFor(row);
    if (!draft.name.trim()) {
      push('El nombre no puede estar vacío.', 'error');
      return;
    }
    const patch: { name?: string; parent_id?: string | null } = {};
    if (draft.name.trim() !== row.name) patch.name = draft.name.trim();
    if (draft.parent_id !== (row.parent_id ?? NO_PARENT)) {
      patch.parent_id = draft.parent_id || null;
    }
    if (Object.keys(patch).length === 0) return;
    setSavingId(row.id);
    try {
      await updateCategory(row.id, patch);
      push(`"${draft.name.trim()}" updated.`, 'success');
      await load();
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo actualizar la categoría', 'error');
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (row: CategoryRow) => {
    setDeletingId(row.id);
    try {
      await deleteCategory(row.id);
      push(`"${row.name}" deleted.`, 'success');
      await load();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        push(
          `No se puede eliminar "${row.name}": todavía se usa (subcategorías, productos o un margen).`,
          'error',
        );
      } else {
        push(err instanceof Error ? err.message : 'No se pudo eliminar la categoría', 'error');
      }
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Categorías"
        description="Administra el árbol de categorías que organiza productos y márgenes."
        actions={
          <Button size="sm" variant="secondary" onClick={load} disabled={loading}>
            {loading && <Spinner className="h-3.5 w-3.5" />}
            Actualizar
          </Button>
        }
      />

      <Panel className="mb-6 p-5">
        <h2 className="mb-3 text-sm font-semibold text-surface-800">Nueva categoría</h2>
        <form onSubmit={handleCreate} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[14rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-surface-600">Nombre</label>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="ej. Cuidado de la piel"
            />
          </div>
          <div className="min-w-[14rem] flex-1">
            <label className="mb-1 block text-xs font-medium text-surface-600">
              Categoría padre
            </label>
            <Select value={newParentId} onChange={(e) => setNewParentId(e.target.value)}>
              <option value="">Sin padre (principal)</option>
              {rows.map((r) => (
                <option key={r.id} value={r.id}>
                  {'— '.repeat(r.depth)}
                  {r.name}
                </option>
              ))}
            </Select>
          </div>
          <Button type="submit" disabled={creating}>
            {creating && <Spinner className="h-3.5 w-3.5" />}
            Agregar categoría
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
          <span className="text-sm">Cargando categorías…</span>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState title="Aún no hay categorías" hint="Crea una arriba para empezar." />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left text-xs text-surface-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Nombre</th>
                  <th className="px-4 py-2 font-medium">Slug</th>
                  <th className="px-4 py-2 font-medium">Padre</th>
                  <th className="px-4 py-2 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {rows.map((row) => {
                  const draft = draftFor(row);
                  const dirty = isDirty(row);
                  const options = parentOptionsFor(row);
                  return (
                    <tr key={row.id}>
                      <td className="px-4 py-2">
                        <div style={{ paddingLeft: `${row.depth * 1.25}rem` }}>
                          <Input
                            className="max-w-xs"
                            value={draft.name}
                            onChange={(e) => setDraftField(row, 'name', e.target.value)}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-2 font-mono text-xs text-surface-500">{row.slug}</td>
                      <td className="px-4 py-2">
                        <Select
                          className="max-w-xs"
                          value={draft.parent_id}
                          onChange={(e) => setDraftField(row, 'parent_id', e.target.value)}
                        >
                          <option value="">Sin padre (principal)</option>
                          {options.map((o) => (
                            <option key={o.id} value={o.id}>
                              {'— '.repeat(o.depth)}
                              {o.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="inline-flex gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={!dirty || savingId === row.id}
                            onClick={() => handleSave(row)}
                          >
                            {savingId === row.id && <Spinner className="h-3 w-3" />}
                            Guardar
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={deletingId === row.id}
                            onClick={() => handleDelete(row)}
                          >
                            {deletingId === row.id && <Spinner className="h-3 w-3" />}
                            Eliminar
                          </Button>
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
