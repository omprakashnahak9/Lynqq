import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import {
  assertImageBuffer,
  assertVideoBuffer,
  detectImageType,
  detectPdf,
} from '../utils/fileSignature.js';

// Cloudinary folder created in the dashboard: Home / lynqq / profile pictures.
export const AVATAR_FOLDER = 'lynqq/profile pictures';
export const APPLICATION_DOCUMENT_FOLDER = 'lynqq/documents';
export const POST_IMAGE_FOLDER = 'lynqq/posts';
export const POST_VIDEO_FOLDER = 'lynqq/posts';
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_POST_IMAGE_BYTES = 6 * 1024 * 1024;
export const MAX_POST_VIDEO_BYTES = 60 * 1024 * 1024;
export const MAX_POST_VIDEO_SECONDS = 120;
export const MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024;
// 'image/jpg' is a common non-standard picker MIME for JPEGs; content is
// verified by magic-byte sniffing regardless of the declared type.
export const ALLOWED_AVATAR_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;
export const ALLOWED_POST_IMAGE_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;
export const ALLOWED_POST_VIDEO_TYPES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
] as const;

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

export interface UploadedPostVideo extends UploadedAvatar {
  thumbnailUrl: string;
  durationSeconds: number;
}

export interface UploadedApplicationDocument {
  url: string;
  publicId: string;
  resourceType: 'image' | 'raw';
}

export interface UploadedMediaItem {
  url: string;
  publicId: string;
  type: 'image' | 'video';
  thumbnailUrl: string;
  durationSeconds: number | null;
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
  // Magic-byte sniffing: declared MIME is attacker-controlled.
  assertImageBuffer(buffer, 'Profile photo must be a JPEG, PNG, or WebP image.');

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

export async function uploadPostImage(
  userId: string,
  file: { buffer: Buffer; mimetype: string },
): Promise<UploadedAvatar> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Post image uploads are not configured. Add the Cloudinary credentials to the API environment.',
    );
  }
  assertImageBuffer(file.buffer, 'Post images must be JPEG, PNG, or WebP images.');

  return new Promise<UploadedAvatar>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: POST_IMAGE_FOLDER,
        public_id: `${userId}/${Date.now()}`,
        resource_type: 'image',
        transformation: [
          { width: 1600, height: 1600, crop: 'limit' },
          { quality: 'auto', fetch_format: 'auto' },
        ],
      },
      (error, result) => {
        if (error || !result) {
          logger.error({ err: error, userId }, 'Cloudinary post image upload failed');
          reject(
            new AppError(
              502,
              'UPLOAD_FAILED',
              'Could not upload the post image. Please try again.',
            ),
          );
          return;
        }

        resolve({ url: result.secure_url, publicId: result.public_id });
      },
    );

    stream.end(file.buffer);
  });
}

export async function uploadPostVideo(
  userId: string,
  file: { buffer: Buffer; mimetype: string },
): Promise<UploadedPostVideo> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Video uploads are not configured. Add the Cloudinary credentials to the API environment.',
    );
  }
  assertVideoBuffer(file.buffer, 'Post videos must be MP4 or WebM files.');

  return new Promise<UploadedPostVideo>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: POST_VIDEO_FOLDER,
        public_id: `${userId}/${Date.now()}`,
        resource_type: 'video',
        transformation: [{ width: 1280, height: 720, crop: 'limit' }, { quality: 'auto' }],
      },
      (error, result) => {
        if (error || !result) {
          logger.error({ err: error, userId }, 'Cloudinary post video upload failed');
          reject(
            new AppError(
              502,
              'UPLOAD_FAILED',
              'Could not upload the video. Please try again.',
            ),
          );
          return;
        }

        const durationSeconds = Number(result.duration ?? 0);
        if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
          void deletePostVideo(result.public_id);
          reject(
            AppError.validation('We could not read that video. Try exporting it again.'),
          );
          return;
        }

        if (durationSeconds > MAX_POST_VIDEO_SECONDS + 0.5) {
          void deletePostVideo(result.public_id);
          reject(AppError.validation('Videos must be 2 minutes or fewer.'));
          return;
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          thumbnailUrl: result.secure_url.replace(/\.[a-z0-9]+$/i, '.jpg'),
          durationSeconds,
        });
      },
    );

    stream.end(file.buffer);
  });
}

export async function deletePostImage(publicId: string): Promise<void> {
  if (!env.cloudinaryConfigured) return;

  await new Promise<void>((resolve) => {
    cloudinary.uploader.destroy(
      publicId,
      { resource_type: 'image', invalidate: true },
      (error, result) => {
        if (error || (result?.result !== 'ok' && result?.result !== 'not found')) {
          logger.warn({ err: error, result, publicId }, 'Cloudinary post image deletion failed');
        }
        // Image cleanup is best-effort: the post record is already gone.
        resolve();
      },
    );
  });
}

export async function deletePostVideo(publicId: string): Promise<void> {
  if (!env.cloudinaryConfigured) return;

  await new Promise<void>((resolve) => {
    cloudinary.uploader.destroy(
      publicId,
      { resource_type: 'video', invalidate: true },
      (error, result) => {
        if (error || (result?.result !== 'ok' && result?.result !== 'not found')) {
          logger.warn({ err: error, result, publicId }, 'Cloudinary post video deletion failed');
        }
        // Video cleanup is best-effort: the post record is already gone.
        resolve();
      },
    );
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

  // Decide resource type from actual content, not the declared MIME type.
  const isPdf = detectPdf(file.buffer);
  const isImage = detectImageType(file.buffer) !== null;
  if (!isPdf && !isImage) {
    throw AppError.validation('Application documents must be PDF, JPEG, PNG, or WebP files.');
  }
  const resourceType = isPdf ? 'raw' : 'image';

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

/**
 * Uploads multiple media files using Promise.allSettled for proper rollback.
 * If any upload fails, all successfully uploaded files are deleted and an error is thrown.
 */
export async function uploadPostMedia(
  userId: string,
  files: Array<{ buffer: Buffer; mimetype: string; type: 'image' | 'video' }>,
): Promise<UploadedMediaItem[]> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Media uploads are not configured. Add the Cloudinary credentials to the API environment.',
    );
  }

  const uploadPromises = files.map(async (file) => {
    if (file.type === 'image') {
      const result = await uploadPostImage(userId, file);
      return {
        url: result.url,
        publicId: result.publicId,
        type: 'image' as const,
        thumbnailUrl: '',
        durationSeconds: null,
      };
    } else {
      const result = await uploadPostVideo(userId, file);
      return {
        url: result.url,
        publicId: result.publicId,
        type: 'video' as const,
        thumbnailUrl: result.thumbnailUrl,
        durationSeconds: result.durationSeconds,
      };
    }
  });

  const results = await Promise.allSettled(uploadPromises);

  const successful: UploadedMediaItem[] = [];
  const failures: Error[] = [];

  for (const result of results) {
    if (result.status === 'fulfilled') {
      successful.push(result.value);
    } else {
      failures.push(result.reason);
    }
  }

  if (failures.length > 0) {
    // Rollback all successful uploads
    await Promise.allSettled(
      successful.map((item) => {
        if (item.type === 'image') {
          return deletePostImage(item.publicId);
        } else {
          return deletePostVideo(item.publicId);
        }
      }),
    );
    throw failures[0]; // Re-throw the first error
  }

  return successful;
}

/**
 * Deletes multiple media files. Used for cleanup when a post is deleted.
 */
export async function deletePostMedia(
  items: Array<{ publicId: string; type: 'image' | 'video' }>,
): Promise<void> {
  if (!env.cloudinaryConfigured) return;

  await Promise.allSettled(
    items.map((item) => {
      if (item.type === 'image') {
        return deletePostImage(item.publicId);
      } else {
        return deletePostVideo(item.publicId);
      }
    }),
  );
}
