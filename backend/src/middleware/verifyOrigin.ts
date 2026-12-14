import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * CSRF defence for cookie-authenticated endpoints. Browsers always send an
 * Origin header on cross-site state-changing requests; we reject anything that
 * is not on the allowlist. Requests without an Origin header are non-browser
 * clients and must authenticate with a Bearer token instead of the cookie —
 * in production a mutating request with neither is rejected outright, so the
 * SameSite=None refresh cookie can never be ridden by an origin-less request.
 */
export function verifyOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.header('origin');

  if (!origin) {
    const mutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
    if (env.isProduction && mutating && !req.header('authorization')) {
      next(AppError.forbidden('Missing Origin header.'));
      return;
    }
    next();
    return;
  }

  // Never trust caller-supplied forwarded headers for the CSRF decision:
  // compare Origin against the raw Host the request actually arrived on.
  // Cross-origin deployments (separate frontend/API hosts) pass via the
  // explicit allowlist below instead.
  const requestHost = (req.header('host') || '').split(',')[0]?.trim();
  let isSameOrigin = false;
  if (requestHost) {
    try {
      isSameOrigin = new URL(origin).host === requestHost;
    } catch {
      isSameOrigin = false;
    }
  }

  if (!isSameOrigin && !env.allowedOrigins.includes(origin)) {
    next(AppError.forbidden('Request origin is not allowed.'));
    return;
  }

  next();
}
