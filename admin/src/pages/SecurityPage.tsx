import { useState, type FormEvent } from 'react';
import { disable2FA, enable2FA, setup2FA } from '@/api/auth';
import { useToast } from '@/context/ToastContext';
import { Button, Input, PageHeader, Panel, Spinner } from '@/components/ui';
import type { TwoFactorSetupResponse } from '@/types';

export function SecurityPage() {
  const { push } = useToast();

  const [secretInfo, setSecretInfo] = useState<TwoFactorSetupResponse | null>(null);
  const [generating, setGenerating] = useState(false);
  const [enableCode, setEnableCode] = useState('');
  const [enabling, setEnabling] = useState(false);

  const [disableCode, setDisableCode] = useState('');
  const [disabling, setDisabling] = useState(false);

  const handleGenerateSecret = async () => {
    setGenerating(true);
    try {
      const res = await setup2FA();
      setSecretInfo(res);
      setEnableCode('');
      push('Secreto generado. Guárdalo en tu app de autenticación antes de continuar.', 'success');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo generar el secreto 2FA', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleEnable = async (e: FormEvent) => {
    e.preventDefault();
    if (!enableCode.trim()) {
      push('Escribe el código de 6 dígitos de tu app autenticadora.', 'error');
      return;
    }
    setEnabling(true);
    try {
      await enable2FA(enableCode.trim());
      push('2FA activado correctamente.', 'success');
      setSecretInfo(null);
      setEnableCode('');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo activar 2FA', 'error');
    } finally {
      setEnabling(false);
    }
  };

  const handleDisable = async (e: FormEvent) => {
    e.preventDefault();
    if (!disableCode.trim()) {
      push('Escribe el código de 6 dígitos de tu app autenticadora.', 'error');
      return;
    }
    setDisabling(true);
    try {
      await disable2FA(disableCode.trim());
      push('2FA desactivado.', 'success');
      setDisableCode('');
    } catch (err) {
      push(err instanceof Error ? err.message : 'No se pudo desactivar 2FA', 'error');
    } finally {
      setDisabling(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Seguridad"
        description="Administra la autenticación de dos factores (2FA) de tu cuenta de administrador."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel className="p-5">
          <h2 className="mb-1 text-sm font-semibold text-surface-800">Activar 2FA</h2>
          <p className="mb-4 text-xs text-surface-500">
            Genera un secreto, agrégalo a tu app de autenticación (Google Authenticator, Authy,
            etc.) y confirma con el código de 6 dígitos que genere para activar 2FA en esta
            cuenta.
          </p>

          <Button size="sm" variant="secondary" onClick={handleGenerateSecret} disabled={generating}>
            {generating && <Spinner className="h-3.5 w-3.5" />}
            {secretInfo ? 'Generar nuevo secreto' : 'Generar secreto'}
          </Button>

          {secretInfo && (
            <div className="mt-4 space-y-3 border-t border-surface-100 pt-4">
              <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-700">
                Este secreto solo se muestra una vez. Guárdalo en tu app de autenticación antes
                de salir de esta página — no podrás volver a verlo.
              </p>
              <div>
                <p className="mb-1 text-xs font-medium text-surface-600">Secreto (entrada manual)</p>
                <p className="break-all rounded-md border border-surface-200 bg-surface-50 px-3 py-2 font-mono text-sm text-surface-900">
                  {secretInfo.secret}
                </p>
              </div>
              <div>
                <p className="mb-1 text-xs font-medium text-surface-600">Provisioning URI</p>
                <p className="break-all rounded-md border border-surface-200 bg-surface-50 px-3 py-2 font-mono text-xs text-surface-500">
                  {secretInfo.provisioning_uri}
                </p>
              </div>

              <form onSubmit={handleEnable} className="flex items-end gap-3">
                <div className="w-40">
                  <label className="mb-1 block text-xs font-medium text-surface-600">
                    Código de verificación
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={enableCode}
                    onChange={(e) => setEnableCode(e.target.value)}
                    placeholder="000000"
                  />
                </div>
                <Button type="submit" size="sm" disabled={enabling}>
                  {enabling && <Spinner className="h-3.5 w-3.5" />}
                  Activar 2FA
                </Button>
              </form>
            </div>
          )}
        </Panel>

        <Panel className="p-5">
          <h2 className="mb-1 text-sm font-semibold text-surface-800">Desactivar 2FA</h2>
          <p className="mb-4 text-xs text-surface-500">
            Si esta cuenta ya tiene 2FA activo, ingresa un código actual de tu app de
            autenticación para desactivarlo.
          </p>
          <form onSubmit={handleDisable} className="flex items-end gap-3">
            <div className="w-40">
              <label className="mb-1 block text-xs font-medium text-surface-600">
                Código de verificación
              </label>
              <Input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="000000"
              />
            </div>
            <Button type="submit" variant="danger" size="sm" disabled={disabling}>
              {disabling && <Spinner className="h-3.5 w-3.5" />}
              Desactivar 2FA
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
