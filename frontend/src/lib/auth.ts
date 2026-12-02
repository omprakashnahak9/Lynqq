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
  emailVerified?: boolean;
}

export interface SessionPayload {
  user: AuthUser;
  accessToken: string;
}
