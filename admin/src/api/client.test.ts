import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest, AUTH_EXPIRED_EVENT, clearToken, getToken, setToken } from './client';

describe('token storage', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('returns null when no token has been stored', () => {
    expect(getToken()).toBeNull();
  });

  it('stores and retrieves a token under the aish_admin_token key', () => {
    setToken('token-123');
    expect(localStorage.getItem('aish_admin_token')).toBe('token-123');
    expect(getToken()).toBe('token-123');
  });

  it('clears the stored token', () => {
    setToken('token-123');
    clearToken();
    expect(getToken()).toBeNull();
  });
});

describe('apiRequest', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves with parsed JSON on a successful response', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const result = await apiRequest<{ ok: boolean }>('/ping');
    expect(result).toEqual({ ok: true });
  });

  it('sends the stored token as a Bearer Authorization header', async () => {
    setToken('secret-token');
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(JSON.stringify({}), { status: 200 }),
    );

    await apiRequest('/secure');

    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
  });

  it('returns undefined for a 204 No Content response', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(new Response(null, { status: 204 }));

    const result = await apiRequest('/nothing');
    expect(result).toBeUndefined();
  });

  it('clears the token and dispatches AUTH_EXPIRED_EVENT on a 401', async () => {
    setToken('stale-token');
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Unauthorized' }), { status: 401 }),
    );

    const handler = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, handler);

    await expect(apiRequest('/secure')).rejects.toThrow('Tu sesión expiró. Vuelve a iniciar sesión.');
    expect(getToken()).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);

    window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
  });

  it('throws with the server detail message on a non-2xx, non-401 response', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Product not found' }), { status: 404 }),
    );

    await expect(apiRequest('/products/999')).rejects.toThrow('Product not found');
  });

  it('sends a JSON body with the right content type for a POST', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(JSON.stringify({}), { status: 200 }),
    );

    await apiRequest('/things', { method: 'POST', body: { name: 'x' } });

    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
    expect(init.body).toBe(JSON.stringify({ name: 'x' }));
  });

  it('sends a form-encoded body when form is true', async () => {
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      new Response(JSON.stringify({}), { status: 200 }),
    );

    await apiRequest('/auth/login', {
      method: 'POST',
      form: true,
      body: { username: 'a@b.com', password: 'pw' },
    });

    const [, init] = (fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect((init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    );
    expect(init.body).toBe('username=a%40b.com&password=pw');
  });
});
