import { apiRequest } from './client';
import type { LoginResponse, TwoFactorSetupResponse, User } from '@/types';

/**
 * If the account has 2FA enabled, omitting `totp_code` (or sending a wrong one) fails with a
 * 401 whose `detail` is exactly TWO_FACTOR_REQUIRED_DETAIL — see LoginPage for how that's used
 * to reveal the code field and resubmit all three fields together.
 */
export const TWO_FACTOR_REQUIRED_DETAIL = 'Se requiere código de autenticación de dos factores';

export function login(
  username: string,
  password: string,
  totp_code?: string,
): Promise<LoginResponse> {
  const body: Record<string, string> = { username, password };
  if (totp_code) body.totp_code = totp_code;
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    form: true,
    body,
  });
}

export function fetchMe(): Promise<User> {
  return apiRequest<User>('/auth/me');
}

/** Generates a new TOTP secret. Only returned this once — the backend never exposes it again. */
export function setup2FA(): Promise<TwoFactorSetupResponse> {
  return apiRequest<TwoFactorSetupResponse>('/auth/2fa/setup', { method: 'POST' });
}

/** Confirms the authenticator app was set up correctly and turns 2FA on. */
export function enable2FA(code: string): Promise<void> {
  return apiRequest<void>('/auth/2fa/enable', {
    method: 'POST',
    body: { code },
  });
}

export function disable2FA(code: string): Promise<void> {
  return apiRequest<void>('/auth/2fa/disable', {
    method: 'POST',
    body: { code },
  });
}
