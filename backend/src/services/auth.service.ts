import bcrypt from 'bcryptjs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { PendingSignup } from '../models/PendingSignup.js';
import { User, toPublicUser, type PublicUser, type UserRole } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { normalizePhone } from '../utils/phone.js';
import { uploadAvatar as uploadAvatarToCloudinary } from './cloudinary.service.js';
import {
  sendPasswordResetEmail,
  sendVerificationCodeEmail,
  sendWelcomeEmail,
} from './mail.service.js';

/** Fire-and-forget welcome mail — never blocks or fails signup/verify. */
function sendWelcomeQuietly(email: string, name: string): void {
  void sendWelcomeEmail(email, { name }).catch((error) => {
    logger.error({ err: error, email }, 'Welcome email delivery failed');
  });
}
import {
  EMAIL_VERIFICATION_CODE_MAX_ATTEMPTS,
  EMAIL_VERIFICATION_CODE_TTL_MS,
  consumeEmailVerificationCode,
  consumeOneTimeToken,
  createEmailVerificationCode,
  createOneTimeToken,
  generateEmailVerificationCode,
  hashEmailVerificationCode,
  issueRefreshToken,
  revokeAllRefreshTokens,
  revokeRefreshToken,
  rotateRefreshToken,
  signAccessToken,
  type RefreshMeta,
} from './token.service.js';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const EMAIL_VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000;
// A pending signup outlives an individual code so that a user can request a
// fresh code after the 10-minute window without re-entering their details.
const PENDING_SIGNUP_TTL_MS = 24 * 60 * 60 * 1000;
const GENERIC_LOGIN_ERROR = 'Incorrect email or password.';
const INVALID_CODE_ERROR = 'The verification code is invalid or expired.';

// Constant-cost compare when the account does not exist, so response timing
// does not reveal whether an email is registered.
const DUMMY_HASH = bcrypt.hashSync('lynqq-timing-equalizer-value', env.BCRYPT_COST);

export interface AuthSession {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface SignupVerificationRequired {
  verificationRequired: true;
  email: string;
}

export type VerificationSendOutcome =
  | { status: 'sent' }
  | { status: 'cooldown'; retryAfterSeconds: number }
  | { status: 'failed' };

async function sendVerificationCode(
  userId: string,
  email: string,
  ip: string | null,
): Promise<VerificationSendOutcome> {
  const now = new Date();
  const eligibleUser = await User.findOneAndUpdate(
    {
      _id: userId,
      provider: 'email',
      emailVerified: false,
      $or: [
        { emailVerificationLastSentAt: null },
        {
          emailVerificationLastSentAt: {
            $lte: new Date(now.getTime() - EMAIL_VERIFICATION_RESEND_COOLDOWN_MS),
          },
        },
      ],
    },
    { $set: { emailVerificationLastSentAt: now } },
    { new: true },
  )
    .select('_id')
    .lean();

  if (!eligibleUser) {
    // Distinguish "still cooling down" from any other reason so callers can
    // show an accurate retry message instead of pretending a code was sent.
    const current = await User.findById(userId)
      .select('provider emailVerified emailVerificationLastSentAt')
      .lean();
    if (
      current &&
      current.provider === 'email' &&
      !current.emailVerified &&
      current.emailVerificationLastSentAt
    ) {
      const elapsed = now.getTime() - current.emailVerificationLastSentAt.getTime();
      return {
        status: 'cooldown',
        retryAfterSeconds: Math.max(1, Math.ceil((EMAIL_VERIFICATION_RESEND_COOLDOWN_MS - elapsed) / 1000)),
      };
    }
    return { status: 'failed' };
  }

  const code = await createEmailVerificationCode({ userId, ip });
  try {
    await sendVerificationCodeEmail(email, code);
  } catch (error) {
    logger.error(
      { err: error, userId },
      'Verification code email delivery failed; user can request another code',
    );
    // Release the cooldown so a transient delivery failure does not lock the
    // user out of requesting another code for a full minute.
    await User.updateOne(
      { _id: userId, emailVerificationLastSentAt: now },
      { $set: { emailVerificationLastSentAt: null } },
    );
    return { status: 'failed' };
  }

  return { status: 'sent' };
}

/**
 * Writes a fresh code onto a pending signup and returns the raw code so the
 * caller can email it. Exported for tests, which need to know the code.
 */
export async function issuePendingVerificationCode(
  pendingId: string,
  ip: string | null = null,
): Promise<string> {
  const code = generateEmailVerificationCode();
  const codeSalt = randomBytes(16).toString('hex');
  const now = new Date();
  const updated = await PendingSignup.findByIdAndUpdate(pendingId, {
    $set: {
      codeHash: hashEmailVerificationCode(pendingId, code, codeSalt),
      codeSalt,
      attempts: 0,
      codeExpiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_CODE_TTL_MS),
      lastSentAt: now,
      requestedByIp: ip,
      expiresAt: new Date(now.getTime() + PENDING_SIGNUP_TTL_MS),
    },
  });

  if (!updated) {
    throw AppError.badRequest('This signup has expired. Please sign up again.');
  }

  return code;
}

async function consumePendingVerificationCode(
  pending: {
    _id: unknown;
    codeHash: string;
    codeSalt: string;
    attempts: number;
    codeExpiresAt: Date;
  },
  code: string,
): Promise<void> {
  const now = new Date();
  if (
    pending.codeExpiresAt.getTime() <= now.getTime() ||
    pending.attempts >= EMAIL_VERIFICATION_CODE_MAX_ATTEMPTS
  ) {
    throw AppError.invalidToken(INVALID_CODE_ERROR);
  }

  const expected = Buffer.from(pending.codeHash, 'hex');
  const actual = Buffer.from(
    hashEmailVerificationCode(String(pending._id), code, pending.codeSalt),
    'hex',
  );
  const matches = expected.length === actual.length && timingSafeEqual(expected, actual);
  if (!matches) {
    await PendingSignup.updateOne(
      { _id: pending._id, attempts: { $lt: EMAIL_VERIFICATION_CODE_MAX_ATTEMPTS } },
      { $inc: { attempts: 1 } },
    );
    throw AppError.invalidToken(INVALID_CODE_ERROR);
  }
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
  input: {
    name: string;
    email: string;
    password: string;
    role: 'user' | 'mentor';
    phoneCountry: string;
    phoneNumber: string;
  },
  meta: RefreshMeta,
): Promise<AuthSession | SignupVerificationRequired> {
  const email = input.email.trim().toLowerCase();
  const existing = await User.exists({ email });
  if (existing) {
    throw AppError.conflict('An account with this email already exists.');
  }

  // Country-wise validation + E.164 normalization (used for Razorpay prefill).
  const phoneE164 = normalizePhone(input.phoneCountry, input.phoneNumber);
  const phoneCountry = input.phoneCountry.trim().toUpperCase();

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_COST);

  if (env.REQUIRE_EMAIL_VERIFICATION) {
    const now = new Date();
    // Hold the signup in a pending record. The User document is only created
    // after the emailed code is confirmed, so walking away leaves no account.
    const pending = await PendingSignup.findOneAndUpdate(
      { email },
      {
        $set: {
          name: input.name,
          passwordHash,
          phoneE164,
          phoneCountry,
          // SECURITY: signup can never self-assign mentor. Mentor role is
          // granted only by an admin-approved professional application.
          role: 'user',
          attempts: 0,
          codeExpiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_CODE_TTL_MS),
          lastSentAt: now,
          requestedByIp: meta.ip,
          expiresAt: new Date(now.getTime() + PENDING_SIGNUP_TTL_MS),
        },
        $setOnInsert: { codeHash: 'pending', codeSalt: 'pending' },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );

    const code = await issuePendingVerificationCode(String(pending._id), meta.ip);
    // Fire-and-forget: signup must return immediately even if SMTP is slow or
    // unreachable. The pending record stays valid; resend is available.
    void sendVerificationCodeEmail(email, code).catch((error) => {
      logger.error({ err: error, email }, 'Verification code email delivery failed during signup');
    });

    return { verificationRequired: true, email };
  }

  let user;
  try {
    user = await User.create({
      name: input.name,
      email,
      passwordHash,
      provider: 'email',
      // SECURITY: see above — role is never client-selected at signup.
      role: 'user',
      phoneE164,
      phoneCountry,
      emailVerified: false,
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      throw AppError.conflict('An account with this email already exists.');
    }
    throw error;
  }

  const publicUser = toPublicUser(user);
  sendWelcomeQuietly(email, input.name);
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
    // A pending signup is not an account yet, but recognizing it lets someone
    // who navigated away return to the verification screen instead of seeing a
    // misleading "incorrect password" error.
    const pending = await PendingSignup.findOne({ email }).select('passwordHash').lean();
    if (pending && (await bcrypt.compare(input.password, pending.passwordHash))) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Please verify your email address before logging in.',
      );
    }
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
  // Single-device sessions: bump tokenVersion so every previously issued
  // access token stops validating, revoke all stored refresh tokens, and
  // drop the previous device's live sockets. This login is the only session.
  user.tokenVersion += 1;
  await user.save();
  await revokeAllRefreshTokens(String(user._id));
  const { disconnectUserSockets } = await import('../realtime/socket.js');
  disconnectUserSockets(String(user._id));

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

  if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerified) {
    await revokeAllRefreshTokens(rotated.userId);
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Please verify your email address before continuing.',
    );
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

  try {
    await sendPasswordResetEmail(user.email, token);
  } catch {
    // Keep password-reset responses indistinguishable for known and unknown emails.
  }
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

export async function verifyEmail(
  email: string,
  code: string,
  meta: RefreshMeta,
): Promise<AuthSession> {
  const normalized = email.trim().toLowerCase();
  const pending = await PendingSignup.findOne({ email: normalized }).lean();

  if (pending) {
    await consumePendingVerificationCode(pending, code);

    let user;
    try {
      user = await User.create({
        name: pending.name,
        email: pending.email,
        passwordHash: pending.passwordHash,
        provider: 'email',
        role: pending.role,
        phoneE164: pending.phoneE164 ?? null,
        phoneCountry: pending.phoneCountry ?? null,
        emailVerified: true,
        emailVerifiedAt: new Date(),
      });
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;

      // A concurrent request already created the account from this signup.
      await PendingSignup.deleteOne({ _id: pending._id });
      const existing = await User.findOne({ email: normalized });
      if (!existing) {
        throw AppError.invalidToken(INVALID_CODE_ERROR);
      }
      if (!existing.emailVerified) {
        existing.emailVerified = true;
        existing.emailVerifiedAt = new Date();
        await existing.save();
        sendWelcomeQuietly(existing.email, existing.name);
      }
      const publicUser = toPublicUser(existing);
      return issueSessionForUser(publicUser.id, meta, {
        tokenVersion: existing.tokenVersion,
        user: publicUser,
      });
    }

    await PendingSignup.deleteOne({ _id: pending._id });
    const publicUser = toPublicUser(user);
    sendWelcomeQuietly(pending.email, pending.name);
    return issueSessionForUser(publicUser.id, meta, {
      tokenVersion: user.tokenVersion,
      user: publicUser,
    });
  }

  // Legacy fallback for unverified accounts created before signups were held
  // as pending records. New signups never reach this branch.
  const user = await User.findOne({ email: normalized }).select('_id provider emailVerified');
  if (!user || user.provider !== 'email' || user.emailVerified) {
    throw AppError.invalidToken(INVALID_CODE_ERROR);
  }

  await consumeEmailVerificationCode(String(user._id), code);
  const verifiedUser = await User.findOneAndUpdate(
    { _id: user._id, emailVerified: false },
    { $set: { emailVerified: true, emailVerifiedAt: new Date() } },
    { new: true },
  );

  if (!verifiedUser) {
    throw AppError.invalidToken(INVALID_CODE_ERROR);
  }

  // Verifying proves ownership of the email address, so sign the user in
  // immediately instead of bouncing them back to the login form.
  sendWelcomeQuietly(verifiedUser.email, verifiedUser.name);
  const publicUser = toPublicUser(verifiedUser);
  return issueSessionForUser(publicUser.id, meta, {
    tokenVersion: verifiedUser.tokenVersion,
    user: publicUser,
  });
}

export type ResendVerificationResult =
  | { status: 'sent' }
  | { status: 'cooldown'; retryAfterSeconds: number };

export async function resendVerificationEmail(
  email: string,
  ip: string | null,
): Promise<ResendVerificationResult> {
  const normalized = email.trim().toLowerCase();
  const pending = await PendingSignup.findOne({ email: normalized }).select('_id lastSentAt');

  if (pending) {
    const now = new Date();
    const cooldownFloor = new Date(now.getTime() - EMAIL_VERIFICATION_RESEND_COOLDOWN_MS);
    const claimed = await PendingSignup.findOneAndUpdate(
      {
        _id: pending._id,
        $or: [{ lastSentAt: null }, { lastSentAt: { $lte: cooldownFloor } }],
      },
      { $set: { lastSentAt: now } },
      { new: true },
    )
      .select('_id')
      .lean();

    if (!claimed) {
      const current = await PendingSignup.findById(pending._id).select('lastSentAt').lean();
      const elapsed = current?.lastSentAt ? now.getTime() - current.lastSentAt.getTime() : 0;
      return {
        status: 'cooldown',
        retryAfterSeconds: Math.max(
          1,
          Math.ceil((EMAIL_VERIFICATION_RESEND_COOLDOWN_MS - elapsed) / 1000),
        ),
      };
    }

    const code = await issuePendingVerificationCode(String(pending._id), ip);
    try {
      await sendVerificationCodeEmail(normalized, code);
    } catch (error) {
      logger.error({ err: error, email: normalized }, 'Verification code email delivery failed');
      await PendingSignup.updateOne({ _id: pending._id }, { $set: { lastSentAt: null } });
      throw AppError.serviceUnavailable(
        'Email delivery is temporarily unavailable. Please try again in a moment.',
      );
    }

    return { status: 'sent' };
  }

  // Legacy fallback for unverified accounts created before pending signups.
  // Filter on the fields we need directly; selecting only "_id email" used to
  // hide `provider`, which made this guard reject every real account.
  const user = await User.findOne({
    email: normalized,
    provider: 'email',
    emailVerified: false,
  }).select('_id email');

  // Unknown or already-verified accounts keep the same generic response so the
  // endpoint cannot be used to enumerate registered email addresses.
  if (!user) return { status: 'sent' };

  const outcome = await sendVerificationCode(String(user._id), user.email, ip);
  if (outcome.status === 'sent') return outcome;
  if (outcome.status === 'cooldown') return outcome;

  throw AppError.serviceUnavailable(
    'Email delivery is temporarily unavailable. Please try again in a moment.',
  );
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
