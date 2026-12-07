import type { ApiError } from '@/types';

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api/v1';

const TOKEN_KEY = 'aish_admin_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

/** Fired whenever a request comes back 401 (missing/expired token) so the app can force a re-login. */
export const AUTH_EXPIRED_EVENT = 'aish-admin-auth-expired';

export class ApiRequestError extends Error implements ApiError {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  /** Send as application/x-www-form-urlencoded instead of JSON. */
  form?: boolean;
  query?: Record<string, string | number | undefined | null>;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(
    `${API_BASE_URL.replace(/\/$/, '')}${path}`,
    window.location.origin,
  );
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }
  // If API_BASE_URL is relative (e.g. /api/v1) URL() resolves against origin;
  // return just pathname+search so it still works behind the nginx proxy.
  if (!/^https?:\/\//i.test(API_BASE_URL)) {
    return `${url.pathname}${url.search}`;
  }
  return url.toString();
}

async function extractErrorMessage(res: Response): Promise<string> {
  try {
    const data = await res.clone().json();
    if (typeof data?.detail === 'string') return data.detail;
    if (Array.isArray(data?.detail)) {
      return data.detail.map((d: { msg?: string }) => d.msg).join('; ');
    }
    return JSON.stringify(data);
  } catch {
    try {
      const text = await res.text();
      return text || res.statusText;
    } catch {
      return res.statusText || `HTTP ${res.status}`;
    }
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, form = false, query } = options;
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload: BodyInit | undefined;
  if (body !== undefined) {
    if (form) {
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
      payload = new URLSearchParams(body as Record<string, string>).toString();
    } else {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
  }

  const res = await fetch(buildUrl(path, query), {
    method,
    headers,
    body: payload,
  });

  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    throw new ApiRequestError(401, 'Tu sesión expiró. Vuelve a iniciar sesión.');
  }

  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new ApiRequestError(res.status, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

/** Downloads a binary/file response (e.g. a CSV export) with the same auth header
 * apiRequest sends — a plain `<a href>` can't attach an Authorization header, so
 * callers that need one must go through fetch() directly, as this does. */
export async function apiDownload(
  path: string,
): Promise<{ blob: Blob; filename: string | null }> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(buildUrl(path), { headers });

  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    throw new ApiRequestError(401, 'Tu sesión expiró. Vuelve a iniciar sesión.');
  }
  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new ApiRequestError(res.status, message);
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const blob = await res.blob();
  return { blob, filename: match ? match[1] : null };
}

/** Uploads a file as multipart/form-data under the `file` field (e.g. a CSV
 * import) — apiRequest always sends JSON, so this goes through fetch() directly. */
export async function apiUploadFile<T>(path: string, file: File): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(buildUrl(path), { method: 'POST', headers, body: formData });

  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
    throw new ApiRequestError(401, 'Tu sesión expiró. Vuelve a iniciar sesión.');
  }
  if (!res.ok) {
    const message = await extractErrorMessage(res);
    throw new ApiRequestError(res.status, message);
  }

  return (await res.json()) as T;
}
