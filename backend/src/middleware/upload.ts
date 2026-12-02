import multer from 'multer';
import { AppError } from '../utils/AppError.js';
import { ALLOWED_AVATAR_TYPES, MAX_AVATAR_BYTES } from '../services/cloudinary.service.js';

/**
 * Accepts a single `avatar` file in memory so it can be streamed to
 * Cloudinary. Validation here is about size and declared MIME type; Cloudinary
 * additionally sniffs the actual image contents.
 */
export const avatarUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AVATAR_BYTES,
    files: 1,
    fields: 5,
  },
  fileFilter: (_req, file, callback) => {
    if (!(ALLOWED_AVATAR_TYPES as readonly string[]).includes(file.mimetype)) {
      callback(AppError.validation('Profile photos must be JPEG, PNG, or WebP images.'));
      return;
    }
    callback(null, true);
  },
});
