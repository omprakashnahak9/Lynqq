export type AccountRole = 'user' | 'mentor';
export type UserRole = AccountRole | 'admin';
export type AuthProviderName = 'email' | 'google' | 'apple';

export interface AuthUser {
  id?: string;
  name: string;
  email: string;
  provider: AuthProviderName;
  role: UserRole;
  title?: string;
  company?: string;
  bio?: string | null;
  avatarUrl?: string | null;
  persona?: string | null;
  industries?: string[];
  topics?: string[];
  language?: string | null;
  location?: string | null;
  /** E.164 phone collected at signup (Razorpay prefill). */
  phone?: string | null;
  phoneCountry?: string | null;
  onboardingCompleted?: boolean;
  emailVerified?: boolean;
  isOnline?: boolean;
  mentorAvailable?: boolean;
}

export interface SessionPayload {
  user: AuthUser;
  accessToken: string;
}

export interface SignupVerificationRequired {
  verificationRequired: true;
  email: string;
}

/** Mirrors the backend result for requesting a fresh verification code. */
export type ResendVerificationResult =
  | { status: 'sent' }
  | { status: 'cooldown'; retryAfterSeconds: number };

const AUTH_NOTICE_KEY = 'lynqq-auth-notice';

export function setAuthNotice(message: string): void {
  try {
    window.sessionStorage.setItem(AUTH_NOTICE_KEY, message);
  } catch {
    // Storage can be unavailable in hardened browsers; the message is optional.
  }
}

export function takeAuthNotice(): string {
  try {
    const message = window.sessionStorage.getItem(AUTH_NOTICE_KEY) ?? '';
    if (message) window.sessionStorage.removeItem(AUTH_NOTICE_KEY);
    return message;
  } catch {
    return '';
  }
}
