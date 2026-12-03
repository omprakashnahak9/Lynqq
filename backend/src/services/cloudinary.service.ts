import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

// Cloudinary folder created in the dashboard: Home / link / profile pictures.
export const AVATAR_FOLDER = 'link/profile pictures';
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const ALLOWED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

if (env.cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

export interface UploadedAvatar {
  url: string;
  publicId: string;
}

/**
 * Uploads (or replaces) a user's avatar. A deterministic public id keeps one
 * asset per user, so old photos are overwritten instead of orphaned.
 */
export async function uploadAvatar(
  userId: string,
  buffer: Buffer,
  _mimeType: string,
): Promise<UploadedAvatar> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Profile photo uploads are not configured. Add the Cloudinary credentials to the API environment.',
    );
  }

  return new Promise<UploadedAvatar>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: AVATAR_FOLDER,
        public_id: `user_${userId}`,
        overwrite: true,
        invalidate: true,
        resource_type: 'image',
        transformation: [
          { width: 512, height: 512, crop: 'fill', gravity: 'face' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      },
      (error, result) => {
        if (error || !result) {
          logger.error({ err: error, userId }, 'Cloudinary avatar upload failed');
          reject(
            new AppError(
              502,
              'UPLOAD_FAILED',
              'Could not upload the profile photo. Please try again.',
            ),
          );
          return;
        }

        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );

    stream.end(buffer);
  });
}
