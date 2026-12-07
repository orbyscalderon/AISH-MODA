import { useEffect, useState } from 'react';
import { createCoupon, deleteCoupon, fetchCoupons, updateCoupon } from '@/api/admin';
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
} from '@/components/ui';
import type { Coupon, DiscountType } from '@/types';

interface CouponFormState {
  code: string;
  discount_type: DiscountType;
  discount_value: string;
  min_order_amount: string;
  max_uses: string;
  expires_at: string;
  is_active: boolean;
}

const EMPTY_FORM: CouponFormState = {
  code: '',
  discount_type: 'percent',
  discount_value: '',
  min_order_amount: '',
  max_uses: '',
  expires_at: '',
  is_active: true,
};

function formatMoney(value: string | number): string {
  const n = typeof value === 'string' ? Number(value) : value;
  return `$${Number.isFinite(n) ? n.toFixed(2) : '0.00'}`;
}

function formatDiscount(coupon: Coupon): string {
  return coupon.discount_type === 'percent'
    ? `${Number(coupon.discount_value)}%`
    : formatMoney(coupon.discount_value);
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

/** `YYYY-MM-DDTHH:mm` for an <input type="datetime-local">, from an ISO timestamp. */
function toDatetimeLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDraft(coupon: Coupon): CouponFormState {
  return {
    code: coupon.code,
    discount_type: coupon.discount_type,
    discount_value: String(coupon.discount_value),
    min_order_amount: coupon.min_order_amount != null ? String(coupon.min_order_amount) : '',
    max_uses: coupon.max_uses != null ? String(coupon.max_uses) : '',
    expires_at: coupon.expires_at ? toDatetimeLocal(coupon.expires_at) : '',
    is_active: coupon.is_active,
  };
}

export function CouponsPage() {
  const { push } = useToast();
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editing, setEditing] = useState<Coupon | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [form, setForm] = useState<CouponFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCoupons();
      setCoupons(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los cupones');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setCreatingNew(true);
  };

  const openEdit = (coupon: Coupon) => {
    setForm(toDraft(coupon));
    setEditing(coupon);
  };

  const closeModal = () => {
    setCreatingNew(false);
    setEditing(null);
    setForm(EMPTY_FORM);
  };

  const isOpen = creatingNew || editing !== null;

  const handleSave = async () => {
    if (!form.code.trim() && creatingNew) {
      push('Escribe un código de cupón.', 'error');
      return;
    }
    const discountValue = Number(form.discount_value);
    if (Number.isNaN(discountValue) || discountValue <= 0) {
      push('Escribe un descuento válido mayor que 0.', 'error');
      return;
    }
    if (form.max_uses.trim() && (!Number.isInteger(Number(form.max_uses)) || Number(form.max_uses) < 1)) {
      push('Los usos máximos deben ser un número entero de 1 o más.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (creatingNew) {
        const created = await createCoupon({
          code: form.code.trim(),
          discount_type: form.discount_type,
          discount_value: form.discount_value.trim(),
          min_order_amount: form.min_order_amount.trim() || undefined,
          max_uses: form.max_uses.trim() ? Number(form.max_uses) : undefined,
          expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : undefined,
          is_active: form.is_active,
        });
        setCoupons((prev) => [created, ...prev]);
        push(`Cupón ${created.code} creado.`, 'success');
      } else if (editing) {
        const updated = await updateCoupon(editing.id, {
          discount_type: form.discount_type,
          discount_value: form.discount_value.trim(),
          min_order_amount: form.min_order_amount.trim() || null,
          max_uses: form.max_uses.trim() ? Number(form.max_uses) : null,
          expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
          is_active: form.is_active,
        });
        setCoupons((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
        push(`Cupón ${updated.code} actualizado.`, 'success');
      }
      closeModal();
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo guardar el cupón', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (coupon: Coupon) => {
    setTogglingId(coupon.id);
    try {
      const updated = await updateCoupon(coupon.id, { is_active: !coupon.is_active });
      setCoupons((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      push(`Cupón ${updated.code} ${updated.is_active ? 'activado' : 'desactivado'}.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo actualizar el cupón', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (coupon: Coupon) => {
    setDeletingId(coupon.id);
    try {
      await deleteCoupon(coupon.id);
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      push(`Cupón ${coupon.code} eliminado.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo eliminar el cupón', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Cupones"
        description="Crea y administra cupones de descuento que los clientes usan al pagar."
        actions={
          <Button size="sm" onClick={openCreate}>
            Nuevo cupón
          </Button>
        }
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Cargando cupones…</span>
        </div>
      ) : coupons.length === 0 ? (
        <EmptyState title="Aún no hay cupones" hint="Crea uno para empezar." />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left text-xs text-surface-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Código</th>
                  <th className="px-4 py-2 font-medium">Descuento</th>
                  <th className="px-4 py-2 font-medium">Pedido mínimo</th>
                  <th className="px-4 py-2 font-medium">Usos</th>
                  <th className="px-4 py-2 font-medium">Vence</th>
                  <th className="px-4 py-2 font-medium">Estado</th>
                  <th className="px-4 py-2 font-medium text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {coupons.map((coupon) => (
                  <tr key={coupon.id}>
                    <td className="px-4 py-2 font-mono text-xs font-medium text-surface-800">
                      {coupon.code}
                    </td>
                    <td className="px-4 py-2 text-surface-700">{formatDiscount(coupon)}</td>
                    <td className="px-4 py-2 text-surface-600">
                      {coupon.min_order_amount ? formatMoney(coupon.min_order_amount) : '—'}
                    </td>
                    <td className="px-4 py-2 text-surface-600">
                      {coupon.used_count} / {coupon.max_uses ?? '∞'}
                    </td>
                    <td className="px-4 py-2 text-surface-600">
                      {coupon.expires_at ? formatDate(coupon.expires_at) : 'Sin expiración'}
                    </td>
                    <td className="px-4 py-2">
                      <button
                        onClick={() => handleToggleActive(coupon)}
                        disabled={togglingId === coupon.id}
                        className="disabled:opacity-50"
                      >
                        <Badge tone={coupon.is_active ? 'success' : 'neutral'}>
                          {togglingId === coupon.id && <Spinner className="h-2.5 w-2.5" />}
                          {coupon.is_active ? 'Activo' : 'Inactivo'}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(coupon)}>
                          Editar
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={deletingId === coupon.id}
                          onClick={() => handleDelete(coupon)}
                        >
                          {deletingId === coupon.id && <Spinner className="h-3 w-3" />}
                          Eliminar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {isOpen && (
        <Modal
          title={creatingNew ? 'Nuevo cupón' : `Editar ${editing?.code}`}
          onClose={closeModal}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeModal} disabled={saving}>
                Cancelar
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Spinner className="h-3.5 w-3.5" />}
                {creatingNew ? 'Crear cupón' : 'Guardar cambios'}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Código</label>
              <Input
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="e.g. WELCOME10"
                disabled={!creatingNew}
              />
              {creatingNew && (
                <p className="mt-1 text-xs text-surface-400">
                  Se guarda en mayúsculas sin importar cómo lo escribas.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Tipo</label>
                <Select
                  value={form.discount_type}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, discount_type: e.target.value as DiscountType }))
                  }
                >
                  <option value="percent">Porcentaje (%)</option>
                  <option value="fixed">Monto fijo ($)</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  Value {form.discount_type === 'percent' ? '(%)' : '($)'}
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.discount_value}
                  onChange={(e) => setForm((f) => ({ ...f, discount_value: e.target.value }))}
                  placeholder={form.discount_type === 'percent' ? 'e.g. 20' : 'e.g. 5.00'}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  Monto mínimo del pedido
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.min_order_amount}
                  onChange={(e) => setForm((f) => ({ ...f, min_order_amount: e.target.value }))}
                  placeholder="Opcional"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Usos máximos</label>
                <Input
                  type="number"
                  min={1}
                  step="1"
                  value={form.max_uses}
                  onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))}
                  placeholder="Ilimitado"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">
                Fecha de vencimiento
              </label>
              <Input
                type="datetime-local"
                value={form.expires_at}
                onChange={(e) => setForm((f) => ({ ...f, expires_at: e.target.value }))}
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-surface-700">
              <input
                type="checkbox"
                className="h-3.5 w-3.5 rounded border-surface-300"
                checked={form.is_active}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
              />
              Activo
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
