import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { fetchMe, login as loginRequest } from '@/api/auth';
import { AUTH_EXPIRED_EVENT, clearToken, getToken, setToken } from '@/api/client';
import type { User } from '@/types';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated' | 'forbidden';

interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  error: string | null;
  login: (email: string, password: string, totpCode?: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [error, setError] = useState<string | null>(null);

  const loadMe = useCallback(async () => {
    if (!getToken()) {
      setStatus('unauthenticated');
      return;
    }
    try {
      const me = await fetchMe();
      if (!me.is_admin) {
        setUser(me);
        setStatus('forbidden');
        return;
      }
      setUser(me);
      setStatus('authenticated');
    } catch {
      clearToken();
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => {
    const handler = () => {
      setUser(null);
      setStatus('unauthenticated');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handler);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, handler);
  }, []);

  const login = useCallback(async (email: string, password: string, totpCode?: string) => {
    setError(null);
    try {
      const res = await loginRequest(email, password, totpCode);
      setToken(res.access_token);
      await loadMe();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo iniciar sesión';
      setError(message);
      throw err;
    }
  }, [loadMe]);

  const logout = useCallback(() => {
    clearToken();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  const value = useMemo(
    () => ({ user, status, error, login, logout }),
    [user, status, error, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
