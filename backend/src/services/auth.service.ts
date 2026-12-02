import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { User, toPublicUser, type PublicUser, type UserRole } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { uploadAvatar as uploadAvatarToCloudinary } from './cloudinary.service.js';
import { sendPasswordResetEmail, sendVerificationEmail } from './mail.service.js';
import {
  consumeOneTimeToken,
  createOneTimeToken,
  issueRefreshToken,
  revokeAllRefreshTokens,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
  type RefreshMeta,
} from './token.service.js';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const GENERIC_LOGIN_ERROR = 'Incorrect email or password.';

// Constant-cost compare when the account does not exist, so response timing
// does not reveal whether an email is registered.
const DUMMY_HASH = bcrypt.hashSync('link-timing-equalizer-value', env.BCRYPT_COST);

export interface AuthSession {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

async function issueSessionForUser(
  userId: string,
  meta: RefreshMeta,
  options: { tokenVersion?: number; user?: PublicUser } = {},
): Promise<AuthSession> {
  const user =
    options.user ??
    (await User.findById(userId).lean().then((doc) => (doc ? toPublicUser(doc) : null)));

  if (!user) {
    throw AppError.unauthorized('Account no longer exists.');
  }

  const accessToken = await signAccessToken({
    userId: user.id,
    role: user.role,
    tokenVersion: options.tokenVersion ?? 0,
  });
  const refresh = await issueRefreshToken(user.id, meta);

  return {
    user,
    accessToken,
    refreshToken: refresh.token,
    refreshExpiresAt: refresh.expiresAt,
  };
}

export async function signup(
  input: { name: string; email: string; password: string; role: 'user' | 'mentor' },
  meta: RefreshMeta,
): Promise<AuthSession> {
  const email = input.email.trim().toLowerCase();
  const existing = await User.exists({ email });
  if (existing) {
    throw AppError.conflict('An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_COST);

  let user;
  try {
    user = await User.create({
      name: input.name,
      email,
      passwordHash,
      provider: 'email',
      role: input.role,
      emailVerified: false,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw AppError.conflict('An account with this email already exists.');
    }
    throw error;
  }

  // Verification is fire-and-forget: email outages must not block signup.
  void createOneTimeToken({
    userId: String(user._id),
    purpose: 'email_verification',
    ttlMs: VERIFY_TOKEN_TTL_MS,
    ip: meta.ip,
  })
    .then((token) => sendVerificationEmail(user.email, token))
    .catch((error) => logger.error({ err: error, userId: String(user._id) }, 'Verification email failed'));

  const publicUser = toPublicUser(user);
  return issueSessionForUser(publicUser.id, meta, {
    tokenVersion: user.tokenVersion,
    user: publicUser,
  });
}

export async function login(
  input: { email: string; password: string },
  meta: RefreshMeta,
): Promise<AuthSession> {
  const email = input.email.trim().toLowerCase();
  const user = await User.findOne({ email }).select('+passwordHash');

  if (!user) {
    await bcrypt.compare(input.password, DUMMY_HASH);
    throw AppError.unauthorized(GENERIC_LOGIN_ERROR);
  }

  if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
    throw AppError.locked(
      'This account is temporarily locked after too many failed attempts. Try again later.',
    );
  }

  if (!user.passwordHash) {
    await bcrypt.compare(input.password, DUMMY_HASH);
    throw AppError.unauthorized(GENERIC_LOGIN_ERROR);
  }

  const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);

  if (!passwordMatches) {
    await registerFailedLogin(String(user._id));
    throw AppError.unauthorized(GENERIC_LOGIN_ERROR);
  }

  if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerified) {
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before logging in.',
    );
  }

  user.failedLoginAttempts = 0;
  user.lockedUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  const publicUser = toPublicUser(user);
  return issueSessionForUser(publicUser.id, meta, {
    tokenVersion: user.tokenVersion,
    user: publicUser,
  });
}

async function registerFailedLogin(userId: string): Promise<void> {
  const updated = await User.findByIdAndUpdate(
    userId,
    { $inc: { failedLoginAttempts: 1 } },
    { new: true, projection: { failedLoginAttempts: 1 } },
  );

  if (updated && updated.failedLoginAttempts >= env.MAX_LOGIN_ATTEMPTS) {
    await User.updateOne(
      { _id: userId },
      {
        $set: {
          lockedUntil: new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60 * 1000),
        },
      },
    );
  }
}

export async function refreshSession(
  rawRefreshToken: string,
  meta: RefreshMeta,
): Promise<AuthSession> {
  const rotated = await rotateRefreshToken(rawRefreshToken, meta);
  const user = await User.findById(rotated.userId).lean();

  if (!user) {
    await revokeAllRefreshTokens(rotated.userId);
    throw AppError.unauthorized('Account no longer exists.');
  }

  const publicUser = toPublicUser(user);
  const accessToken = await signAccessToken({
    userId: publicUser.id,
    role: publicUser.role,
    tokenVersion: user.tokenVersion,
  });

  return {
    user: publicUser,
    accessToken,
    refreshToken: rotated.refreshToken.token,
    refreshExpiresAt: rotated.refreshToken.expiresAt,
  };
}

export async function logout(rawRefreshToken: string | null | undefined): Promise<void> {
  await revokeRefreshToken(rawRefreshToken);
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const user = await User.findById(userId).lean();
  if (!user) {
    throw AppError.unauthorized('Account no longer exists.');
  }
  return toPublicUser(user);
}

export async function requestPasswordReset(email: string, ip: string | null): Promise<void> {
  const user = await User.findOne({ email: email.trim().toLowerCase() });

  // Always resolve, so the endpoint cannot be used to enumerate accounts.
  if (!user || user.provider !== 'email') return;

  const token = await createOneTimeToken({
    userId: String(user._id),
    purpose: 'password_reset',
    ttlMs: RESET_TOKEN_TTL_MS,
    ip,
  });

  await sendPasswordResetEmail(user.email, token);
}

export async function resetPassword(token: string, newPassword: string): Promise<void> {
  const userId = await consumeOneTimeToken(token, 'password_reset');
  const passwordHash = await bcrypt.hash(newPassword, env.BCRYPT_COST);

  const user = await User.findByIdAndUpdate(
    userId,
    {
      $set: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
      $inc: { tokenVersion: 1 },
    },
    { new: true },
  );

  if (!user) {
    throw AppError.invalidToken();
  }

  // Existing sessions are invalid after a password change.
  await revokeAllRefreshTokens(userId);
}

export async function verifyEmail(token: string): Promise<PublicUser> {
  const userId = await consumeOneTimeToken(token, 'email_verification');

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { emailVerified: true, emailVerifiedAt: new Date() } },
    { new: true },
  );

  if (!user) {
    throw AppError.invalidToken();
  }

  return toPublicUser(user);
}

export async function resendVerificationEmail(userId: string, ip: string | null): Promise<void> {
  const user = await User.findById(userId);
  if (!user) {
    throw AppError.unauthorized('Account no longer exists.');
  }
  if (user.emailVerified) {
    throw AppError.conflict('This email address is already verified.');
  }

  const token = await createOneTimeToken({
    userId: String(user._id),
    purpose: 'email_verification',
    ttlMs: VERIFY_TOKEN_TTL_MS,
    ip,
  });

  await sendVerificationEmail(user.email, token);
}

const ONBOARDING_KEYS = ['persona', 'industries', 'topics', 'language', 'location'] as const;

export interface UpdateProfileInput {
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

export async function updateProfile(
  userId: string,
  patch: UpdateProfileInput,
): Promise<PublicUser> {
  const update: Record<string, unknown> = { ...patch };

  // Completing onboarding is derived from the stored answers, never trusted
  // from the client.
  if (ONBOARDING_KEYS.some((key) => key in patch)) {
    const current = await User.findById(userId).lean();
    if (!current) {
      throw AppError.unauthorized('Account no longer exists.');
    }

    const persona = patch.persona !== undefined ? patch.persona : current.persona;
    const industries = patch.industries ?? current.industries;
    const topics = patch.topics ?? current.topics;

    update.onboardingCompleted = Boolean(persona && industries.length > 0 && topics.length > 0);
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: update },
    { new: true, runValidators: true },
  );
  if (!user) {
    throw AppError.unauthorized('Account no longer exists.');
  }
  return toPublicUser(user);
}

export async function setAvatar(
  userId: string,
  buffer: Buffer,
  mimeType: string,
): Promise<PublicUser> {
  const { url } = await uploadAvatarToCloudinary(userId, buffer, mimeType);

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { avatarUrl: url } },
    { new: true, runValidators: true },
  );
  if (!user) {
    throw AppError.unauthorized('Account no longer exists.');
  }
  return toPublicUser(user);
}

export type { UserRole };
