import type { ZodTypeAny } from 'zod';
import { ZodError } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../utils/AppError.js';

type RequestPart = 'body' | 'query' | 'params';

type Schemas = Partial<Record<RequestPart, ZodTypeAny>>;

function flattenIssues(error: ZodError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_';
    if (!details[key]) {
      details[key] = issue.message;
    }
  }
  return details;
}

/**
 * Validates and *replaces* request parts with their parsed output, so
 * controllers only ever see typed, coerced, stripped data.
 */
export function validate(schemas: Schemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      for (const part of Object.keys(schemas) as RequestPart[]) {
        const schema = schemas[part];
        if (!schema) continue;
        const parsed = schema.parse(req[part]);
        if (part === 'query') {
          // Express 4 exposes req.query as a plain object.
          req.query = parsed as Request['query'];
        } else {
          req[part] = parsed as never;
        }
      }
      next();
    } catch (error) {
      if (error instanceof ZodError) {
        next(AppError.validation('Some fields need attention.', flattenIssues(error)));
        return;
      }
      next(error);
    }
  };
}
