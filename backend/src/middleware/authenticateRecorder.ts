import type { NextFunction, Request, Response } from 'express';
import { verifyRecorderToken } from '../services/meeting.service.js';
import { AppError } from '../utils/AppError.js';

/**
 * Authenticates the automated recording agent. The token is scoped to a single
 * consultation and can never act as a member or mentor.
 */
export async function authenticateRecorder(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const header = req.header('authorization');
    if (!header || !header.startsWith('Bearer ')) {
      throw AppError.unauthorized('Missing recorder token.');
    }

    const claims = await verifyRecorderToken(header.slice(7).trim());
    if (req.params.id && String(req.params.id) !== claims.consultationId) {
      throw AppError.forbidden('Recorder token is not valid for this session.');
    }

    req.recorder = { consultationId: claims.consultationId };
    next();
  } catch (error) {
    next(error);
  }
}
