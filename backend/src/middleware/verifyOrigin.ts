import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * CSRF defence for cookie-authenticated endpoints. Browsers always send an
 * Origin header on cross-site state-changing requests; we reject anything that
 * is not on the allowlist. Requests without an Origin header (server-to-server,
 * curl, native apps) are allowed and rely on the bearer token instead.
 */
export function verifyOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.header('origin');

  if (!origin) {
    next();
    return;
  }

  if (!env.allowedOrigins.includes(origin)) {
    next(AppError.forbidden('Request origin is not allowed.'));
    return;
  }

  next();
}
