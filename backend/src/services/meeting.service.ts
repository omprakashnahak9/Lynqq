import { SignJWT, jwtVerify } from 'jose';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const RECORDER_ISSUER = 'lynqq-recorder';
const RECORDER_AUDIENCE = 'lynqq-meeting';
const RECORDER_TOKEN_TTL = '6h';

const recorderKey = new TextEncoder().encode(env.meetingTokenSecret);

export interface RecorderTokenClaims {
  consultationId: string;
}

export interface MediaTokenClaims {
  consultationId: string;
  userId: string;
}

const MEDIA_ISSUER = 'lynqq-media';
const MEDIA_AUDIENCE = 'lynqq-recording';
const MEDIA_TOKEN_TTL = '30m';

/** Signs a short-lived token that lets the recording agent join one room only. */
export async function signRecorderToken(consultationId: string): Promise<string> {
  return new SignJWT({ typ: 'recorder', cid: consultationId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(RECORDER_ISSUER)
    .setAudience(RECORDER_AUDIENCE)
    .setSubject(`recorder:${consultationId}`)
    .setIssuedAt()
    .setExpirationTime(RECORDER_TOKEN_TTL)
    .sign(recorderKey);
}

/** Verifies a recorder token and returns the consultation it is scoped to. */
export async function verifyRecorderToken(rawToken: string): Promise<RecorderTokenClaims> {
  try {
    const { payload } = await jwtVerify(rawToken, recorderKey, {
      issuer: RECORDER_ISSUER,
      audience: RECORDER_AUDIENCE,
      algorithms: ['HS256'],
      clockTolerance: 5,
    });

    if (payload.typ !== 'recorder' || typeof payload.cid !== 'string') {
      throw AppError.unauthorized('Invalid recorder token.');
    }
    return { consultationId: payload.cid };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthorized('Invalid or expired recorder token.');
  }
}

/**
 * Short-lived token that authorises one participant to stream one recording.
 * Kept separate from the access token so it can be used in a media URL without
 * ever putting the long-lived session token in a URL or server log.
 */
export async function signMediaToken(
  consultationId: string,
  userId: string,
): Promise<string> {
  return new SignJWT({ typ: 'media', cid: consultationId, uid: userId })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuer(MEDIA_ISSUER)
    .setAudience(MEDIA_AUDIENCE)
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(MEDIA_TOKEN_TTL)
    .sign(recorderKey);
}

export async function verifyMediaToken(rawToken: string): Promise<MediaTokenClaims> {
  try {
    const { payload } = await jwtVerify(rawToken, recorderKey, {
      issuer: MEDIA_ISSUER,
      audience: MEDIA_AUDIENCE,
      algorithms: ['HS256'],
      clockTolerance: 5,
    });

    if (
      payload.typ !== 'media' ||
      typeof payload.cid !== 'string' ||
      typeof payload.uid !== 'string'
    ) {
      throw AppError.unauthorized('Invalid recording token.');
    }
    return { consultationId: payload.cid, userId: payload.uid };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.unauthorized('Invalid or expired recording token.');
  }
}

export function iceServers(): Array<{
  urls: string | string[];
  username?: string;
  credential?: string;
}> {
  return env.iceServers;
}
