import type { NextFunction, Request, Response } from 'express';
import { RateBucket } from '../models/RateBucket.js';
import { logger } from '../config/logger.js';

export interface DbLimiterOptions {
  /** Stable bucket namespace (one per limiter). */
  name: string;
  windowMs: number;
  limit: number;
  /** e.g. login: only count failed attempts (decrement on success). */
  skipSuccessfulRequests?: boolean;
  /** Bucket keys for this request (default: IP). Multiple keys = all counted. */
  keyFn?: (req: Request) => string[];
}

/**
 * Database-backed fixed-window limiter. Counters live in MongoDB so they
 * survive restarts and are shared across instances — an attacker cannot
 * reset their budget by waiting for a redeploy or spreading across nodes.
 * Fails OPEN on DB errors (availability over strictness) with a warning.
 */
export function dbRateLimiter(options: DbLimiterOptions) {
  const { windowMs, limit, skipSuccessfulRequests = false } = options;
  const keyFn = options.keyFn ?? ((req: Request) => [`${req.ip ?? 'unknown'}`]);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const keys = keyFn(req).map((key) => `${options.name}:${key}`.slice(0, 180));
    const now = new Date();
    const expiresAt = new Date(now.getTime() + windowMs);
    const touched: string[] = [];

    try {
      for (const key of keys) {
        // Fast path: increment inside a live window.
        const incremented = await RateBucket.findOneAndUpdate(
          { _id: key, expiresAt: { $gt: now } },
          { $inc: { count: 1 } },
          { new: true },
        ).lean<{ count: number } | null>();
        if (incremented) {
          touched.push(key);
          if (incremented.count > limit) {
            res.status(429).json({
              error: {
                code: 'RATE_LIMITED',
                message: 'Too many requests. Please slow down and try again shortly.',
                requestId: res.getHeader('X-Request-Id'),
              },
            });
            return;
          }
          continue;
        }
        // New or expired window: (re)create with count=1, race-safe via upsert.
        try {
          await RateBucket.updateOne(
            { _id: key },
            { $set: { count: 1, windowStart: now, expiresAt } },
            { upsert: true },
          );
          touched.push(key);
        } catch {
          // Lost a create race — count it as a hit on the winner's bucket.
          const raced = await RateBucket.findOneAndUpdate(
            { _id: key },
            { $inc: { count: 1 } },
            { new: true },
          ).lean<{ count: number } | null>();
          touched.push(key);
          if (raced && raced.count > limit) {
            res.status(429).json({
              error: {
                code: 'RATE_LIMITED',
                message: 'Too many requests. Please slow down and try again shortly.',
                requestId: res.getHeader('X-Request-Id'),
              },
            });
            return;
          }
        }
      }
    } catch (error) {
      logger.warn({ err: error }, 'DB rate limiter unavailable; failing open');
      next();
      return;
    }

    if (skipSuccessfulRequests && touched.length > 0) {
      res.on('finish', () => {
        if (res.statusCode < 400) {
          void RateBucket.updateMany(
            { _id: { $in: touched } },
            [{ $set: { count: { $max: [{ $subtract: ['$count', 1] }, 0] } } }],
          ).catch(() => undefined);
        }
      });
    }

    next();
  };
}
