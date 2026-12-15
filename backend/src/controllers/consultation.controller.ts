import type { Request, Response } from 'express';
import { appendFile, mkdir, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Consultation } from '../models/Consultation.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  acceptConsultation,
  attachRecording,
  bookConsultation,
  markRecordingStarted,
  cancelConsultation,
  completeConsultation,
  declineConsultation,
  endConsultation,
  failRecording,
  getConsultation,
  joinConsultation,
  listConsultations,
  rescheduleConsultation,
  type PublicConsultation,
} from '../services/consultation.service.js';
import { signedRecordingUrl, storeRecording } from '../services/recording.service.js';
import { queueSummary } from '../services/summary.service.js';
import { generateDemoClip, generateDemoClipFromFile } from '../services/clip.service.js';
import {
  getSessionFeedback,
  submitSessionFeedback,
} from '../services/feedback.service.js';
import {
  closeLiveSession,
  extractWavPcm,
  feedLiveAudio,
  LIVE_SAMPLE_RATE,
  pcmToWav,
  queueLiveAudio,
} from '../services/liveNotes.service.js';
import { broadcastConsultation, endMeetingRoom } from '../realtime/socket.js';
import { startRecordingAgent } from '../agents/recording.agent.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/http.js';

export async function create(req: Request, res: Response): Promise<void> {
  const body = req.body as {
    mentorId: string;
    topic: string;
    scheduledAt: Date;
  };
  const consultation = await bookConsultation(req.auth!.userId, body);
  sendData(res, { consultation }, 201);
}

export async function list(req: Request, res: Response): Promise<void> {
  const query = req.query as {
    status?: PublicConsultation['status'];
    scope?: 'member' | 'mentor';
  };
  const consultations = await listConsultations(req.auth!.userId, req.auth!.role, query);
  sendData(res, { consultations });
}

export async function get(req: Request, res: Response): Promise<void> {
  const consultation = await getConsultation(req.auth!.userId, req.auth!.role, String(req.params.id ?? ''));
  sendData(res, { consultation });
}

export async function accept(req: Request, res: Response): Promise<void> {
  const consultation = await acceptConsultation(req.auth!.userId, req.auth!.role, String(req.params.id ?? ''));
  endMeetingRoom(consultation.id, consultation.status);
  sendData(res, { consultation });
}

export async function decline(req: Request, res: Response): Promise<void> {
  const consultation = await declineConsultation(req.auth!.userId, req.auth!.role, String(req.params.id ?? ''));
  endMeetingRoom(consultation.id, consultation.status);
  sendData(res, { consultation });
}

export async function cancel(req: Request, res: Response): Promise<void> {
  const { reason } = req.body as { reason?: string };
  const consultation = await cancelConsultation(
    req.auth!.userId,
    req.auth!.role,
    String(req.params.id ?? ''),
    reason,
  );
  endMeetingRoom(consultation.id, consultation.status);
  sendData(res, { consultation });
}

export async function complete(req: Request, res: Response): Promise<void> {
  const consultation = await completeConsultation(req.auth!.userId, req.auth!.role, String(req.params.id ?? ''));
  endMeetingRoom(consultation.id, consultation.status);
  sendData(res, { consultation });
}

export async function end(req: Request, res: Response): Promise<void> {
  const { reason } = req.body as { reason?: string };
  // Tell the room (and the recorder) immediately; billing settlement below
  // can take seconds on a slow database and must not delay the other side.
  endMeetingRoom(String(req.params.id ?? ''), 'completed');
  const consultation = await endConsultation(
    req.auth!.userId,
    req.auth!.role,
    String(req.params.id ?? ''),
    reason,
  );
  endMeetingRoom(consultation.id, consultation.status);
  sendData(res, { consultation });
}

export async function reschedule(req: Request, res: Response): Promise<void> {
  const { scheduledAt } = req.body as { scheduledAt: Date };
  const consultation = await rescheduleConsultation(
    req.auth!.userId,
    req.auth!.role,
    String(req.params.id ?? ''),
    scheduledAt,
  );
  sendData(res, { consultation });
}

export async function join(req: Request, res: Response): Promise<void> {
  const result = await joinConsultation(req.auth!.userId, req.auth!.role, String(req.params.id ?? ''));
  sendData(res, result);

  // Recording is captured client-side by the mentor's browser (see
  // uploadClientChunk): no server-side browser agent is launched any more.
}

/**
 * Recording agent upload. Authenticated with a recorder token scoped to a single
 * consultation, so it can never write to another session.
 */
export async function uploadRecording(req: Request, res: Response): Promise<void> {
  const file = req.file;
  if (!file) {
    throw AppError.validation('No recording was uploaded.');
  }

  const consultationId = req.recorder!.consultationId;
  const body = req.body as { durationSeconds?: number; mimeType?: string };
  const mimeType = ((body.mimeType ?? file.mimetype ?? 'video/webm').split(';')[0] ?? 'video/webm')
    .trim()
    .toLowerCase();
  const durationSeconds = body.durationSeconds ?? 0;

  let stored;
  try {
    stored = await storeRecording({
      consultationId,
      tempPath: file.path,
      mimeType,
    });
  } catch (error) {
    // Resolve the UI immediately: a failed storage upload must not leave the
    // session stuck on "Saving recording…" until a grace timer fires.
    logger.error({ err: error, consultationId }, 'Recording storage failed');
    closeLiveSession(consultationId);
    await failRecording(
      consultationId,
      error instanceof Error ? error.message : 'Could not store the session recording.',
    );
    throw error;
  }

  await attachRecording(consultationId, {
    url: stored.url,
    publicId: stored.publicId,
    storage: stored.storage,
    mimeType,
    sizeBytes: stored.sizeBytes,
    durationSeconds,
  });

  // The meeting is over and the video is stored: stop the live-note stream
  // before the summary reads the collected notes.
  closeLiveSession(consultationId);

  // Fire-and-forget: the summary can take a while and must not block the upload.
  void queueSummary(consultationId);
  // Best-effort demo highlight for the mentor's profile (never blocks upload).
  void generateDemoClip(consultationId).catch((error) => {
    logger.warn({ err: error, consultationId }, 'Demo clip generation failed');
  });

  sendData(res, { recorded: true, storage: stored.storage, sizeBytes: stored.sizeBytes }, 201);
}

/** Staging file where the mentor browser's recording chunks are appended. */
function clientCapturePath(consultationId: string): string {
  return path.join(env.RECORDING_DIR, '.incoming', `client-${consultationId}.webm`);
}

function chunkPartPath(consultationId: string, seq: number): string {
  return path.join(env.RECORDING_DIR, '.incoming', `client-${consultationId}.part-${seq}`);
}

// Parallel chunk uploads: parts land as separate files and are appended to
// the staging WebM strictly in sequence order, so out-of-order arrival over
// the network can never corrupt the recording. Writes per consultation are
// serialized through a promise-chain lock.
const chunkWriteChains = new Map<string, Promise<void>>();
const nextChunkSeq = new Map<string, number>();
const recordingAnnounced = new Set<string>();

function withChunkLock<T>(consultationId: string, fn: () => Promise<T>): Promise<T> {
  const prev = chunkWriteChains.get(consultationId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  chunkWriteChains.set(
    consultationId,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

async function flushContiguousChunks(consultationId: string): Promise<void> {
  const filePath = clientCapturePath(consultationId);
  let expected = nextChunkSeq.get(consultationId) ?? 0;
  for (;;) {
    const part = chunkPartPath(consultationId, expected);
    let data: Buffer;
    try {
      data = await readFile(part);
    } catch {
      break;
    }
    await appendFile(filePath, data);
    await rm(part, { force: true }).catch(() => undefined);
    expected += 1;
  }
  nextChunkSeq.set(consultationId, expected);
}

/** Finalize safety net: append any leftover parts (e.g. a lost seq 0) in order. */
async function flushRemainingChunkParts(consultationId: string): Promise<void> {
  const dir = path.join(env.RECORDING_DIR, '.incoming');
  const prefix = `client-${consultationId}.part-`;
  const entries = await readdir(dir).catch(() => [] as string[]);
  const seqs = entries
    .filter((name) => name.startsWith(prefix))
    .map((name) => Number(name.slice(prefix.length)))
    .filter((n) => Number.isInteger(n) && n >= 0)
    .sort((a, b) => a - b);
  const firstSeq = seqs[0];
  const lastSeq = seqs[seqs.length - 1];
  if (firstSeq !== undefined && lastSeq !== undefined) {
    const missing: number[] = [];
    for (let s = firstSeq; s <= lastSeq; s += 1) {
      if (!seqs.includes(s)) missing.push(s);
    }
    if (missing.length > 0) {
      logger.warn(
        { consultationId, missing },
        'Recording staging has missing chunk sequences; appending remaining parts (resulting file may be damaged)',
      );
    }
  }
  for (const seq of seqs) {
    const part = chunkPartPath(consultationId, seq);
    const data = await readFile(part).catch(() => null);
    if (data) await appendFile(clientCapturePath(consultationId), data);
    await rm(part, { force: true }).catch(() => undefined);
  }
}

async function assertMentorCapture(consultationId: string, userId: string): Promise<void> {
  const doc = await Consultation.findById(consultationId).select('mentorId memberId').lean();
  if (!doc) throw AppError.notFound('Session not found.');
  if (String(doc.mentorId) !== userId) {
    throw AppError.forbidden('Only the mentor browser captures the recording.');
  }
}

async function assertParticipant(consultationId: string, userId: string): Promise<void> {
  const doc = await Consultation.findById(consultationId).select('mentorId memberId').lean();
  if (!doc) throw AppError.notFound('Session not found.');
  if (String(doc.mentorId) !== userId && String(doc.memberId) !== userId) {
    throw AppError.forbidden('You are not a participant in this session.');
  }
}

/**
 * Client-side recording chunk (mentor browser, user token). MediaRecorder
 * slices are appended to a staging WebM; the first chunk marks recording live
 * and tells the room the agent is present.
 */
export async function uploadClientChunk(req: Request, res: Response): Promise<void> {
  const consultationId = String(req.params.id ?? '');
  await assertMentorCapture(consultationId, req.auth!.userId);
  const chunk = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (chunk.length === 0) {
    logger.warn(
      { consultationId, contentType: req.headers['content-type'] },
      'Recording chunk arrived empty',
    );
    throw AppError.validation('Empty recording chunk.');
  }

  const filePath = clientCapturePath(consultationId);
  await mkdir(path.dirname(filePath), { recursive: true });

  // Optional sequence number (x-chunk-seq) enables parallel uploads: the
  // part is stored separately and flushed in order under the write lock.
  const seqHeader = Number(req.headers['x-chunk-seq'] ?? '');
  const seq = Number.isInteger(seqHeader) && seqHeader >= 0 ? seqHeader : null;

  await withChunkLock(consultationId, async () => {
    if (seq !== null) {
      await writeFile(chunkPartPath(consultationId, seq), chunk);
      await flushContiguousChunks(consultationId);
    } else {
      await appendFile(filePath, chunk);
    }
    const size = await stat(filePath)
      .then((info) => info.size)
      .catch(() => 0);
    if (size > 0 && !recordingAnnounced.has(consultationId)) {
      recordingAnnounced.add(consultationId);
      logger.info({ consultationId, bytes: chunk.length }, 'Client recording chunk received (first)');
      await markRecordingStarted(consultationId);
      broadcastConsultation(consultationId, 'recording-state', { status: 'recording' });
    }
  });
  sendData(res, { accepted: true }, 202);
}

/**
 * Finalizes a client-side recording: uploads the staged WebM to Cloudinary,
 * attaches it, closes the live-note stream and queues the summary.
 */
export async function finalizeClientRecording(req: Request, res: Response): Promise<void> {
  const consultationId = String(req.params.id ?? '');
  await assertMentorCapture(consultationId, req.auth!.userId);
  const body = req.body as { durationSeconds?: number; mimeType?: string };
  const mimeType = ((body.mimeType ?? 'video/webm').split(';')[0] ?? 'video/webm')
    .trim()
    .toLowerCase();
  let filePath = clientCapturePath(consultationId);

  // Drain any parallel-upload parts into the staging file (in sequence
  // order) before the demo clip cut / Cloudinary upload reads it.
  await withChunkLock(consultationId, async () => {
    await flushContiguousChunks(consultationId);
    await flushRemainingChunkParts(consultationId);
  }).catch(() => undefined);
  nextChunkSeq.delete(consultationId);
  recordingAnnounced.delete(consultationId);

  // iOS Safari records MP4, but staging always uses a .webm name — and the
  // Cloudinary SDK derives the format from the file extension, so an MP4
  // in a .webm file is rejected. Sniff the ftyp box and rename if needed.
  try {
    const handle = await open(filePath, 'r');
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    await handle.close();
    if (head.subarray(4, 8).toString('latin1') === 'ftyp') {
      const mp4Path = filePath.replace(/\.webm$/, '.mp4');
      await rename(filePath, mp4Path);
      filePath = mp4Path;
    }
  } catch {
    // Staging file missing/empty — existing paths below handle it.
  }

  // FAST demo clip: cut from the staged local file BEFORE storeRecording
  // uploads (and deletes) it — stream-copy takes seconds, no download and
  // no waiting for the full-recording upload to finish first.
  const stagedSize = await stat(filePath)
    .then((info) => info.size)
    .catch(() => 0);
  if (stagedSize > 0) {
    await generateDemoClipFromFile(consultationId, filePath, body.durationSeconds ?? 0).catch(
      (error) => {
        logger.warn({ err: error, consultationId }, 'Demo clip from staged file failed; post-hoc path will retry');
      },
    );
  }

  let stored;
  try {
    stored = await storeRecording({ consultationId, tempPath: filePath, mimeType });
  } catch (error) {
    logger.error({ err: error, consultationId }, 'Client recording storage failed');
    await rm(filePath, { force: true }).catch(() => undefined);
    closeLiveSession(consultationId);
    await failRecording(
      consultationId,
      error instanceof Error ? error.message : 'Could not store the session recording.',
    );
    throw error;
  }

  await attachRecording(consultationId, {
    url: stored.url,
    publicId: stored.publicId,
    storage: stored.storage,
    mimeType,
    sizeBytes: stored.sizeBytes,
    durationSeconds: body.durationSeconds ?? 0,
  });
  closeLiveSession(consultationId);
  broadcastConsultation(consultationId, 'recording-state', { status: 'ready' });
  void queueSummary(consultationId);
  // Best-effort demo highlight for the mentor's profile (never blocks upload).
  void generateDemoClip(consultationId).catch((error) => {
    logger.warn({ err: error, consultationId }, 'Demo clip generation failed');
  });
  sendData(res, { recorded: true, storage: stored.storage, sizeBytes: stored.sizeBytes }, 201);
}

/**
 * Recording agent live-note upload. The agent posts a short WAV excerpt that is
 * fed straight into the consultation's Gemini Live transcription stream; the
 * finalized transcript is broadcast to the room so both participants see the
 * agent's notes as the call runs.
 */
export async function uploadLiveNote(req: Request, res: Response): Promise<void> {
  // Recorder-token agent (legacy headless bot) or a participant browser
  // (client-side agent): both feed the same Gemini Live session per room.
  const consultationId = req.recorder?.consultationId ?? String(req.params.id ?? '');
  if (!req.recorder) {
    await assertParticipant(consultationId, req.auth!.userId);
  }
  const audio = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (audio.length === 0) {
    throw AppError.validation('No audio excerpt was received.');
  }

  const wav = extractWavPcm(audio);
  // Diagnostic: makes a silent/broken capture obvious in server logs instead
  // of leaving the overlay on "Listening…" forever.
  if (wav) {
    let peak = 0;
    let sumSquares = 0;
    let samples = 0;
    for (let i = 0; i + 1 < wav.pcm.length; i += 2) {
      const value = wav.pcm.readInt16LE(i);
      const sample = Math.abs(value);
      if (sample > peak) peak = sample;
      sumSquares += value * value;
      samples += 1;
    }
    const rms = samples > 0 ? Math.sqrt(sumSquares / samples) / 32768 : 0;
    logger.info(
      { consultationId, bytes: audio.length, peak, rms: Number(rms.toFixed(4)), sampleRate: wav.sampleRate },
      peak === 0 ? 'Live-note chunk received SILENT' : 'Live-note chunk received',
    );
    // Silence/noise gate: below this level the model only invents plausible
    // sentences ("Hello, can you hear me?") out of room tone. Drop the chunk.
    // Kept low (soft/distant speech often sits at 0.006–0.02 RMS); the buffered
    // fallback + anti-hallucination prompt handle the rest.
    if (rms < 0.003) {
      sendData(res, { accepted: true, skipped: 'silence' }, 202);
      return;
    }
    // Peak-normalize quiet speech up toward full scale (capped) so the
    // transcription model reliably hears soft/distant speakers, the same
    // automatic levelling dictation tools (Wispr Flow etc.) apply.
    if (peak > 0 && peak < 24_000) {
      const factor = Math.min(24_000 / peak, 4);
      for (let i = 0; i + 1 < wav.pcm.length; i += 2) {
        const scaled = Math.round(wav.pcm.readInt16LE(i) * factor);
        wav.pcm.writeInt16LE(Math.max(-32767, Math.min(32767, scaled)), i);
      }
    }
    // Streaming only accepts 16-bit mono PCM at 16 kHz. Anything else is still
    // transcribed, just through the non-streaming fallback.
    if (
      wav.sampleRate === LIVE_SAMPLE_RATE &&
      wav.channels === 1 &&
      wav.bitsPerSample === 16
    ) {
      feedLiveAudio(consultationId, wav.pcm, audio);
    } else {
      queueLiveAudio(consultationId, audio, 'audio/wav');
    }
  } else {
    // Raw PCM body (audio/pcm): assume the documented 16 kHz mono layout.
    feedLiveAudio(consultationId, audio, pcmToWav(audio));
  }

  sendData(res, { accepted: true }, 202);
}

/** Compulsory post-session feedback (member only, after completion). */
export async function submitFeedback(req: Request, res: Response): Promise<void> {
  const body = req.body as { rating: number; comment?: string };
  const feedback = await submitSessionFeedback(
    req.auth!.userId,
    String(req.params.id ?? ''),
    body.rating,
    body.comment ?? null,
  );
  sendData(res, { feedback }, 201);
}

/** Reads feedback for a session (participants + admin). */
export async function feedback(req: Request, res: Response): Promise<void> {
  const consultationId = String(req.params.id ?? '');
  await assertParticipant(consultationId, req.auth!.userId).catch(async (error) => {
    if (req.auth!.role !== 'admin') throw error;
  });
  const result = await getSessionFeedback(consultationId);
  sendData(res, { feedback: result });
}

/**
 * Recording playback proxy. Authenticated by the short-lived media token in
 * the query (session-bound, 10 min TTL) — browsers never see the underlying
 * Cloudinary signed URL. Forwards Range requests for seeking.
 */
export async function streamRecording(req: Request, res: Response): Promise<void> {
  const consultationId = String(req.params.id ?? '');
  const token = String(req.query.token ?? '');
  if (!token) throw AppError.unauthorized('Missing playback token.');

  const { verifyMediaToken } = await import('../services/meeting.service.js');
  const claims = await verifyMediaToken(token);
  if (claims.consultationId !== consultationId) {
    throw AppError.unauthorized('Playback token is not valid for this recording.');
  }

  const consultation = await Consultation.findById(consultationId)
    .select('memberId mentorId recording.status recording.publicId recording.mimeType')
    .lean();
  if (!consultation) throw AppError.notFound('Session not found.');
  if (consultation.recording.status !== 'ready' || !consultation.recording.publicId) {
    throw AppError.notFound('Recording is not available yet.');
  }
  const isParticipant =
    String(consultation.memberId) === claims.userId ||
    String(consultation.mentorId) === claims.userId;
  if (!isParticipant) {
    const user = await (await import('../models/User.js')).User.findById(claims.userId)
      .select('role')
      .lean<{ role: string } | null>();
    if (!user || user.role !== 'admin') {
      throw AppError.forbidden('You are not a participant in this session.');
    }
  }

  const upstreamUrl = signedRecordingUrl(
    consultation.recording.publicId,
    consultation.recording.mimeType ?? 'video/webm',
  );
  if (!upstreamUrl) throw AppError.serviceUnavailable('Recording playback is unavailable.');

  const headers: Record<string, string> = {};
  const range = req.headers.range;
  if (range) headers.Range = range;
  const upstream = await fetch(upstreamUrl, { headers });
  if (!upstream.ok && upstream.status !== 206) {
    throw AppError.serviceUnavailable('Could not fetch the recording.');
  }

  res.status(upstream.status === 206 ? 206 : 200);
  res.setHeader('Content-Type', upstream.headers.get('content-type') ?? 'video/webm');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) res.setHeader('Content-Range', contentRange);
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) res.setHeader('Content-Length', contentLength);
  res.setHeader('Content-Disposition', 'inline');

  if (!upstream.body) {
    res.end();
    return;
  }
  const { Readable } = await import('node:stream');
  const { pipeline } = await import('node:stream/promises');
  await pipeline(Readable.fromWeb(upstream.body as never), res);
}

/** Enables recording on demand (admin only) for a live or upcoming session. */
export async function startRecording(req: Request, res: Response): Promise<void> {
  if (!env.RECORDER_ENABLED) {
    throw AppError.serviceUnavailable('Automatic recording is disabled on this server.');
  }
  const started = await startRecordingAgent(String(req.params.id ?? ''), { force: true });
  sendData(res, { started });
}
