import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { deletePricingRule, fetchPricingRules, upsertPricingRule } from '@/api/admin';
import { fetchCategories, flattenCategories } from '@/api/categories';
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
import type { FlatCategory, PricingRule } from '@/types';

export function PricingRulesPage() {
  const { push } = useToast();
  const [rules, setRules] = useState<PricingRule[]>([]);
  const [categories, setCategories] = useState<FlatCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [globalMargin, setGlobalMargin] = useState('');
  const [savingGlobal, setSavingGlobal] = useState(false);

  const [newCategoryId, setNewCategoryId] = useState('');
  const [newMargin, setNewMargin] = useState('');
  const [savingNew, setSavingNew] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Record<string, string>>({});
  const [savingRow, setSavingRow] = useState<string | null>(null);

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>();
    categories.forEach((c) => map.set(c.id, `${'— '.repeat(c.depth)}${c.name}`));
    return map;
  }, [categories]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [rulesData, categoryTree] = await Promise.all([
        fetchPricingRules(),
        fetchCategories(),
      ]);
      setRules(rulesData);
      setCategories(flattenCategories(categoryTree));
      const global = rulesData.find((r) => r.category_id === null);
      setGlobalMargin(global ? String(global.margin_percent) : '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los márgenes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const overrides = rules.filter((r) => r.category_id !== null);
  const availableCategories = categories.filter(
    (c) => !overrides.some((o) => o.category_id === c.id),
  );

  const handleSaveGlobal = async (e: FormEvent) => {
    e.preventDefault();
    const value = Number(globalMargin);
    if (Number.isNaN(value) || value < 0) {
      push('Escribe un porcentaje de margen válido (0 o más).', 'error');
      return;
    }
    setSavingGlobal(true);
    try {
      const rule = await upsertPricingRule(null, value);
      setRules((prev) => [rule, ...prev.filter((r) => r.category_id !== null)]);
      push('Margen global guardado.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo guardar el margen global', 'error');
    } finally {
      setSavingGlobal(false);
    }
  };

  const handleAddOverride = async (e: FormEvent) => {
    e.preventDefault();
    const value = Number(newMargin);
    if (!newCategoryId) {
      push('Elige primero una categoría.', 'error');
      return;
    }
    if (Number.isNaN(value) || value < 0) {
      push('Escribe un porcentaje de margen válido (0 o más).', 'error');
      return;
    }
    setSavingNew(true);
    try {
      const rule = await upsertPricingRule(newCategoryId, value);
      setRules((prev) => [rule, ...prev.filter((r) => r.id !== rule.id)]);
      setNewCategoryId('');
      setNewMargin('');
      push('Margen de categoría guardado.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo guardar el margen', 'error');
    } finally {
      setSavingNew(false);
    }
  };

  const handleUpdateOverride = async (rule: PricingRule) => {
    const raw = editing[rule.id];
    const value = Number(raw);
    if (Number.isNaN(value) || value < 0) {
      push('Escribe un porcentaje de margen válido (0 o más).', 'error');
      return;
    }
    setSavingRow(rule.id);
    try {
      const updated = await upsertPricingRule(rule.category_id, value);
      setRules((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setEditing((prev) => {
        const next = { ...prev };
        delete next[rule.id];
        return next;
      });
      push('Margen actualizado.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo actualizar el margen', 'error');
    } finally {
      setSavingRow(null);
    }
  };

  const handleDelete = async (rule: PricingRule) => {
    setDeletingId(rule.id);
    try {
      await deletePricingRule(rule.id);
      setRules((prev) => prev.filter((r) => r.id !== rule.id));
      push('Margen quitado: se usará el margen global.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo quitar la configuración', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Márgenes de precio"
        description="Define el margen de ganancia global y por categoría con el que se calculan los precios al importar."
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando márgenes…</span>
        </div>
      ) : (
        <div className="space-y-6">
          <Panel className="p-5">
            <h2 className="mb-3 text-sm font-semibold text-surface-800">Margen global</h2>
            <form onSubmit={handleSaveGlobal} className="flex items-end gap-3">
              <div className="w-40">
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  Margen (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={globalMargin}
                  onChange={(e) => setGlobalMargin(e.target.value)}
                  placeholder="e.g. 35"
                  required
                />
              </div>
              <Button type="submit" disabled={savingGlobal}>
                {savingGlobal && <Spinner className="h-3.5 w-3.5" />}
                Guardar margen global
              </Button>
            </form>
            <p className="mt-2 text-xs text-surface-400">
              Se aplica a toda categoría sin margen propio abajo.
            </p>
          </Panel>

          <Panel className="p-5">
            <h2 className="mb-3 text-sm font-semibold text-surface-800">Márgenes por categoría</h2>

            <form onSubmit={handleAddOverride} className="mb-4 flex flex-wrap items-end gap-3">
              <div className="min-w-[14rem] flex-1">
                <label className="mb-1 block text-xs font-medium text-surface-600">Categoría</label>
                <Select
                  value={newCategoryId}
                  onChange={(e) => setNewCategoryId(e.target.value)}
                >
                  <option value="">Elige una categoría…</option>
                  {availableCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {categoryNameById.get(c.id)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="w-32">
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  Margen (%)
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.1"
                  value={newMargin}
                  onChange={(e) => setNewMargin(e.target.value)}
                  placeholder="e.g. 50"
                />
              </div>
              <Button type="submit" variant="secondary" disabled={savingNew}>
                {savingNew && <Spinner className="h-3.5 w-3.5" />}
                Agregar margen
              </Button>
            </form>

            {overrides.length === 0 ? (
              <EmptyState
                title="Aún no hay márgenes por categoría"
                hint="Todas las categorías usan el margen global."
              />
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-surface-200 text-left text-xs text-surface-500">
                    <th className="py-2 font-medium">Categoría</th>
                    <th className="py-2 font-medium">Margen (%)</th>
                    <th className="py-2 font-medium text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-100">
                  {overrides.map((rule) => {
                    const editValue = editing[rule.id];
                    const isDirty = editValue !== undefined && editValue !== String(rule.margin_percent);
                    return (
                      <tr key={rule.id}>
                        <td className="py-2 text-surface-800">
                          {(rule.category_id && categoryNameById.get(rule.category_id)) ||
                            'Categoría desconocida'}
                        </td>
                        <td className="py-2">
                          <Input
                            type="number"
                            min={0}
                            step="0.1"
                            className="w-28"
                            value={editValue ?? String(rule.margin_percent)}
                            onChange={(e) =>
                              setEditing((prev) => ({ ...prev, [rule.id]: e.target.value }))
                            }
                          />
                        </td>
                        <td className="py-2 text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={!isDirty || savingRow === rule.id}
                              onClick={() => handleUpdateOverride(rule)}
                            >
                              {savingRow === rule.id && <Spinner className="h-3 w-3" />}
                              Guardar
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={deletingId === rule.id}
                              onClick={() => handleDelete(rule)}
                            >
                              {deletingId === rule.id && <Spinner className="h-3 w-3" />}
                              Quitar
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
