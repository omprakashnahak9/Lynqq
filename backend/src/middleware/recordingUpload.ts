import { mkdirSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { incomingRecordingDir } from '../services/recording.service.js';

const ALLOWED_RECORDING_TYPES = new Set(['video/webm', 'audio/webm', 'video/mp4']);

const incomingDir = incomingRecordingDir();
mkdirSync(incomingDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => callback(null, incomingDir),
  filename: (req, _file, callback) => {
    const id = String(req.params.id ?? 'unknown');
    callback(null, `${id}-${Date.now()}.webm`);
  },
});

export const recordingUpload = multer({
  storage,
  limits: {
    fileSize: env.RECORDING_MAX_BYTES,
    files: 1,
    fields: 8,
  },
  fileFilter: (_req, file, callback) => {
    // Browsers send the Blob's full type (e.g. "video/webm;codecs=vp9,opus")
    // as the part mimetype; compare only the bare media type.
    const mediaType = file.mimetype.split(';')[0]?.trim().toLowerCase();
    if (!mediaType || !ALLOWED_RECORDING_TYPES.has(mediaType)) {
      callback(AppError.validation('Unsupported recording format.'));
      return;
    }
    callback(null, true);
  },
});

export const recordingTempDir = path.resolve(env.RECORDING_DIR, '.incoming');

/**
 * Removes the temp upload if a later middleware (validation or the controller)
 * rejects the request, so a failed upload never leaves an orphaned file.
 */
export function cleanupRecordingUpload(
  error: unknown,
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const file = req.file;
  if (file?.path) {
    void rm(file.path, { force: true }).catch(() => undefined);
  }
  next(error);
}
