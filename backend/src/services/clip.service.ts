import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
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

/**
 * Resolved lazily at clip time (never at import): if the bundled ffmpeg
 * binary is missing on this host (e.g. platform package skipped during
 * install), the server must still boot — only clip generation fails.
 */
function ffmpegPath(): string {
  try {
    const bundled = require('@ffmpeg-installer/ffmpeg') as { path?: string };
    if (bundled.path && existsSync(bundled.path)) return bundled.path;
  } catch {
    // Fall through to a system ffmpeg on PATH.
  }
  return 'ffmpeg';
}

export const DEMO_CLIP_MAX_SECONDS = 60;

/**
 * LYNQQ watermark baked into the demo asset at upload time: large, bold,
 * white, centered in the frame so it is clearly visible while watching.
 */
const WATERMARK_TRANSFORM = {
  overlay: 'text:arial_44_bold:LYNQQ',
  gravity: 'center',
  color: 'white',
  opacity: 85,
  width: 320,
  crop: 'scale',
};

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath(), args, { timeout: 3 * 60 * 1000 }, (error) => {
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
  status: 'processing' | 'ready' | 'failed' | 'skipped',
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

interface ClipContext {
  consultationId: string;
  mentorId: unknown;
  topic: string;
  clipPublicId: string;
  clipLength: number;
}

/** Watermarks the uploaded clip, creates the profile demo post, flips status. */
async function publishDemoPost(ctx: ClipContext, uploaded: { secure_url: string }): Promise<void> {
  const { consultationId, mentorId, topic, clipPublicId, clipLength } = ctx;

  // The LYNQQ watermark is baked in at upload time (WATERMARK_TRANSFORM on
  // every demo upload), so the stored asset itself is watermarked.
  const demoVideoUrl = uploaded.secure_url;

  const application = await ProfessionalApplication.findOne({
    userId: mentorId,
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

  // Thumbnail = a representative frame of the clip itself (Cloudinary on-the-fly).
  const thumbOffset = Math.max(0, Math.min(5, Math.floor(clipLength / 2)));
  const videoThumbnailUrl = demoVideoUrl.replace(
    '/video/upload/',
    `/video/upload/so_${thumbOffset},w_640,c_fill,f_jpg/`,
  );

  await Post.create({
    author: mentorId,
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
  await notifyConsultationChangedById(consultationId, 'demo-clip-ready').catch(() => undefined);
  logger.info(
    { consultationId, mentorId: String(mentorId), clipLength: Math.round(clipLength) },
    'Demo clip published to mentor profile',
  );
}

function clipWindow(duration: number): { start: number; clipLength: number; isShort: boolean } {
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
  return { start, clipLength, isShort };
}

/** Stream-copy cut (fast, no re-encode). Falls back to re-encode on failure. */
async function cutSegment(
  inputPathOrUrl: string,
  outputPath: string,
  start: number,
  clipLength: number,
): Promise<void> {
  try {
    await runFfmpeg([
      '-ss', String(start),
      '-i', inputPathOrUrl,
      '-t', String(clipLength),
      '-c', 'copy',
      '-avoid_negative_ts', 'make_zero',
      '-y', outputPath,
    ]);
  } catch (copyError) {
    logger.warn({ err: copyError }, 'Demo clip stream-copy failed; re-encoding');
    await runFfmpeg([
      '-ss', String(start),
      '-i', inputPathOrUrl,
      '-t', String(clipLength),
      '-vf', 'scale=854:-2',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-crf', '28',
      '-c:a', 'aac',
      '-movflags', '+faststart',
      '-y', outputPath.replace(/\.webm$/, '.mp4'),
    ]);
  }
}

async function clipAlreadyMade(consultationId: string): Promise<boolean> {
  return Boolean(
    await Post.exists({
      videoPublicId: `consultation_${consultationId}`,
      videoPlacement: 'profile',
    }),
  );
}

/**
 * FAST PATH (preferred): clip straight from the locally staged recording
 * file BEFORE it is uploaded to Cloudinary. Stream-copy on local disk takes
 * seconds — no download, no waiting for the full upload. Called from the
 * client-capture finalize handler while the staged file still exists.
 */
export async function generateDemoClipFromFile(
  consultationId: string,
  sourcePath: string,
  durationSeconds: number,
): Promise<void> {
  const startedAt = Date.now();
  const consultation = await Consultation.findById(consultationId)
    .select('mentorId topic demoClipConsent')
    .lean();
  if (!consultation) return;
  // Privacy gate: no consent at booking = no clip, ever.
  if (!consultation.demoClipConsent) {
    await setClipStatus(consultationId, 'skipped');
    logger.info({ consultationId }, 'Demo clip skipped: member did not consent');
    return;
  }
  if (await clipAlreadyMade(consultationId)) {
    await setClipStatus(consultationId, 'ready');
    return;
  }

  await setClipStatus(consultationId, 'processing');
  const { start, clipLength, isShort } = clipWindow(Number(durationSeconds ?? 0));
  const stamp = Date.now();
  const clipPath = path.join(tmpdir(), `lynqq-clip-${stamp}.webm`);
  try {
    let uploaded: { secure_url: string };
    if (isShort) {
      logger.info({ consultationId, durationSeconds }, 'Demo clip: short recording, publishing whole file');
      uploaded = await cloudinary.uploader.upload(sourcePath, {
        folder: 'lynqq/demo-clips',
        public_id: `consultation_${consultationId}`,
        resource_type: 'video',
        overwrite: true,
        transformation: [WATERMARK_TRANSFORM],
      });
    } else {
      await cutSegment(sourcePath, clipPath, start, clipLength);
      const produced = clipPath;
      uploaded = await cloudinary.uploader.upload(produced, {
        folder: 'lynqq/demo-clips',
        public_id: `consultation_${consultationId}`,
        resource_type: 'video',
        overwrite: true,
        transformation: [WATERMARK_TRANSFORM],
      });
    }
    await publishDemoPost(
      {
        consultationId,
        mentorId: consultation.mentorId,
        topic: consultation.topic?.trim() || '1-on-1 session',
        clipPublicId: `consultation_${consultationId}`,
        clipLength,
      },
      uploaded,
    );
    logger.info(
      { consultationId, elapsedMs: Date.now() - startedAt },
      'Demo clip(from file) done',
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Demo clip generation failed.';
    logger.error({ err: error, consultationId, elapsedMs: Date.now() - startedAt }, 'Demo clip(from file) failed');
    await setClipStatus(consultationId, 'failed', message);
    throw error;
  } finally {
    await rm(clipPath, { force: true }).catch(() => undefined);
    await rm(clipPath.replace(/\.webm$/, '.mp4'), { force: true }).catch(() => undefined);
  }
}

/**
 * Post-hoc path (legacy recorder uploads / safety net): Cloudinary trims
 * during a server-side upload-from-URL; FFmpeg remains the fallback.
 */
export async function generateDemoClip(consultationId: string): Promise<void> {
  const startedAt = Date.now();
  logger.info({ consultationId }, 'Demo clip generation started');
  const consultation = await Consultation.findById(consultationId)
    .select(
      'mentorId topic demoClipConsent recording.status recording.publicId recording.mimeType recording.durationSeconds',
    )
    .lean();
  if (!consultation) return;
  if (!consultation.demoClipConsent) {
    await setClipStatus(consultationId, 'skipped');
    logger.info({ consultationId }, 'Demo clip skipped: member did not consent');
    return;
  }
  const recording = consultation.recording;
  if (recording.status !== 'ready' || !recording.publicId) {
    logger.warn(
      { consultationId, recordingStatus: recording.status },
      'Demo clip skipped: recording not ready',
    );
    return;
  }
  if (await clipAlreadyMade(consultationId)) {
    await setClipStatus(consultationId, 'ready');
    return;
  }

  await setClipStatus(consultationId, 'processing');
  const downloadUrl = signedRecordingUrl(recording.publicId, recording.mimeType ?? 'video/webm');
  if (!downloadUrl) {
    await setClipStatus(consultationId, 'failed', 'Recording URL unavailable.');
    return;
  }

  const duration = Number(recording.durationSeconds ?? 0);
  const { start, clipLength, isShort } = clipWindow(duration);
  const stamp = Date.now();
  const clipPath = path.join(tmpdir(), `lynqq-clip-${stamp}.webm`);
  const sourcePath = path.join(tmpdir(), `lynqq-clip-src-${stamp}.webm`);
  try {
    let uploaded: { secure_url: string };
    if (isShort) {
      uploaded = await cloudinary.uploader.upload(downloadUrl, {
        folder: 'lynqq/demo-clips',
        public_id: `consultation_${consultationId}`,
        resource_type: 'video',
        overwrite: true,
        transformation: [WATERMARK_TRANSFORM],
      });
    } else {
      try {
        logger.info({ consultationId, start, clipLength }, 'Demo clip: Cloudinary upload transformation');
        uploaded = await cloudinary.uploader.upload(downloadUrl, {
          folder: 'lynqq/demo-clips',
          public_id: `consultation_${consultationId}`,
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
            WATERMARK_TRANSFORM,
          ],
        });
        logger.info({ consultationId, elapsedMs: Date.now() - startedAt }, 'Demo clip: trimmed by Cloudinary');
      } catch (cloudError) {
        logger.warn(
          { err: cloudError, consultationId },
          'Demo clip Cloudinary trim failed; cutting locally from URL',
        );
        await cutSegment(downloadUrl, clipPath, start, clipLength);
        uploaded = await cloudinary.uploader.upload(clipPath, {
          folder: 'lynqq/demo-clips',
          public_id: `consultation_${consultationId}`,
          resource_type: 'video',
          overwrite: true,
          transformation: [WATERMARK_TRANSFORM],
        });
      }
    }

    await publishDemoPost(
      {
        consultationId,
        mentorId: consultation.mentorId,
        topic: consultation.topic?.trim() || '1-on-1 session',
        clipPublicId: `consultation_${consultationId}`,
        clipLength,
      },
      uploaded,
    );
    logger.info({ consultationId, elapsedMs: Date.now() - startedAt }, 'Demo clip done');
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Demo clip generation failed.';
    logger.error({ err: error, consultationId, elapsedMs: Date.now() - startedAt }, 'Demo clip generation failed');
    await setClipStatus(consultationId, 'failed', message);
    throw error;
  } finally {
    await rm(sourcePath, { force: true }).catch(() => undefined);
    await rm(clipPath, { force: true }).catch(() => undefined);
    await rm(clipPath.replace(/\.webm$/, '.mp4'), { force: true }).catch(() => undefined);
  }
}
