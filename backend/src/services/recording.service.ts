import { mkdir, rename, rm, stat, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
// Importing the Cloudinary service applies the shared SDK configuration, so
// uploads from this module use the same credentials as every other upload.
import './cloudinary.service.js';

// Cloudinary folder created in the dashboard: Home / lynqq / sessions-recording.
export const RECORDING_FOLDER = 'lynqq/sessions-recording';

export function recordingFilePath(consultationId: string): string {
  return path.resolve(env.RECORDING_DIR, `${consultationId}.webm`);
}

export function incomingRecordingDir(): string {
  return path.resolve(env.RECORDING_DIR, '.incoming');
}

async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

export interface StoredRecording {
  storage: 'cloudinary' | 'local';
  url: string | null;
  publicId: string | null;
  sizeBytes: number;
}

/**
 * Moves a finished recording out of the upload temp folder into its permanent
 * home. Cloudinary is private-by-default; local files are served only through
 * the authenticated streaming endpoint.
 */
export async function storeRecording(input: {
  consultationId: string;
  tempPath: string;
  mimeType: string;
}): Promise<StoredRecording> {
  const info = await stat(input.tempPath);
  if (info.size <= 0) {
    await rm(input.tempPath, { force: true });
    throw AppError.validation('The recording is empty.');
  }

  if (env.RECORDING_STORAGE === 'cloudinary') {
    if (!env.cloudinaryConfigured) {
      await rm(input.tempPath, { force: true });
      throw AppError.serviceUnavailable('Recording storage is not configured.');
    }

    try {
      const result = await cloudinary.uploader.upload(input.tempPath, {
        folder: RECORDING_FOLDER,
        public_id: `consultation_${input.consultationId}`,
        resource_type: 'video',
        type: 'private',
        overwrite: true,
        chunk_size: 6_000_000,
        timeout: 15 * 60 * 1000,
      });
      await rm(input.tempPath, { force: true });
      return {
        storage: 'cloudinary',
        url: result.secure_url,
        publicId: result.public_id,
        sizeBytes: info.size,
      };
    } catch (error) {
      logger.error({ err: error, consultationId: input.consultationId }, 'Recording upload failed');
      await rm(input.tempPath, { force: true }).catch(() => undefined);
      throw new AppError(502, 'UPLOAD_FAILED', 'Could not store the session recording.');
    }
  }

  const finalPath = recordingFilePath(input.consultationId);
  await ensureDir(path.dirname(finalPath));
  try {
    await rename(input.tempPath, finalPath);
  } catch {
    await copyFile(input.tempPath, finalPath);
    await rm(input.tempPath, { force: true });
  }

  return { storage: 'local', url: null, publicId: null, sizeBytes: info.size };
}

/** Short-lived signed URL for a private Cloudinary recording. */
export function signedRecordingUrl(publicId: string, mimeType: string): string | null {
  if (!env.cloudinaryConfigured) return null;
  try {
    const format = mimeType.includes('mp4') ? 'mp4' : 'webm';
    // Recordings are uploaded as resource_type "video" + type "private"; the
    // signer must use the same values or Cloudinary 404s the (image) URL and
    // the browser fetch fails outright.
    return cloudinary.utils.private_download_url(publicId, format, {
      resource_type: 'video',
      type: 'private',
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    });
  } catch (error) {
    logger.warn({ err: error, publicId }, 'Could not sign recording URL');
    return null;
  }
}
