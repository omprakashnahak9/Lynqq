import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError.js';

const MAX_DEPTH = 6;

function inspect(value: unknown, path: string, depth: number): void {
  if (depth > MAX_DEPTH) {
    throw AppError.badRequest('Request payload is nested too deeply.');
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => inspect(item, `${path}[${index}]`, depth + 1));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        throw AppError.badRequest('Request contains a disallowed field.', { field: `${path}.${key}` });
      }
      inspect(child, `${path}.${key}`, depth + 1);
    }
  }
}

/**
 * Blocks MongoDB operator injection ($gt, $where, dotted paths) and prototype
 * pollution keys before they ever reach a query or a Zod schema.
 */
export function rejectDangerousKeys(req: Request, _res: Response, next: NextFunction): void {
  try {
    inspect(req.body, 'body', 0);
    inspect(req.query, 'query', 0);
    inspect(req.params, 'params', 0);
    next();
  } catch (error) {
    next(error);
  }
}
