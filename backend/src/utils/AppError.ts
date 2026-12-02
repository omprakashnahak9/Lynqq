export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'ACCOUNT_LOCKED'
  | 'EMAIL_NOT_VERIFIED'
  | 'INVALID_TOKEN'
  | 'SERVICE_UNAVAILABLE'
  | 'UPLOAD_FAILED'
  | 'INTERNAL_ERROR';

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;
  readonly expose: boolean;

  constructor(
    statusCode: number,
    code: ErrorCode,
    message: string,
    details?: Record<string, unknown>,
    expose = statusCode < 500,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.expose = expose;
    Error.captureStackTrace?.(this, AppError);
  }

  static badRequest(message: string, details?: Record<string, unknown>): AppError {
    return new AppError(400, 'VALIDATION_ERROR', message, details);
  }

  static unauthorized(message = 'Authentication required.'): AppError {
    return new AppError(401, 'UNAUTHORIZED', message);
  }

  static forbidden(message = 'You do not have permission to do that.'): AppError {
    return new AppError(403, 'FORBIDDEN', message);
  }

  static notFound(message = 'Resource not found.'): AppError {
    return new AppError(404, 'NOT_FOUND', message);
  }

  static conflict(message: string, details?: Record<string, unknown>): AppError {
    return new AppError(409, 'CONFLICT', message, details);
  }

  static validation(message: string, details?: Record<string, unknown>): AppError {
    return new AppError(422, 'VALIDATION_ERROR', message, details);
  }

  static locked(message = 'Too many failed attempts. Try again later.'): AppError {
    return new AppError(423, 'ACCOUNT_LOCKED', message);
  }

  static invalidToken(message = 'This link is invalid or has expired.'): AppError {
    return new AppError(400, 'INVALID_TOKEN', message);
  }

  /** 503 with a safe, user-facing message (e.g. optional integration unset). */
  static serviceUnavailable(message = 'This feature is temporarily unavailable.'): AppError {
    return new AppError(503, 'SERVICE_UNAVAILABLE', message, undefined, true);
  }
}
