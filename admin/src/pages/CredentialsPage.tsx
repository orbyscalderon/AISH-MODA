import { useEffect, useMemo, useState } from 'react';
import { deleteCredential, fetchCredentials, upsertCredential } from '@/api/admin';
import { useToast } from '@/context/ToastContext';
import { Modal } from '@/components/Modal';
import {
  Badge,
  Button,
  ErrorBanner,
  Input,
  PageHeader,
  Panel,
  Spinner,
} from '@/components/ui';
import { CREDENTIAL_FIELDS, type ProviderCredential, type Source } from '@/types';

const PROVIDERS: { value: Source; label: string }[] = [
  { value: 'aliexpress', label: 'AliExpress' },
  { value: 'amazon', label: 'Amazon' },
  { value: 'shein', label: 'Shein (RapidAPI)' },
  { value: 'ebay', label: 'eBay (RapidAPI)' },
];

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function CredentialsPage() {
  const { push } = useToast();
  const [credentials, setCredentials] = useState<ProviderCredential[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingProvider, setEditingProvider] = useState<Source | null>(null);
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deletingProvider, setDeletingProvider] = useState<Source | null>(null);

  const credentialByProvider = useMemo(() => {
    const map = new Map<Source, ProviderCredential>();
    credentials.forEach((c) => map.set(c.provider, c));
    return map;
  }, [credentials]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCredentials();
      setCredentials(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load credentials');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const openForm = (provider: Source) => {
    setEditingProvider(provider);
    const fields = CREDENTIAL_FIELDS[provider];
    setFormValues(Object.fromEntries(fields.map((f) => [f.key, ''])));
  };

  const closeForm = () => {
    setEditingProvider(null);
    setFormValues({});
  };

  const handleSave = async () => {
    if (!editingProvider) return;
    const fields = CREDENTIAL_FIELDS[editingProvider];
    const filled = fields.every((f) => formValues[f.key]?.trim());
    if (!filled) {
      push('Fill in all fields before saving.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = Object.fromEntries(
        fields.map((f) => [f.key, formValues[f.key].trim()]),
      );
      const updated = await upsertCredential(editingProvider, payload);
      setCredentials((prev) => [
        updated,
        ...prev.filter((c) => c.provider !== updated.provider),
      ]);
      push(`Credentials saved for ${editingProvider}.`, 'success');
      closeForm();
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to save credentials', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (provider: Source) => {
    setDeletingProvider(provider);
    try {
      await deleteCredential(provider);
      setCredentials((prev) => prev.filter((c) => c.provider !== provider));
      push(`Override removed — ${provider} will use .env configuration.`, 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'Failed to remove override', 'error');
    } finally {
      setDeletingProvider(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Credentials"
        description="Store encrypted provider API credentials in the database, overriding the backend's .env defaults without a restart."
      />

      {error && (
        <div className="mb-4">
          <ErrorBanner message={error} />
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 py-10 justify-center text-surface-500">
          <Spinner className="h-5 w-5" />
          <span className="text-sm">Loading credentials…</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {PROVIDERS.map((p) => {
            const record = credentialByProvider.get(p.value);
            const isConfigured = Boolean(record?.is_active);
            return (
              <Panel key={p.value} className="p-4">
                <div className="mb-3 flex items-center justify-between">
                  <p className="text-sm font-semibold text-surface-900">{p.label}</p>
                  <Badge tone={isConfigured ? 'success' : 'neutral'}>
                    {isConfigured ? 'DB override' : '.env default'}
                  </Badge>
                </div>

                <p className="mb-3 text-xs text-surface-500">
                  {isConfigured && record
                    ? `Configured via database. Last updated ${formatDate(record.updated_at)}.`
                    : 'Using credentials from the backend .env file. No database override stored.'}
                </p>

                <div className="mb-3 space-y-1">
                  {CREDENTIAL_FIELDS[p.value].map((f) => (
                    <div key={f.key} className="flex items-center justify-between text-xs">
                      <span className="text-surface-400">{f.label}</span>
                      <span className="font-mono text-surface-500">
                        {isConfigured ? '•••• configured' : '— not set —'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openForm(p.value)}>
                    {isConfigured ? 'Replace credentials' : 'Add credentials'}
                  </Button>
                  {isConfigured && (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={deletingProvider === p.value}
                      onClick={() => handleDelete(p.value)}
                    >
                      {deletingProvider === p.value && <Spinner className="h-3 w-3" />}
                      Remove
                    </Button>
                  )}
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {editingProvider && (
        <Modal
          title={`${PROVIDERS.find((p) => p.value === editingProvider)?.label} credentials`}
          onClose={closeForm}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={closeForm} disabled={saving}>
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving && <Spinner className="h-3.5 w-3.5" />}
                Save credentials
              </Button>
            </div>
          }
        >
          <div className="space-y-3">
            <p className="text-xs text-surface-500">
              Values are encrypted at rest and never displayed once saved. Enter new values below
              to {credentialByProvider.get(editingProvider)?.is_active ? 'replace the current' : 'set an'} override.
            </p>
            {CREDENTIAL_FIELDS[editingProvider].map((f) => (
              <div key={f.key}>
                <label className="mb-1 block text-xs font-medium text-surface-600">
                  {f.label}
                </label>
                <Input
                  type="password"
                  autoComplete="off"
                  value={formValues[f.key] ?? ''}
                  onChange={(e) =>
                    setFormValues((prev) => ({ ...prev, [f.key]: e.target.value }))
                  }
                  placeholder={
                    credentialByProvider.get(editingProvider)?.is_active
                      ? '•••• configured'
                      : `Enter ${f.label.toLowerCase()}`
                  }
                />
              </div>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}
