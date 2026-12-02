export type AccountRole = 'user' | 'mentor';
export type AuthProviderName = 'email' | 'google' | 'apple';

export interface AuthUser {
  id?: string;
  name: string;
  email: string;
  provider: AuthProviderName;
  role: AccountRole;
  title?: string;
  company?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  persona?: string | null;
  industries?: string[];
  topics?: string[];
  language?: string | null;
  location?: string | null;
  onboardingCompleted?: boolean;
  emailVerified?: boolean;
}

export interface SessionPayload {
  user: AuthUser;
  accessToken: string;
}

const AUTH_NOTICE_KEY = 'link-auth-notice';

/** Shows a one-time message on the next auth screen (e.g. email verified). */
export function setAuthNotice(message: string): void {
  try {
    window.sessionStorage.setItem(AUTH_NOTICE_KEY, message);
  } catch {
    // Storage can be unavailable in hardened browsers; the message is optional.
  }
}

/** Reads and clears the pending one-time auth message. */
export function takeAuthNotice(): string {
  try {
    const message = window.sessionStorage.getItem(AUTH_NOTICE_KEY) ?? '';
    if (message) window.sessionStorage.removeItem(AUTH_NOTICE_KEY);
    return message;
  } catch {
    return '';
  }
}
