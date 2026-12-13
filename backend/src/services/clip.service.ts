import { execFile } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { v2 as cloudinary } from 'cloudinary';
import { Consultation } from '../models/Consultation.js';
import { Post } from '../models/Post.js';
import { ProfessionalApplication } from '../models/ProfessionalApplication.js';
import { notifyConsultationChangedById } from './consultation.service.js';
import { signedRecordingUrl } from './recording.service.js';
import { logger } from '../config/logger.js';
// Importing the Cloudinary service applies the shared SDK configuration.
import './cloudinary.service.js';

const require = createRequire(import.meta.url);
const ffmpegPath: string = require('@ffmpeg-installer/ffmpeg').path as string;

export const DEMO_CLIP_MAX_SECONDS = 60;

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath, args, { timeout: 5 * 60 * 1000 }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

async function setClipStatus(
  consultationId: string,
  status: 'processing' | 'ready' | 'failed',
  error?: string,
): Promise<void> {
  await Consultation.updateOne(
    { _id: consultationId },
    {
      $set: {
        'recording.demoClipStatus': status,
        'recording.demoClipError': error ? error.slice(0, 500) : null,
      },
    },
  ).catch(() => undefined);
}

/**
 * Publishes a short highlight (~60s) of a finished recording as a profile
 * demo video on the mentor's profile. Idempotent: one clip per consultation.
 *
 * Fast path: FFmpeg reads the signed Cloudinary URL directly with input
 * seeking (CDN range requests) and stream-copies the segment — no full
 * download, no re-encode, finishes in seconds. Falls back to a local
 * download + re-encode if URL streaming fails. Short (<15s) recordings are
 * published whole via a Cloudinary-side copy (upload from URL).
 */
export async function generateDemoClip(consultationId: string): Promise<void> {
  logger.info({ consultationId }, 'Demo clip generation started');
  const consultation = await Consultation.findById(consultationId)
    .select(
      'mentorId topic recording.status recording.publicId recording.mimeType recording.durationSeconds',
    )
    .lean();
  if (!consultation) {
    logger.warn({ consultationId }, 'Demo clip skipped: consultation not found');
    return;
  }
  const recording = consultation.recording;
  if (recording.status !== 'ready' || !recording.publicId) {
    logger.warn(
      { consultationId, recordingStatus: recording.status, hasPublicId: Boolean(recording.publicId) },
      'Demo clip skipped: recording not ready',
    );
    return;
  }

  const clipPublicId = `consultation_${consultationId}`;
  const alreadyMade = await Post.exists({
    videoPublicId: clipPublicId,
    videoPlacement: 'profile',
  });
  if (alreadyMade) {
    await setClipStatus(consultationId, 'ready');
    return;
  }

  await setClipStatus(consultationId, 'processing');
  const downloadUrl = signedRecordingUrl(recording.publicId, recording.mimeType ?? 'video/webm');
  if (!downloadUrl) {
    await setClipStatus(consultationId, 'failed', 'Recording URL unavailable.');
    return;
  }

  // Browser-reported duration is authoritative here (MediaRecorder WebMs
  // carry no duration header for ffprobe to read).
  const duration = Number(recording.durationSeconds ?? 0);
  const isShort = duration > 0 && duration < 15;
  const clipLength = isShort
    ? duration
    : duration > 0
      ? Math.min(DEMO_CLIP_MAX_SECONDS, duration)
      : DEMO_CLIP_MAX_SECONDS;
  const start = isShort
    ? 0
    : duration > 0
      ? Math.min(Math.max(duration * 0.25, 0), Math.max(duration - clipLength, 0))
      : 10;

  const stamp = Date.now();
  const clipPath = path.join(tmpdir(), `lynqq-clip-${stamp}.webm`);
  const sourcePath = path.join(tmpdir(), `lynqq-clip-src-${stamp}.webm`);
  let uploadPath: string | null = null;

  try {
    // PRIMARY: Cloudinary trims during upload (their servers, seconds — no
    // local download/encode on our throttled CPU). The stored asset is the
    // trimmed segment only; the full private recording stays private.
    let cloudUploaded: Awaited<ReturnType<typeof cloudinary.uploader.upload>> | null = null;
    if (!isShort) {
      try {
        logger.info({ consultationId, start, clipLength }, 'Demo clip: Cloudinary upload transformation');
        cloudUploaded = await cloudinary.uploader.upload(downloadUrl, {
          folder: 'lynqq/demo-clips',
          public_id: clipPublicId,
          resource_type: 'video',
          overwrite: true,
          transformation: [
            {
              start_offset: start,
              end_offset: start + clipLength,
              width: 854,
              crop: 'limit',
              format: 'mp4',
            },
          ],
        });
        logger.info({ consultationId }, 'Demo clip: trimmed by Cloudinary');
      } catch (cloudError) {
        logger.warn(
          { err: cloudError, consultationId },
          'Demo clip Cloudinary trim failed; falling back to local ffmpeg',
        );
        cloudUploaded = null;
      }
    }

    if (cloudUploaded) {
      // Done — skip local processing entirely.
    } else if (isShort) {
      logger.info({ consultationId, duration }, 'Demo clip: short recording, publishing whole file');
    } else {
      // PRIMARY fast path: stream-copy directly from the signed CDN URL.
      // Input seeking + range requests mean we only transfer the segment.
      try {
        logger.info({ consultationId, start, clipLength }, 'Demo clip: stream-copy from CDN URL');
        await runFfmpeg([
          '-ss', String(start),
          '-i', downloadUrl,
          '-t', String(clipLength),
          '-c', 'copy',
          '-avoid_negative_ts', 'make_zero',
          '-y', clipPath,
        ]);
        uploadPath = clipPath;
      } catch (streamError) {
        // FALLBACK: download locally and re-encode (frame-accurate), then
        // stream-copy the local file if even the encoder is unavailable.
        logger.warn(
          { err: streamError, consultationId },
          'Demo clip URL streaming failed; downloading locally',
        );
        const response = await fetch(downloadUrl);
        if (!response.ok) {
          throw new Error(`Recording download failed (${response.status}).`);
        }
        await writeFile(sourcePath, Buffer.from(await response.arrayBuffer()));
        const mp4Path = clipPath.replace(/\.webm$/, '.mp4');
        try {
          await runFfmpeg([
            '-ss', String(start),
            '-i', sourcePath,
            '-t', String(clipLength),
            '-vf', 'scale=854:-2',
            '-c:v', 'libx264',
            '-preset', 'ultrafast',
            '-crf', '28',
            '-c:a', 'aac',
            '-movflags', '+faststart',
            '-y', mp4Path,
          ]);
          uploadPath = mp4Path;
        } catch {
          await runFfmpeg([
            '-ss', String(start),
            '-i', sourcePath,
            '-t', String(clipLength),
            '-c', 'copy',
            '-avoid_negative_ts', 'make_zero',
            '-y', clipPath,
          ]);
          uploadPath = clipPath;
        }
      }
    }

    // Short recordings skip local work entirely: Cloudinary copies from the
    // signed URL server-side. Longer clips upload the produced segment file.
    const uploaded =
      cloudUploaded ??
      (isShort
        ? await cloudinary.uploader.upload(downloadUrl, {
          folder: 'lynqq/demo-clips',
          public_id: clipPublicId,
          resource_type: 'video',
          overwrite: true,
        })
      : await cloudinary.uploader.upload(uploadPath ?? clipPath, {
          folder: 'lynqq/demo-clips',
          public_id: clipPublicId,
          resource_type: 'video',
          overwrite: true,
        }));

    const application = await ProfessionalApplication.findOne({
      userId: consultation.mentorId,
      status: 'Approved',
    })
      .select('sector')
      .lean<{ sector?: string } | null>();
    const sector = (application?.sector as
      | 'Product & AI'
      | 'Venture'
      | 'Design'
      | 'Growth'
      | undefined) ?? 'Product & AI';

    const topic = consultation.topic?.trim() || '1-on-1 session';

    // Permanent LYNQQ watermark burned into the demo clip (bottom-right,
    // semi-transparent) via a Cloudinary eager transformation derivative.
    let demoVideoUrl = uploaded.secure_url;
    try {
      const watermarked = await cloudinary.uploader.explicit(clipPublicId, {
        type: 'upload',
        eager_async: false,
        eager: [
          {
            overlay: 'text:arial_30:LYNQQ',
            gravity: 'south_east',
            x: 16,
            y: 14,
            opacity: 75,
            width: 220,
            crop: 'scale',
            format: 'mp4',
          },
        ],
      });
      const eagerUrl = (watermarked as { eager?: Array<{ secure_url?: string }> }).eager?.[0]
        ?.secure_url;
      if (eagerUrl) demoVideoUrl = eagerUrl;
    } catch (watermarkError) {
      logger.warn(
        { err: watermarkError, consultationId },
        'Demo clip watermark failed; publishing unwatermarked clip',
      );
    }
    // Thumbnail = a representative frame of the clip itself, generated by
    // Cloudinary on the fly (seek a few seconds in, deliver as JPG).
    const thumbOffset = Math.max(0, Math.min(5, Math.floor(clipLength / 2)));
    const videoThumbnailUrl = demoVideoUrl.replace(
      '/video/upload/',
      `/video/upload/so_${thumbOffset},w_640,c_fill,f_jpg/`,
    );
    await Post.create({
      author: consultation.mentorId,
      kind: 'video',
      videoPlacement: 'profile',
      title: `Session highlight: ${topic}`.slice(0, 160),
      body: `A short highlight from a recent LYNQQ 1-on-1 session: ${topic}.`,
      sector,
      videoUrl: demoVideoUrl,
      videoThumbnailUrl,
      videoPublicId: clipPublicId,
      videoDuration: formatDuration(clipLength),
    });
    await setClipStatus(consultationId, 'ready');
    // Live-refresh both dashboards so the new demo appears without a reload.
    await notifyConsultationChangedById(consultationId, 'demo-clip-ready').catch(() => undefined);
    logger.info(
      { consultationId, mentorId: String(consultation.mentorId), clipLength: Math.round(clipLength) },
      'Demo clip published to mentor profile',
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Demo clip generation failed.';
    logger.error({ err: error, consultationId }, 'Demo clip generation failed');
    await setClipStatus(consultationId, 'failed', message);
    throw error;
  } finally {
    await rm(sourcePath, { force: true }).catch(() => undefined);
    await rm(clipPath, { force: true }).catch(() => undefined);
    await rm(clipPath.replace(/\.webm$/, '.mp4'), { force: true }).catch(() => undefined);
  }
}
