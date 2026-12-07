import multer from 'multer';
import {
  ALLOWED_POST_IMAGE_TYPES,
  ALLOWED_POST_VIDEO_TYPES,
  MAX_POST_IMAGE_BYTES,
  MAX_POST_VIDEO_BYTES,
} from '../services/cloudinary.service.js';
import { AppError } from '../utils/AppError.js';

export { MAX_POST_IMAGE_BYTES, MAX_POST_VIDEO_BYTES };

export const postUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    // Images are checked against their tighter limit once the file is parsed.
    fileSize: MAX_POST_VIDEO_BYTES,
    files: 10,
    // title, body, sector, kind, videoPlacement and a small safety margin.
    fields: 8,
    fieldSize: 16_000,
  },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname === 'images') {
      if (!(ALLOWED_POST_IMAGE_TYPES as readonly string[]).includes(file.mimetype)) {
        callback(AppError.validation('Post images must be JPEG, PNG, or WebP files.'));
        return;
      }
      callback(null, true);
      return;
    }

    if (file.fieldname === 'videos') {
      if (!(ALLOWED_POST_VIDEO_TYPES as readonly string[]).includes(file.mimetype)) {
        callback(AppError.validation('Videos must be MP4, WebM, or MOV files.'));
        return;
      }
      callback(null, true);
      return;
    }

    callback(AppError.validation('Unexpected file field.'));
  },
});
