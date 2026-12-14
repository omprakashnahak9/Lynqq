import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, api, onSessionExpired, onSessionRefreshed, refreshSession, setAccessToken } from '../lib/api';
import { ensurePushSubscription, requestNotificationPermissionSync } from '../lib/push';
import type {
  AuthUser,
  ResendVerificationResult,
  SessionPayload,
  SignupVerificationRequired,
} from '../lib/auth';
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
    phoneCountry: string;
    phoneNumber: string;
  }) => Promise<AuthUser | SignupVerificationRequired>;
  resendVerificationEmail: (email: string) => Promise<ResendVerificationResult>;
  verifyEmail: (email: string, code: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (token: string, password: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (patch: ProfileUpdate) => Promise<AuthUser>;
  uploadAvatar: (file: File) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const HAD_SESSION_KEY = 'lynqq-had-session';
const USER_CACHE_KEY = 'lynqq-user-cache';

function applySession(session: SessionPayload): AuthUser {
  setAccessToken(session.accessToken);
  try {
    window.localStorage.setItem(HAD_SESSION_KEY, '1');
  } catch {
    // Storage unavailable (private mode): session still works in-memory.
  }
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

  // Persist the user snapshot so reopening the app can render the workspace
  // INSTANTLY (optimistic boot) while the session refresh validates against
  // a possibly cold/sleeping server in the background.
  useEffect(() => {
    try {
      if (user) {
        window.localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
      } else {
        window.localStorage.removeItem(USER_CACHE_KEY);
      }
    } catch {
      // Storage unavailable (private mode): fall back to slow-path boot.
    }
  }, [user]);

  const sessionExpiredRef = React.useRef(false);

  // Single-device sessions: when the server revokes this device's session
  // (new login elsewhere), drop back to the signed-out UI immediately.
  // Functional updates only — a stale `status` closure here previously left
  // the workspace mounted, looping 401s from its polling intervals forever.
  useEffect(
    () =>
      onSessionExpired(() => {
        sessionExpiredRef.current = true;
        setUser(null);
        setStatus((current) => (current === 'authenticated' ? 'anonymous' : current));
      }),
    [],
  );

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      const params = new URLSearchParams(window.location.search);
      const resetToken = params.get('resetToken');
      const legacyVerificationLink = params.has('verifyEmail');

      if (resetToken) {
        // The AuthScreen picks this up before it is removed.
        window.sessionStorage.setItem('lynqq-reset-token', resetToken);
        cleanAuthParams(['resetToken']);
      }
      if (legacyVerificationLink) cleanAuthParams(['verifyEmail']);

      // Only probe the refresh endpoint when this browser has held a session
      // before — otherwise every logged-out page load logs a noisy 401.
      let hadSession = false;
      let cachedUser: AuthUser | null = null;
      try {
        hadSession = window.localStorage.getItem(HAD_SESSION_KEY) === '1';
        if (hadSession) {
          const raw = window.localStorage.getItem(USER_CACHE_KEY);
          if (raw) cachedUser = JSON.parse(raw) as AuthUser;
        }
      } catch {
        hadSession = false;
      }

      // Optimistic boot: render the workspace from the cached snapshot right
      // away instead of holding the loading screen hostage to a cold server
      // (10–30s on the free tier). The refresh below validates/revokes.
      if (cachedUser) {
        setUser(cachedUser);
        setStatus('authenticated');
      }

      const session = hadSession ? await refreshSession() : null;
      if (session) {
        applySession(session);
        // Returning user: refresh the push subscription silently (no prompt).
        void ensurePushSubscription();
      }
      if (cancelled) return;

      if (session) {
        setUser(session.user);
        setStatus('authenticated');
      } else if (sessionExpiredRef.current) {
        // Server definitively rejected the refresh (401): stay signed out.
        setUser(null);
        setStatus('anonymous');
      } else if (!cachedUser) {
        if (legacyVerificationLink) {
          setAuthNotice('Email verification now uses a code. Sign in to request one.');
        }
        setStatus('anonymous');
      }
      // else: network still down after retries — keep the optimistic cached
      // session; data loads will surface errors and recover when it wakes.
    };

    void bootstrap();

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    // Fire the permission prompt while the tap is still fresh — after the
    // network await below, mobile browsers would suppress it.
    requestNotificationPermissionSync();
    const session = await api.post<SessionPayload>('/auth/login', { email, password });
    const next = applySession(session);
    void ensurePushSubscription({ requestPermission: true });
    setUser(next);
    setStatus('authenticated');
    return next;
  }, []);

  const signup = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      role: 'user' | 'mentor';
      phoneCountry: string;
      phoneNumber: string;
    }) => {
      requestNotificationPermissionSync();
      const session = await api.post<SessionPayload | SignupVerificationRequired>(
        '/auth/signup',
        input,
      );
      if ('verificationRequired' in session) return session;
      const next = applySession(session);
      void ensurePushSubscription({ requestPermission: true });
      setUser(next);
      setStatus('authenticated');
      return next;
    },
    [],
  );

  const resendVerificationEmail = useCallback(async (email: string) => {
    return api.post<ResendVerificationResult>('/auth/resend-verification', { email }, { retry: false });
  }, []);

  const verifyEmail = useCallback(async (email: string, code: string) => {
    requestNotificationPermissionSync();
    const session = await api.post<SessionPayload>(
      '/auth/verify-email',
      { email, code },
      { retry: false },
    );
    const next = applySession(session);
    void ensurePushSubscription({ requestPermission: true });
    setUser(next);
    setStatus('authenticated');
    return next;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', {}, { retry: false });
    } catch (error) {
      // Signing out locally must succeed even if the network call fails.
      if (!(error instanceof ApiError)) throw error;
    } finally {
      setAccessToken(null);
      try {
        window.localStorage.removeItem(HAD_SESSION_KEY);
      } catch {
        // Ignore storage errors during logout.
      }
      setUser(null);
      setStatus('anonymous');
    }
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await api.post('/auth/forgot-password', { email }, { retry: false });
  }, []);

  const resetPassword = useCallback(async (token: string, password: string) => {
    await api.post('/auth/reset-password', { token, password }, { retry: false });
    window.sessionStorage.removeItem('lynqq-reset-token');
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
      resendVerificationEmail,
      verifyEmail,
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
      resendVerificationEmail,
      verifyEmail,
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

