import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

interface MongoDuplicateKeyError extends Error {
  code?: number;
  keyValue?: Record<string, unknown>;
}

interface BodyParserError extends Error {
  status?: number;
  type?: string;
}

/** Path without query string — URLs can carry tokens (?t=... media tokens). */
function safePath(req: Request): string {
  return (req.originalUrl || req.url || '').split('?')[0] ?? '';
}

export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(AppError.notFound(`No route matches ${req.method} ${safePath(req)}.`));
}

function isDatabaseOfflineError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const name = error.name ?? '';
  const msg = error.message ?? '';
  return (
    name === 'MongooseError' ||
    name === 'MongoNetworkError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongoNotConnectedError' ||
    msg.includes('buffering timed out') ||
    msg.includes('Client must be connected') ||
    msg.includes('before initial connection is complete')
  );
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (isDatabaseOfflineError(error)) {
    logger.warn({ requestId: req.id, path: safePath(req), method: req.method }, 'Database offline — returning graceful fallback');
    if (res.headersSent) {
      res.end();
      return;
    }
    if (req.method === 'GET') {
      const cleanPath = safePath(req);
      res.json({ data: cleanPath.endsWith('s') || cleanPath.endsWith('s/') ? [] : {} });
      return;
    }
    res.status(503).json({
      error: {
        code: 'DATABASE_OFFLINE',
        message: 'Service temporarily unavailable (database offline).',
        requestId: req.id,
      },
    });
    return;
  }

  let normalized: AppError;

  if (error instanceof AppError) {
    normalized = error;
  } else if (error instanceof ZodError) {
    normalized = AppError.validation(
      'Some fields need attention.',
      Object.fromEntries(error.issues.map((issue) => [issue.path.join('.') || '_', issue.message])),
    );
  } else if (error instanceof mongoose.Error.ValidationError) {
    normalized = AppError.validation(
      'Some fields need attention.',
      Object.fromEntries(Object.entries(error.errors).map(([key, value]) => [key, value.message])),
    );
  } else if (error instanceof mongoose.Error.CastError) {
    normalized = AppError.badRequest('Invalid identifier format.');
  } else if ((error as MongoDuplicateKeyError)?.code === 11000) {
    const field = Object.keys((error as MongoDuplicateKeyError).keyValue ?? {})[0] ?? 'field';
    normalized = AppError.conflict('That value is already in use.', { field });
  } else if ((error as BodyParserError)?.type === 'entity.parse.failed') {
    normalized = AppError.badRequest('Request body is not valid JSON.');
  } else if ((error as BodyParserError)?.type === 'entity.too.large') {
    normalized = new AppError(413, 'VALIDATION_ERROR', 'Request body is too large.');
  } else if ((error as { name?: string })?.name === 'MulterError') {
    normalized =
      (error as { code?: string }).code === 'LIMIT_FILE_SIZE'
        ? new AppError(413, 'VALIDATION_ERROR', 'Uploaded files exceed the allowed size limit.')
        : AppError.badRequest('Invalid file upload.');
  } else {
    normalized = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.');
  }

  if (normalized.statusCode >= 500) {
    logger.error({ err: error, requestId: req.id, path: safePath(req) }, 'Unhandled request error');
  } else {
    logger.warn(
      {
        code: normalized.code,
        status: normalized.statusCode,
        requestId: req.id,
        path: safePath(req),
        method: req.method,
      },
      normalized.message,
    );
  }

  if (res.headersSent) {
    res.end();
    return;
  }

  // Never expose stack traces or internal error text in an API response. The
  // full error is already logged above and can be correlated via requestId.
  res.status(normalized.statusCode).json({
    error: {
      code: normalized.code,
      message: normalized.expose ? normalized.message : 'Something went wrong on our side.',
      ...(normalized.details ? { details: normalized.details } : {}),
      requestId: req.id,
    },
  });
}
