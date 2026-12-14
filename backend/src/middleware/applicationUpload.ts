import multer from 'multer';
import { AppError } from '../utils/AppError.js';

export const MAX_APPLICATION_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const APPLICATION_DOCUMENT_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

export const applicationUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_APPLICATION_DOCUMENT_BYTES,
    files: 3,
    fields: 1,
    fieldSize: 32_000,
  },
  fileFilter: (_req, file, callback) => {
    if (!(APPLICATION_DOCUMENT_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(AppError.validation('Application documents must be PDF, JPEG, PNG, or WebP files.'));
      return;
    }
    callback(null, true);
  },
});
