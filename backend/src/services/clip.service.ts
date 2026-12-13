import { execFile } from 'node:child_process';
import { rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { v2 as cloudinary } from 'cloudinary';
import { Consultation } from '../models/Consultation.js';
import { Post } from '../models/Post.js';
import { ProfessionalApplication } from '../models/ProfessionalApplication.js';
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

async function probeDurationSeconds(filePath: string): Promise<number> {
  const stderr = await new Promise<string>((resolve) => {
    execFile(ffmpegPath, ['-i', filePath], { timeout: 60_000 }, (_error, _stdout, err) => {
      resolve(String(err ?? ''));
    });
  });
  const match = stderr.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
  if (!match) return 0;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

function formatDuration(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Cuts a short highlight (~60s) from a finished session recording and
 * publishes it as a profile demo video on the mentor's profile. Idempotent:
 * one clip per consultation. Failures are logged and swallowed — a clip
 * problem must never affect the session/summary flow.
 */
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
  logger.info({ consultationId }, 'Demo clip: downloading recording');
  const downloadUrl = signedRecordingUrl(recording.publicId, recording.mimeType ?? 'video/webm');
  if (!downloadUrl) return;

  const stamp = Date.now();
  const sourcePath = path.join(tmpdir(), `lynqq-clip-src-${stamp}.webm`);
  const clipPath = path.join(tmpdir(), `lynqq-clip-${stamp}.mp4`);
  try {
    const response = await fetch(downloadUrl);
    if (!response.ok) {
      logger.warn({ status: response.status, consultationId }, 'Could not download recording for demo clip');
      await setClipStatus(consultationId, 'failed', `Recording download failed (${response.status}).`);
      return;
    }
    await writeFile(sourcePath, Buffer.from(await response.arrayBuffer()));

    const probedDuration = await probeDurationSeconds(sourcePath);
    // Browser MediaRecorder WebMs usually carry no duration header, so the
    // probe often reports 0/N/A for perfectly long recordings. Fall back to
    // the duration the mentor browser reported at finalize time.
    const recordedDuration = Number(recording.durationSeconds ?? 0);
    const duration = probedDuration > 0 ? probedDuration : recordedDuration;
    logger.info(
      { consultationId, duration, probedDuration, recordedDuration },
      'Demo clip: recording downloaded, probing duration',
    );
    // Very short recording (<15s): publish the whole recording as the demo
    // as-is — no cutting/encoding at all.
    const isShort = duration > 0 && duration < 15;
    // Unknown duration: take the first 60s — ffmpeg simply stops at EOF if
    // the file is shorter.
    const clipLength = isShort
      ? duration
      : duration > 0
        ? Math.min(DEMO_CLIP_MAX_SECONDS, duration)
        : DEMO_CLIP_MAX_SECONDS;
    // Start a quarter into the call (past greetings/setup), clamp to fit.
    const start = isShort
      ? 0
      : duration > 0
        ? Math.min(Math.max(duration * 0.25, 0), Math.max(duration - clipLength, 0))
        : 0;

    // Re-encode (ultrafast, downscaled) for a frame-accurate 60s cut:
    // stream-copy cuts only land on keyframes and can overrun by ~10s.
    // If the encoder is unavailable on this host, fall back to a stream-copy
    // cut (less accurate boundary, still a usable demo clip).
    let uploadPath = clipPath;
    if (isShort) {
      logger.info({ consultationId, duration }, 'Demo clip: short recording, publishing whole file');
      uploadPath = sourcePath;
    } else try {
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
        '-y', clipPath,
      ]);
    } catch (encodeError) {
      logger.warn(
        { err: encodeError, consultationId },
        'Demo clip re-encode failed; retrying with stream copy',
      );
      uploadPath = clipPath.replace(/\.mp4$/, '-copy.webm');
      await runFfmpeg([
        '-ss', String(start),
        '-i', sourcePath,
        '-t', String(clipLength),
        '-c', 'copy',
        '-avoid_negative_ts', 'make_zero',
        '-y', uploadPath,
      ]);
    }

    const uploaded = await cloudinary.uploader.upload(uploadPath, {
      folder: 'lynqq/demo-clips',
      public_id: clipPublicId,
      resource_type: 'video',
      overwrite: true,
    });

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
    await Post.create({
      author: consultation.mentorId,
      kind: 'video',
      videoPlacement: 'profile',
      title: `Session highlight: ${topic}`.slice(0, 160),
      body: `A short highlight from a recent LYNQQ 1-on-1 session: ${topic}.`,
      sector,
      videoUrl: uploaded.secure_url,
      videoPublicId: clipPublicId,
      videoDuration: formatDuration(clipLength),
    });
    await setClipStatus(consultationId, 'ready');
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
    await rm(clipPath.replace(/\.mp4$/, '-copy.webm'), { force: true }).catch(() => undefined);
  }
}
