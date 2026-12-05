import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

// Cloudinary folder created in the dashboard: Home / lynqq / profile pictures.
export const AVATAR_FOLDER = 'lynqq/profile pictures';
export const APPLICATION_DOCUMENT_FOLDER = 'lynqq/documents';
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

export interface UploadedApplicationDocument {
  url: string;
  publicId: string;
  resourceType: 'image' | 'raw';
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

export async function uploadApplicationDocument(
  userId: string,
  slotId: string,
  file: { buffer: Buffer; originalname: string; mimetype: string },
): Promise<UploadedApplicationDocument> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Application document uploads are not configured. Add the Cloudinary credentials to the API environment.',
    );
  }

  const resourceType = file.mimetype === 'application/pdf' ? 'raw' : 'image';

  return new Promise<UploadedApplicationDocument>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: APPLICATION_DOCUMENT_FOLDER,
        public_id: `${userId}/${slotId}`,
        overwrite: true,
        invalidate: true,
        resource_type: resourceType,
        type: 'authenticated',
        filename_override: file.originalname,
      },
      (error, result) => {
        if (error || !result) {
          logger.error({ err: error, userId, slotId }, 'Cloudinary application document upload failed');
          reject(
            new AppError(
              502,
              'UPLOAD_FAILED',
              'Could not upload an application document. Please try again.',
            ),
          );
          return;
        }

        resolve({ url: result.secure_url, publicId: result.public_id, resourceType });
      },
    );

    stream.end(file.buffer);
  });
}

export async function deleteApplicationDocument(
  publicId: string,
  resourceType: 'image' | 'raw',
): Promise<void> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Application document storage is not configured. Add the Cloudinary credentials to the API environment.',
    );
  }

  await new Promise<void>((resolve, reject) => {
    cloudinary.uploader.destroy(
      publicId,
      { resource_type: resourceType, type: 'authenticated', invalidate: true },
      (error, result) => {
        if (error || (result?.result !== 'ok' && result?.result !== 'not found')) {
          logger.error({ err: error, result, publicId }, 'Cloudinary application document deletion failed');
          reject(
            new AppError(
              502,
              'UPLOAD_FAILED',
              'Could not remove a private application document. Please try again.',
            ),
          );
          return;
        }
        resolve();
      },
    );
  });
}

export function getApplicationDocumentUrl(
  publicId: string,
  format: 'pdf' | 'jpg' | 'png' | 'webp',
  resourceType: 'image' | 'raw',
  options: { attachment?: boolean } = {},
): { url: string; expiresAt: Date } {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Application document storage is not configured. Add the Cloudinary credentials to the API environment.',
    );
  }

  const expiresAt = new Date(Date.now() + 5 * 60 * 1000);
  const url = cloudinary.utils.private_download_url(publicId, format, {
    resource_type: resourceType,
    type: 'authenticated',
    expires_at: Math.floor(expiresAt.getTime() / 1000),
    // Only hint the browser to download when explicitly requested; otherwise
    // the signed URL renders inline for the admin preview overlay.
    ...(options.attachment ? { attachment: true } : {}),
  });
  return { url, expiresAt };
}
