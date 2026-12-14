import type { SessionPayload } from './auth';

const RAW_BASE = (import.meta.env.VITE_BACKEND_URL as string | undefined)?.trim() ?? '';
const API_BASE = RAW_BASE.replace(/\/+$/, '');
const API_PREFIX = '/api/v1';
const REQUEST_TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: Record<string, unknown>;
  readonly requestId?: string;

  constructor(
    message: string,
    options: {
      code?: string;
      status?: number;
      details?: Record<string, unknown>;
      requestId?: string;
    } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.code = options.code ?? 'INTERNAL_ERROR';
    this.status = options.status ?? 0;
    this.details = options.details;
    this.requestId = options.requestId;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  /** Disable the automatic refresh-and-retry behaviour. */
  retry?: boolean;
}

let accessToken: string | null = null;
let refreshInFlight: Promise<SessionPayload | null> | null = null;
const sessionListeners = new Set<(session: SessionPayload) => void>();

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function onSessionRefreshed(listener: (session: SessionPayload) => void): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

const sessionExpiredListeners = new Set<() => void>();

/**
 * Fires when the server rejects our refresh token (expired, revoked, or the
 * account signed in on another device — single-session policy). Listeners
 * should drop the local user so the app returns to the login screen instead
 * of sitting on a dead dashboard.
 */
export function onSessionExpired(listener: () => void): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  sessionExpiredListeners.forEach((listener) => listener());
}

function url(path: string): string {
  return `${API_BASE}${API_PREFIX}${path}`;
}

/** Absolute URL for a raw fetch (recordings, uploads) outside the JSON client. */
export function apiUrl(path: string): string {
  // Cloudinary (or any external storage) returns absolute URLs that must not be
  // prefixed with the API base.
  if (/^https?:\/\//i.test(path)) return path;
  return url(path);
}

/**
 * Origin used by Socket.IO. Dev proxies `/socket.io` to the API; production
 * uses the configured API origin.
 */
export function socketBaseUrl(): string {
  if (API_BASE) {
    try {
      return new URL(API_BASE, window.location.origin).origin;
    } catch {
      return window.location.origin;
    }
  }
  return window.location.origin;
}


function timeoutSignal(external?: AbortSignal, timeoutMs = REQUEST_TIMEOUT_MS): AbortSignal | undefined {
  if (typeof AbortSignal === 'undefined') return external;
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!external) return timeout;
  if ('any' in AbortSignal) {
    return AbortSignal.any([external, timeout]);
  }
  return external;
}

// Wake the backend as soon as the app loads and keep it warm while open:
// Render's free tier sleeps after inactivity, and the first real request
// (often the boot-time session refresh) then exceeds client timeouts,
// which used to dump returning users back at the login screen.
if (typeof window !== 'undefined' && API_BASE) {
  const pingHealth = () => {
    void fetch(`${API_BASE.replace(/\/+$/, '')}/health`, {
      signal: AbortSignal.timeout(10_000),
    }).catch(() => undefined);
  };
  pingHealth();
  window.setInterval(pingHealth, 4 * 60_000);
}

async function parseBody<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    // A truncated/aborted response must become a normal API error instead of
    // an uncaught SyntaxError in the page console.
    throw new ApiError('The server returned an incomplete response. Please try again.', {
      code: 'BAD_RESPONSE',
      status: response.status,
    });
  }
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
    requestId?: string;
  };
}

async function doFetch<T>(path: string, options: RequestOptions, timeoutMs?: number): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const requestBody: BodyInit | undefined =
    body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body);

  let response: Response;
  try {
    response = await fetch(url(path), {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: requestBody,
      signal: timeoutSignal(signal, timeoutMs),
    });
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      throw new ApiError('The request took too long. Please try again.', {
        code: 'TIMEOUT',
      });
    }
    throw new ApiError('Cannot reach LYNQQ servers. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
    });
  }

  if (!response.ok) {
    let envelope: ErrorEnvelope = {};
    try {
      envelope = (await parseBody<ErrorEnvelope>(response)) ?? {};
    } catch {
      // Non-JSON error body; fall through to the generic message.
    }

    throw new ApiError(
      envelope.error?.message ??
        (response.status === 429
          ? 'Too many requests. Please wait a moment and try again.'
          : 'Something went wrong. Please try again.'),
      {
        code: envelope.error?.code ?? `HTTP_${response.status}`,
        status: response.status,
        details: envelope.error?.details,
        requestId: envelope.error?.requestId ?? response.headers.get('X-Request-Id') ?? undefined,
      },
    );
  }

  const parsed = await parseBody<{ data: T }>(response);
  return parsed?.data as T;
}

async function performRefresh(): Promise<SessionPayload | null> {
  const attempt = async (timeoutMs: number): Promise<Response> =>
    fetch(url('/auth/refresh'), {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: '{}',
      signal: timeoutSignal(undefined, timeoutMs),
    });

  let response: Response;
  try {
    response = await attempt(REQUEST_TIMEOUT_MS);
  } catch {
    // Cold/sleeping server: the boot-time refresh is exactly the request that
    // used to fail and dump returning users at the login screen. The refresh
    // cookie is still valid — retry once with a generous budget before
    // giving up on the session.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      response = await attempt(60_000);
    } catch {
      accessToken = null;
      return null;
    }
  }

  if (!response.ok) {
    accessToken = null;
    notifySessionExpired();
    return null;
  }

  try {
    const payload = await parseBody<{ data: SessionPayload }>(response);
    const session = payload?.data;
    if (!session?.accessToken) {
      accessToken = null;
      return null;
    }
    accessToken = session.accessToken;
    sessionListeners.forEach((listener) => listener(session));
    return session;
  } catch {
    accessToken = null;
    return null;
  }
}

/** Rotates the refresh cookie at most once for concurrent 401s. */
export function refreshSession(): Promise<SessionPayload | null> {
  if (!refreshInFlight) {
    refreshInFlight = performRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

let lastNetworkNotifyAt = 0;

/** Asks the app shell to show a Retry toast (throttled, browser-only). */
function notifyNetworkError(): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastNetworkNotifyAt < 20_000) return;
  lastNetworkNotifyAt = now;
  window.dispatchEvent(new CustomEvent('lynqq:network-error'));
}

function isColdStartRetryable(path: string, options: RequestOptions): boolean {
  if (options.retry === false) return false;
  const method = (options.method ?? 'GET').toUpperCase();
  // Safe to replay after a cold-start timeout: reads, auth entry points and
  // consultation creation. Toggle-style POSTs are excluded (double-flip risk).
  return method === 'GET' || path.startsWith('/auth/') || path === '/consultations';
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    // Auth endpoints get a generous first-attempt budget (cold server).
    return await doFetch<T>(path, options, path.startsWith('/auth/') ? 45_000 : undefined);
  } catch (error) {
    // Cold start: sleeping free-tier server timed out the first attempt.
    // Wait briefly and retry once with a generous timeout.
    const isColdStartError =
      error instanceof ApiError && (error.code === 'TIMEOUT' || error.code === 'NETWORK_ERROR');
    if (isColdStartError && isColdStartRetryable(path, options)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      try {
        return await doFetch<T>(path, options, 60_000);
      } catch (retryError) {
        if (!(retryError instanceof ApiError && retryError.status === 401)) {
          if (
            retryError instanceof ApiError &&
            (retryError.code === 'TIMEOUT' || retryError.code === 'NETWORK_ERROR')
          ) {
            notifyNetworkError();
          }
          throw retryError;
        }
        error = retryError;
      }
    } else if (isColdStartError) {
      notifyNetworkError();
    }

    const canRetry =
      error instanceof ApiError &&
      error.status === 401 &&
      options.retry !== false &&
      path !== '/auth/refresh';

    if (!canRetry) throw error;

    const session = await refreshSession();
    if (!session) throw error;

    return doFetch<T>(path, options);
  }
}

export const api = {
  get: <T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}) =>
    request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) =>
    request<T>(path, { ...options, method: 'POST', body: body ?? {} }),
  patch: <T>(path: string, body: unknown, options: Omit<RequestOptions, 'method' | 'body'> = {}) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(path: string, options: Omit<RequestOptions, 'method' | 'body'> = {}) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};
