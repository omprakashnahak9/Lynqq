import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { RefreshToken } from '../models/RefreshToken.js';
import { OneTimeToken, type OneTimeTokenPurpose } from '../models/OneTimeToken.js';
import type { UserRole } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

const ACCESS_TOKEN_ISSUER = 'link-api';
const ACCESS_TOKEN_AUDIENCE = 'link-app';
const secretKey = new TextEncoder().encode(env.accessTokenSecret);

export interface AccessTokenClaims {
  userId: string;
  role: UserRole;
  tokenVersion: number;
  tokenId: string;
}

export interface RefreshMeta {
  ip: string | null;
  userAgent: string | null;
}

export function hashToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

export async function signAccessToken(params: {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}): Promise<string> {
  return new SignJWT({ role: params.role, ver: params.tokenVersion })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(params.userId)
    .setIssuer(ACCESS_TOKEN_ISSUER)
    .setAudience(ACCESS_TOKEN_AUDIENCE)
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(env.ACCESS_TOKEN_TTL)
    .sign(secretKey);
}

export async function verifyAccessToken(rawToken: string): Promise<AccessTokenClaims> {
  try {
    const { payload } = await jwtVerify(rawToken, secretKey, {
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
      algorithms: ['HS256'],
      clockTolerance: 5,
    });

    const role = payload.role;
    const ver = payload.ver;
    if (
      typeof payload.sub !== 'string' ||
      typeof role !== 'string' ||
      !['user', 'mentor', 'admin'].includes(role) ||
      typeof ver !== 'number' ||
      typeof payload.jti !== 'string'
    ) {
      throw AppError.unauthorized('Invalid access token.');
    }

    return {
      userId: payload.sub,
      role: role as UserRole,
      tokenVersion: ver,
      tokenId: payload.jti,
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthorized('Invalid or expired access token.');
  }
}

const REFRESH_TTL_MS = env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000;

export interface IssuedRefreshToken {
  token: string;
  tokenHash: string;
  familyId: string;
  expiresAt: Date;
}

export async function issueRefreshToken(
  userId: string,
  meta: RefreshMeta,
  familyId: string = randomUUID(),
): Promise<IssuedRefreshToken> {
  const token = randomBytes(48).toString('base64url');
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  await RefreshToken.create({
    userId,
    tokenHash,
    familyId,
    expiresAt,
    createdByIp: meta.ip,
    userAgent: meta.userAgent,
  });

  return { token, tokenHash, familyId, expiresAt };
}

/**
 * Rotates a refresh token. Reuse of an already-rotated token is treated as
 * theft and revokes the entire token family (OWASP refresh-token guidance).
 */
export async function rotateRefreshToken(
  rawToken: string,
  meta: RefreshMeta,
): Promise<{ userId: string; refreshToken: IssuedRefreshToken }> {
  const tokenHash = hashToken(rawToken);
  const existing = await RefreshToken.findOne({ tokenHash });

  if (!existing) {
    throw AppError.unauthorized('Your session has expired. Please log in again.');
  }

  if (existing.revokedAt || existing.replacedByHash) {
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw AppError.unauthorized('Your session has expired. Please log in again.');
  }

  if (existing.expiresAt.getTime() <= Date.now()) {
    throw AppError.unauthorized('Your session has expired. Please log in again.');
  }

  const nextRaw = randomBytes(48).toString('base64url');
  const nextHash = hashToken(nextRaw);
  const nextExpiresAt = new Date(Date.now() + REFRESH_TTL_MS);

  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, revokedAt: null, replacedByHash: null },
    { $set: { revokedAt: new Date(), replacedByHash: nextHash } },
    { new: true },
  );

  if (!claimed) {
    // Lost a race with another request using the same token. Fail closed.
    await RefreshToken.updateMany(
      { familyId: existing.familyId, revokedAt: null },
      { $set: { revokedAt: new Date() } },
    );
    throw AppError.unauthorized('Your session has expired. Please log in again.');
  }

  await RefreshToken.create({
    userId: existing.userId,
    tokenHash: nextHash,
    familyId: existing.familyId,
    expiresAt: nextExpiresAt,
    createdByIp: meta.ip,
    userAgent: meta.userAgent,
  });

  return {
    userId: String(existing.userId),
    refreshToken: {
      token: nextRaw,
      tokenHash: nextHash,
      familyId: existing.familyId,
      expiresAt: nextExpiresAt,
    },
  };
}

export async function revokeRefreshToken(rawToken: string | null | undefined): Promise<void> {
  if (!rawToken) return;
  await RefreshToken.updateOne(
    { tokenHash: hashToken(rawToken), revokedAt: null },
    { $set: { revokedAt: new Date() } },
  );
}

export async function revokeAllRefreshTokens(userId: string): Promise<void> {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
}

export async function createOneTimeToken(params: {
  userId: string;
  purpose: OneTimeTokenPurpose;
  ttlMs: number;
  ip: string | null;
}): Promise<string> {
  const token = randomBytes(32).toString('base64url');

  // Invalidate outstanding tokens for the same purpose before issuing a new one.
  await OneTimeToken.updateMany(
    { userId: params.userId, purpose: params.purpose, usedAt: null },
    { $set: { usedAt: new Date() } },
  );

  await OneTimeToken.create({
    userId: params.userId,
    tokenHash: hashToken(token),
    purpose: params.purpose,
    expiresAt: new Date(Date.now() + params.ttlMs),
    requestedByIp: params.ip,
  });

  return token;
}

export async function consumeOneTimeToken(
  rawToken: string,
  purpose: OneTimeTokenPurpose,
): Promise<string> {
  const record = await OneTimeToken.findOneAndUpdate(
    {
      tokenHash: hashToken(rawToken),
      purpose,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    },
    { $set: { usedAt: new Date() } },
    { new: true },
  );

  if (!record) {
    throw AppError.invalidToken();
  }

  return String(record.userId);
}
