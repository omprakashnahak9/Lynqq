import { rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { assertVideoFile } from '../utils/fileSignature.js';
// Importing the Cloudinary service applies the shared SDK configuration, so
// uploads from this module use the same credentials as every other upload.
import './cloudinary.service.js';

// Cloudinary folder created in the dashboard: Home / lynqq / sessions-recording.
export const RECORDING_FOLDER = 'lynqq/sessions-recording';

/**
 * Transient staging dir for recorder uploads (multer writes here, the file is
 * uploaded to Cloudinary and deleted immediately). Recordings are NEVER kept
 * on local disk — Cloudinary is the only permanent store.
 */
export function incomingRecordingDir(): string {
  return path.resolve(env.RECORDING_DIR, '.incoming');
}

export interface StoredRecording {
  storage: 'cloudinary';
  url: string | null;
  publicId: string | null;
  sizeBytes: number;
}

/**
 * Uploads a finished recording to Cloudinary (private) and deletes the local
 * staging file. There is intentionally no local-storage fallback.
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

  // Magic-byte sniffing: the declared recording MIME is client-controlled.
  try {
    await assertVideoFile(input.tempPath, 'The recording must be a WebM or MP4 video.');
  } catch (error) {
    await rm(input.tempPath, { force: true }).catch(() => undefined);
    throw error;
  }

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
      // Short-lived: this URL is only used server-side (stream proxy,
      // summary/clip generation), never handed to browsers anymore.
      expires_at: Math.floor(Date.now() / 1000) + 10 * 60,
    });
  } catch (error) {
    logger.warn({ err: error, publicId }, 'Could not sign recording URL');
    return null;
  }
}
