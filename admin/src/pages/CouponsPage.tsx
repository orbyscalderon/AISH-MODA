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
      setError(err instanceof Error ? err.message : 'Failed to load coupons');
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
      push('Enter a coupon code.', 'error');
      return;
    }
    const discountValue = Number(form.discount_value);
    if (Number.isNaN(discountValue) || discountValue <= 0) {
      push('Enter a valid discount value greater than 0.', 'error');
      return;
    }
    if (form.max_uses.trim() && (!Number.isInteger(Number(form.max_uses)) || Number(form.max_uses) < 1)) {
      push('Max uses must be a whole number of 1 or more.', 'error');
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
        push(`Coupon ${created.code} created.`, 'success');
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
        push(`Coupon ${updated.code} updated.`, 'success');
      }
      closeModal();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to save coupon', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (coupon: Coupon) => {
    setTogglingId(coupon.id);
    try {
      const updated = await updateCoupon(coupon.id, { is_active: !coupon.is_active });
      setCoupons((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
      push(`Coupon ${updated.code} ${updated.is_active ? 'activated' : 'deactivated'}.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to update coupon', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async (coupon: Coupon) => {
    setDeletingId(coupon.id);
    try {
      await deleteCoupon(coupon.id);
      setCoupons((prev) => prev.filter((c) => c.id !== coupon.id));
      push(`Coupon ${coupon.code} deleted.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to delete coupon', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Coupons"
        description="Create and manage discount coupons customers can redeem at checkout."
        actions={
          <Button size="sm" onClick={openCreate}>
            New coupon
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
          <span className="text-sm">Loading coupons…</span>
        </div>
      ) : coupons.length === 0 ? (
        <EmptyState title="No coupons yet" hint="Create one to get started." />
      ) : (
        <Panel className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left text-xs text-surface-500">
                <tr>
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Discount</th>
                  <th className="px-4 py-2 font-medium">Min order</th>
                  <th className="px-4 py-2 font-medium">Uses</th>
                  <th className="px-4 py-2 font-medium">Expires</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium text-right">Actions</th>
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
                          {coupon.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      </button>
                    </td>
                    <td className="px-4 py-2 text-right">
                      <div className="inline-flex gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openEdit(coupon)}>
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={deletingId === coupon.id}
                          onClick={() => handleDelete(coupon)}
                        >
                          {deletingId === coupon.id && <Spinner className="h-3 w-3" />}
                          Delete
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
          title={creatingNew ? 'New coupon' : `Edit ${editing?.code}`}
          onClose={closeModal}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeModal} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Spinner className="h-3.5 w-3.5" />}
                {creatingNew ? 'Create coupon' : 'Save changes'}
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">Code</label>
              <Input
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="e.g. WELCOME10"
                disabled={!creatingNew}
              />
              {creatingNew && (
                <p className="mt-1 text-xs text-surface-400">
                  Will be stored uppercase regardless of what you type here.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Type</label>
                <Select
                  value={form.discount_type}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, discount_type: e.target.value as DiscountType }))
                  }
                >
                  <option value="percent">Percent (%)</option>
                  <option value="fixed">Fixed amount ($)</option>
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
                  Min order amount
                </label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.min_order_amount}
                  onChange={(e) => setForm((f) => ({ ...f, min_order_amount: e.target.value }))}
                  placeholder="Optional"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-surface-600">Max uses</label>
                <Input
                  type="number"
                  min={1}
                  step="1"
                  value={form.max_uses}
                  onChange={(e) => setForm((f) => ({ ...f, max_uses: e.target.value }))}
                  placeholder="Unlimited"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-surface-600">
                Expiration date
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
              Active
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
