// express-rate-limit ships conditional type exports that Vercel's TS build
// resolves to the namespace type (TS2349, same as helmet). Namespace-import,
// unwrap the callable, and type it locally instead of relying on the
// package's exported types under any resolution mode.
import * as rateLimitNamespace from 'express-rate-limit';
import type { NextFunction, Request, Response } from 'express';

type RateLimitFn = (
  options?: Record<string, unknown>,
) => (req: Request, res: Response, next: NextFunction) => void;

const rateLimit = (
  (rateLimitNamespace as unknown as { default?: unknown }).default ??
  (rateLimitNamespace as unknown as { rateLimit?: unknown }).rateLimit ??
  rateLimitNamespace
) as unknown as RateLimitFn;
import { env } from '../config/env.js';

// Production limits follow the API docs; development is relaxed so local
// testing and seed runs are not blocked after a handful of requests.
const dev = (productionLimit: number, developmentLimit: number): number =>
  env.isProduction ? productionLimit : developmentLimit;

function tooManyRequests(_req: Request, res: Response): void {
  res.status(429).json({
    error: {
      code: 'RATE_LIMITED',
      message: 'Too many requests. Please slow down and try again shortly.',
      requestId: res.getHeader('X-Request-Id'),
    },
  });
}

function limiter(options: Record<string, unknown>) {
  return rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: tooManyRequests,
    ...options,
  });
}

/** Broad protection for every API route. */
export const globalLimiter = limiter({
  windowMs: 60 * 1000,
  limit: dev(120, 1000),
  // Recorder agents all share the server's egress IP, so their per-session
  // live-note uploads are bounded by liveNotesLimiter instead of this bucket.
  skip: (req: Request) => req.path.endsWith('/live-notes'),
});

/** Headquarters for /auth/* — brute force and enumeration protection. */
export const authLimiter = limiter({
  windowMs: 60 * 1000,
  limit: dev(10, 100),
  skipSuccessfulRequests: false,
});

/** Login: 10 failed attempts per 15 minutes per IP. */
export const loginLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: dev(10, 100),
  skipSuccessfulRequests: true,
});

/** Signup: 5 new accounts per hour per IP. */
export const signupLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(5, 100),
});

/** Password reset / verification emails: 3 per 15 minutes per IP. */
export const emailLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: dev(3, 50),
});

/** Avatar uploads: 20 per hour per IP. */
export const uploadLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(20, 200),
});

/** Publishing posts: 30 per hour per IP. */
export const postLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(30, 300),
});

/** Wallet payment orders and verification: 20 per hour per IP. */
export const paymentLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(20, 200),
});

/** Likes, bookmarks, and comments: generous but bounded. */
export const interactionLimiter = limiter({
  windowMs: 5 * 60 * 1000,
  limit: dev(120, 1200),
});

/** Booking, accepting, joining and finishing sessions. */
export const consultationLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(60, 600),
});

/** Recording-agent uploads: one or two per session, never abusive. */
export const recordingLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(10, 100),
});

/**
 * Live transcription chunks: the agent streams ~2s audio windows, so a long
 * session sends a few thousand calls. Keyed per recorder session rather than
 * IP because every recorder agent shares the server's egress address.
 */
/**
 * Client-side recording chunks: the mentor's browser posts a ~10s MediaRecorder
 * slice per call (~360/hour), keyed by consultation like live notes.
 */
export const recordingChunksLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(4000, 8000),
  keyGenerator: (req: Request) => req.params?.id ?? req.ip ?? 'unknown',
});

export const liveNotesLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: dev(4000, 8000),
  keyGenerator: (req: Request) => req.recorder?.consultationId ?? req.ip ?? 'unknown',
});
