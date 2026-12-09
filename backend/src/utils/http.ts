import type { Response } from 'express';

export function sendData<T>(res: Response, data: T, statusCode = 200): void {
  res.status(statusCode).json({ data });
}

export function sendPaginated<T>(
  res: Response,
  payload: {
    items: T[];
    page: number;
    limit: number;
    total: number;
    hasMore: boolean;
  },
  extra: Record<string, unknown> = {},
): void {
  res.status(200).json({
    data: payload.items,
    page: payload.page,
    limit: payload.limit,
    total: payload.total,
    hasMore: payload.hasMore,
    ...extra,
  });
}

export function sendNoContent(res: Response): void {
  res.status(204).end();
}
