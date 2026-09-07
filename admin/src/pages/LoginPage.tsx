import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { TWO_FACTOR_REQUIRED_DETAIL } from '@/api/auth';
import { useAuth } from '@/context/AuthContext';
import { Button, Input, Spinner } from '@/components/ui';

export function LoginPage() {
  const { login, status } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [needsTotp, setNeedsTotp] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'authenticated') return <Navigate to="/" replace />;
  if (status === 'forbidden') return <Navigate to="/access-denied" replace />;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password, needsTotp ? totpCode : undefined);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login failed';
      if (message === TWO_FACTOR_REQUIRED_DETAIL) {
        // First pass (no code yet): just reveal the field, no need to alarm the user.
        // Second pass (code already sent): the backend returns this same detail for a wrong
        // code too, so surface it as an invalid-code error and let them retry.
        if (needsTotp) {
          setError('Código incorrecto. Inténtalo de nuevo.');
        } else {
          setNeedsTotp(true);
        }
        setTotpCode('');
      } else {
        setError(message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-surface-50 px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-accent-500 text-lg font-bold text-white">
            A
          </div>
          <h1 className="text-lg font-semibold text-surface-900">Tienda Abelina</h1>
          <p className="text-sm text-surface-500">Admin backoffice sign in</p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-lg border border-surface-200 bg-white p-6 shadow-panel"
        >
          <div>
            <label htmlFor="email" className="mb-1 block text-xs font-medium text-surface-600">
              Email
            </label>
            <Input
              id="email"
              type="email"
              autoComplete="username"
              required
              disabled={needsTotp}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@tiendaabelina.com"
            />
          </div>
          <div>
            <label htmlFor="password" className="mb-1 block text-xs font-medium text-surface-600">
              Password
            </label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={needsTotp}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          {needsTotp && (
            <div>
              <label htmlFor="totp" className="mb-1 block text-xs font-medium text-surface-600">
                Código de autenticación (6 dígitos)
              </label>
              <Input
                id="totp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoFocus
                required
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                placeholder="000000"
              />
              <p className="mt-1 text-xs text-surface-400">
                Ingresa el código de tu app de autenticación para {email}.
              </p>
            </div>
          )}

          {error && (
            <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Spinner />}
            {needsTotp ? 'Verify and sign in' : 'Sign in'}
          </Button>

          {needsTotp && (
            <button
              type="button"
              onClick={() => {
                setNeedsTotp(false);
                setTotpCode('');
                setError(null);
              }}
              className="w-full text-center text-xs text-surface-400 hover:text-surface-600"
            >
              Back to email and password
            </button>
          )}
        </form>

        <p className="mt-4 text-center text-xs text-surface-400">
          Admin accounts are provisioned via the backend CLI. Contact an engineer if you need
          access.
        </p>
      </div>
    </div>
  );
}
