import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, api, onSessionRefreshed, refreshSession, setAccessToken } from '../lib/api';
import type { AuthUser, SessionPayload } from '../lib/auth';
import { setAuthNotice } from '../lib/auth';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

export interface ProfileUpdate {
  name?: string;
  title?: string | null;
  company?: string | null;
  bio?: string | null;
  persona?: string | null;
  industries?: string[];
  topics?: string[];
  language?: string | null;
  location?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<AuthUser>;
  signup: (input: {
    name: string;
    email: string;
    password: string;
    role: 'user' | 'mentor';
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (patch: ProfileUpdate) => Promise<AuthUser>;
  uploadAvatar: (file: File) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applySession(session: SessionPayload): AuthUser {
  setAccessToken(session.accessToken);
  return session.user;
}

/** Removes one-off auth tokens from the address bar without a reload. */
function cleanAuthParams(params: string[]): void {
  if (typeof window === 'undefined') return;
  const current = new URL(window.location.href);
  let changed = false;
  for (const param of params) {
    if (current.searchParams.has(param)) {
      current.searchParams.delete(param);
      changed = true;
    }
  }
  if (changed) {
    const next = `${current.pathname}${current.search}${current.hash}`;
    window.history.replaceState({}, '', next);
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  // Keep the UI in sync when the API client silently rotates the session.
  useEffect(() => onSessionRefreshed((session) => setUser(session.user)), []);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const params = new URLSearchParams(window.location.search);
      const verifyToken = params.get('verifyEmail');
      const resetToken = params.get('resetToken');

      // Do not keep one-off tokens in the URL or browser history.
      if (verifyToken) cleanAuthParams(['verifyEmail']);
      if (resetToken) {
        // The AuthScreen picks this up before it is removed.
        window.sessionStorage.setItem('link-reset-token', resetToken);
        cleanAuthParams(['resetToken']);
      }

      if (verifyToken) {
        try {
          await api.post('/auth/verify-email', { token: verifyToken }, { retry: false });
          setAuthNotice('Email verified. You can now log in.');
        } catch {
          // A stale link should not block the app from loading.
          setAuthNotice('That verification link is invalid or has expired.');
        }
      }

      const session = await refreshSession();
      if (cancelled) return;

      if (session) {
        setUser(session.user);
        setStatus('authenticated');
      } else {
        setStatus('anonymous');
      }
    };

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await api.post<SessionPayload>('/auth/login', { email, password });
    const next = applySession(session);
    setUser(next);
    setStatus('authenticated');
    return next;
  }, []);

  const signup = useCallback(
    async (input: { name: string; email: string; password: string; role: 'user' | 'mentor' }) => {
      const session = await api.post<SessionPayload>('/auth/signup', input);
      const next = applySession(session);
      setUser(next);
      setStatus('authenticated');
      return next;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {}, { retry: false });
    } catch (error) {
      // Signing out locally must succeed even if the network call fails.
      if (!(error instanceof ApiError)) throw error;
    } finally {
      setAccessToken(null);
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await api.post('/auth/forgot-password', { email }, { retry: false });
  }, []);

  const resetPassword = useCallback(async (token: string, password: string) => {
    await api.post('/auth/reset-password', { token, password }, { retry: false });
    window.sessionStorage.removeItem('link-reset-token');
  }, []);

  const refreshUser = useCallback(async () => {
    const data = await api.get<{ user: AuthUser }>('/auth/me');
    setUser(data.user);
  }, []);

  const updateProfile = useCallback(async (patch: ProfileUpdate) => {
    const data = await api.patch<{ user: AuthUser }>('/users/me', patch);
    setUser(data.user);
    return data.user;
  }, []);

  const uploadAvatar = useCallback(async (file: File) => {
    const form = new FormData();
    form.append('avatar', file);
    const data = await api.post<{ user: AuthUser }>('/users/me/avatar', form);
    setUser(data.user);
    return data.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      login,
      signup,
      logout,
      forgotPassword,
      resetPassword,
      refreshUser,
      updateProfile,
      uploadAvatar,
    }),
    [
      user,
      status,
      login,
      signup,
      logout,
      forgotPassword,
      resetPassword,
      refreshUser,
      updateProfile,
      uploadAvatar,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return context;
}
