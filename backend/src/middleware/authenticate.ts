import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { User } from '../models/User.js';
import { verifyAccessToken } from '../services/token.service.js';
import { AppError } from '../utils/AppError.js';

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.header('authorization');
    if (!header || !header.startsWith('Bearer ')) {
      throw AppError.unauthorized('Missing access token.');
    }

    const claims = await verifyAccessToken(header.slice(7).trim());
    const user = await User.findById(claims.userId)
      .select('name email role tokenVersion emailVerified')
      .lean();

    if (!user) {
      throw AppError.unauthorized('Account no longer exists.');
    }

    if (user.tokenVersion !== claims.tokenVersion) {
      throw AppError.unauthorized('Your session is no longer valid. Please log in again.');
    }
    if (user.role !== claims.role) {
      throw AppError.unauthorized('Your account permissions have changed. Please log in again.');
    }
    if (env.REQUIRE_EMAIL_VERIFICATION && !user.emailVerified) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Please verify your email address before continuing.',
      );
    }

    req.auth = claims;
    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireRole(...roles: Array<'user' | 'mentor' | 'admin'>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(AppError.unauthorized());
      return;
    }
    if (!req.user || !roles.includes(req.user.role)) {
      next(AppError.forbidden());
      return;
    }
    next();
  };
}
