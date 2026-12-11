import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation } from '../models/Consultation.js';
import {
  acceptConsultation,
  attachRecording,
  bookConsultation,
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
import { verifyMediaToken } from '../services/meeting.service.js';
import { recordingFilePath, storeRecording } from '../services/recording.service.js';
import { queueSummary } from '../services/summary.service.js';
import { endMeetingRoom } from '../realtime/socket.js';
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

  // Start the recorder once, after the room is confirmed live. A failure to
  // launch must not break the call itself, so it never blocks the response.
  if (env.RECORDER_ENABLED && result.consultation.recording.status === 'none') {
    void startRecordingAgent(result.consultation.id).catch((error) => {
      logger.warn({ err: error, consultationId: result.consultation.id }, 'Recorder start failed');
    });
  }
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

  // Fire-and-forget: the summary can take a while and must not block the upload.
  void queueSummary(consultationId);

  sendData(res, { recorded: true, storage: stored.storage, sizeBytes: stored.sizeBytes }, 201);
}

/** Streams a locally stored recording to an authorised participant. */
export async function streamRecording(req: Request, res: Response): Promise<void> {
  const rawToken = typeof req.query.t === 'string' ? req.query.t : '';
  if (!rawToken) throw AppError.unauthorized('Missing recording token.');

  const claims = await verifyMediaToken(rawToken);
  if (claims.consultationId !== String(req.params.id ?? '')) {
    throw AppError.forbidden('This recording token is not valid for that session.');
  }

  const consultation = await Consultation.findById(String(req.params.id ?? '')).select(
    'memberId mentorId recording.storage recording.mimeType',
  );
  if (!consultation) throw AppError.notFound('Session not found.');

  const isParticipant =
    String(consultation.memberId) === claims.userId ||
    String(consultation.mentorId) === claims.userId;
  if (!isParticipant) {
    throw AppError.forbidden('You are not part of this session.');
  }
  if (consultation.recording.storage !== 'local') {
    throw AppError.notFound('This recording is not stored locally.');
  }

  const filePath = recordingFilePath(String(req.params.id ?? ''));
  let info;
  try {
    info = await stat(filePath);
  } catch {
    throw AppError.notFound('Recording not found.');
  }

  const mimeType = consultation.recording.mimeType ?? 'video/webm';
  const range = req.headers.range;
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (!match) {
      throw AppError.validation('Invalid range request.');
    }
    const start = match[1] ? Number(match[1]) : 0;
    const end = match[2] ? Number(match[2]) : info.size - 1;
    if (start >= info.size || end >= info.size || start > end) {
      res.status(416).setHeader('Content-Range', `bytes */${info.size}`);
      res.end();
      return;
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.setHeader('Content-Length', String(info.size));
  createReadStream(filePath).pipe(res);
}

/** Enables recording on demand (admin only) for a live or upcoming session. */
export async function startRecording(req: Request, res: Response): Promise<void> {
  if (!env.RECORDER_ENABLED) {
    throw AppError.serviceUnavailable('Automatic recording is disabled on this server.');
  }
  const started = await startRecordingAgent(String(req.params.id ?? ''), { force: true });
  sendData(res, { started });
}
