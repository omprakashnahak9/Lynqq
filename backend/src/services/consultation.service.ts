import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation, type ConsultationStatus, type IConsultation } from '../models/Consultation.js';
import { ProfessionalApplication } from '../models/ProfessionalApplication.js';
import { User, type UserRole } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { creditWallet, debitWallet } from './wallet.service.js';
import { iceServers, signMediaToken } from './meeting.service.js';
import { signedRecordingUrl } from './recording.service.js';

export interface PublicParticipant {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface PublicConsultation {
  id: string;
  viewerRole: 'member' | 'mentor' | 'admin';
  topic: string;
  durationMinutes: 30 | 60;
  scheduledAt: string;
  price: number;
  currency: 'INR';
  status: ConsultationStatus;
  member: PublicParticipant;
  mentor: PublicParticipant;
  roomId: string | null;
  canJoin: boolean;
  joinOpensAt: string;
  joinClosesAt: string;
  recording: {
    status: IConsultation['recording']['status'];
    url: string | null;
    durationSeconds: number;
    startedAt: string | null;
    endedAt: string | null;
    error: string | null;
  };
  summary: {
    status: IConsultation['summary']['status'];
    text: string | null;
    transcript: string | null;
    highlights: string[];
    actionItems: string[];
    generatedAt: string | null;
  };
  createdAt: string;
  updatedAt: string;
}

const MEMBER_CANCELLABLE: ConsultationStatus[] = ['pending', 'accepted'];
const LIVE_STATUSES = new Set<ConsultationStatus>(['accepted', 'in_progress']);

function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

function joinWindow(doc: Pick<IConsultation, 'scheduledAt' | 'durationMinutes'>) {
  const opensAt = new Date(
    doc.scheduledAt.getTime() - env.MEETING_JOIN_EARLY_MINUTES * 60 * 1000,
  );
  const closesAt = new Date(
    doc.scheduledAt.getTime() +
      (doc.durationMinutes + env.MEETING_JOIN_LATE_MINUTES) * 60 * 1000,
  );
  return { opensAt, closesAt };
}

function canJoinNow(doc: IConsultation): boolean {
  if (!LIVE_STATUSES.has(doc.status)) return false;
  const { opensAt, closesAt } = joinWindow(doc);
  const now = Date.now();
  return now >= opensAt.getTime() && now <= closesAt.getTime();
}

async function participantMap(ids: string[]): Promise<Map<string, PublicParticipant>> {
  const objectIds = ids.filter((id) => Types.ObjectId.isValid(id)).map((id) => new Types.ObjectId(id));
  const users = await User.find({ _id: { $in: objectIds } })
    .select('name avatarUrl')
    .lean<Array<{ _id: unknown; name: string; avatarUrl: string | null }>>();

  return new Map(
    users.map((user) => [
      String(user._id),
      { id: String(user._id), name: user.name, avatarUrl: user.avatarUrl ?? null },
    ]),
  );
}

function fallbackParticipant(id: string): PublicParticipant {
  return { id, name: 'LYNQQ member', avatarUrl: null };
}

async function toPublicConsultation(
  doc: IConsultation,
  viewerId: string,
  participants: Map<string, PublicParticipant>,
): Promise<PublicConsultation> {
  const memberId = String(doc.memberId);
  const mentorId = String(doc.mentorId);
  const isMember = memberId === viewerId;
  const isMentor = mentorId === viewerId;
  const isAdmin = !isMember && !isMentor;
  const viewerRole: PublicConsultation['viewerRole'] = isMember
    ? 'member'
    : isMentor
      ? 'mentor'
      : 'admin';

  const { opensAt, closesAt } = joinWindow(doc);
  const canJoin = canJoinNow(doc);

  let recordingUrl: string | null = null;
  if (doc.recording.status === 'ready') {
    if (doc.recording.storage === 'local') {
      const token = await signMediaToken(String(doc._id), viewerId);
      recordingUrl = `/consultations/${String(doc._id)}/recording?t=${encodeURIComponent(token)}`;
    } else if (doc.recording.publicId) {
      // Private Cloudinary assets need a freshly signed download URL.
      recordingUrl =
        signedRecordingUrl(doc.recording.publicId, doc.recording.mimeType ?? 'video/webm') ??
        doc.recording.url;
    } else if (doc.recording.url) {
      recordingUrl = doc.recording.url;
    }
  }

  return {
    id: String(doc._id),
    viewerRole,
    topic: doc.topic,
    durationMinutes: doc.durationMinutes,
    scheduledAt: doc.scheduledAt.toISOString(),
    price: toRupees(doc.pricePaise),
    currency: 'INR',
    status: doc.status,
    member: participants.get(memberId) ?? fallbackParticipant(memberId),
    mentor: participants.get(mentorId) ?? fallbackParticipant(mentorId),
    roomId: canJoin ? doc.roomId : null,
    canJoin,
    joinOpensAt: opensAt.toISOString(),
    joinClosesAt: closesAt.toISOString(),
    recording: {
      status: doc.recording.status,
      url: recordingUrl,
      durationSeconds: doc.recording.durationSeconds,
      startedAt: doc.recording.startedAt?.toISOString() ?? null,
      endedAt: doc.recording.endedAt?.toISOString() ?? null,
      error: doc.recording.error,
    },
    summary: {
      status: doc.summary.status,
      text: doc.summary.text,
      transcript: doc.summary.transcript ?? null,
      highlights: doc.summary.highlights ?? [],
      actionItems: doc.summary.actionItems ?? [],
      generatedAt: doc.summary.generatedAt?.toISOString() ?? null,
    },
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function publicOne(doc: IConsultation, viewerId: string): Promise<PublicConsultation> {
  const participants = await participantMap([String(doc.memberId), String(doc.mentorId)]);
  return toPublicConsultation(doc, viewerId, participants);
}

async function mentorRatePaise(mentorId: string): Promise<{ rateRupees: number; name: string }> {
  const mentor = await User.findById(mentorId).select('name role').lean();
  if (!mentor || mentor.role !== 'mentor') {
    throw AppError.notFound('Mentor not found.');
  }

  const application = await ProfessionalApplication.findOne({
    userId: mentorId,
    status: 'Approved',
  })
    .select('hourlyRate')
    .lean<{ hourlyRate: number } | null>();

  if (!application || !Number.isFinite(application.hourlyRate) || application.hourlyRate <= 0) {
    throw AppError.validation('This mentor has not published a session rate yet.');
  }

  return { rateRupees: application.hourlyRate, name: mentor.name };
}

function priceFor(rateRupees: number, durationMinutes: 30 | 60): number {
  return durationMinutes === 30 ? Math.round(rateRupees / 2) : Math.round(rateRupees);
}

/**
 * Cancels (and refunds) pending requests whose join window has fully passed.
 * Without this, an abandoned pending booking — e.g. an instant-connect the
 * mentor never answered — would block the member and mentor forever, since
 * pending holds participate in the overlap check below.
 */
async function expireStalePending(input: { memberId: string; mentorId: string }): Promise<void> {
  const now = Date.now();
  const stale = await Consultation.find({
    $or: [{ mentorId: input.mentorId }, { memberId: input.memberId }],
    status: 'pending',
    scheduledAt: { $lt: new Date(now) },
  });

  for (const doc of stale) {
    const closesAt =
      doc.scheduledAt.getTime() +
      doc.durationMinutes * 60 * 1000 +
      env.MEETING_JOIN_LATE_MINUTES * 60 * 1000;
    if (closesAt > now) continue;

    try {
      await refundMember(doc);
      doc.status = 'cancelled';
      doc.cancelledAt = new Date(now);
      doc.cancelReason = 'Request expired before the mentor accepted.';
      await doc.save();
      logger.info({ consultationId: String(doc._id) }, 'Expired stale pending consultation');
    } catch (error) {
      logger.error({ error, consultationId: String(doc._id) }, 'Failed to expire stale pending consultation');
    }
  }
}

async function assertSlotFree(input: {
  memberId: string;
  mentorId: string;
  scheduledAt: Date;
  durationMinutes: number;
}) {
  await expireStalePending(input);

  const startsAt = input.scheduledAt;
  const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60 * 1000);

  const overlap = await Consultation.findOne({
    $or: [{ mentorId: input.mentorId }, { memberId: input.memberId }],
    status: { $in: ['pending', 'accepted', 'in_progress'] },
    scheduledAt: { $lt: endsAt },
    $expr: {
      $gt: [
        { $add: ['$scheduledAt', { $multiply: ['$durationMinutes', 60 * 1000] }] },
        startsAt,
      ],
    },
  }).select('_id memberId');

  if (overlap) {
    if (String(overlap.memberId) === input.memberId) {
      throw AppError.conflict(
        'You already have a pending or active session at that time. Wait for the mentor to respond, or cancel it from your sessions.',
      );
    }
    throw AppError.conflict('That time is already booked. Please pick another slot.');
  }
}

function assertParticipant(doc: IConsultation, userId: string, role: UserRole): void {
  if (role === 'admin') return;
  if (String(doc.memberId) !== userId && String(doc.mentorId) !== userId) {
    throw AppError.forbidden('You are not part of this session.');
  }
}

export async function bookConsultation(
  memberId: string,
  input: {
    mentorId: string;
    topic: string;
    durationMinutes: 30 | 60;
    scheduledAt: Date;
  },
): Promise<PublicConsultation> {
  if (memberId === input.mentorId) {
    throw AppError.validation('You cannot book a session with yourself.');
  }

  const rate = await mentorRatePaise(input.mentorId);
  const priceRupees = priceFor(rate.rateRupees, input.durationMinutes);
  if (priceRupees < 1) {
    throw AppError.validation('This session price is invalid.');
  }
  const pricePaise = priceRupees * 100;

  await assertSlotFree({
    memberId,
    mentorId: input.mentorId,
    scheduledAt: input.scheduledAt,
    durationMinutes: input.durationMinutes,
  });

  const consultationId = new Types.ObjectId();
  const reference = `consultation:${String(consultationId)}:debit`;

  // Hold the fee before creating the booking. The reference keeps the debit
  // idempotent if the member retries the request.
  await debitWallet(memberId, pricePaise, `1-on-1 session with ${rate.name}`, {
    reference,
    type: 'session',
  });

  try {
    const consultation = await Consultation.create({
      _id: consultationId,
      memberId,
      mentorId: input.mentorId,
      topic: input.topic,
      durationMinutes: input.durationMinutes,
      scheduledAt: input.scheduledAt,
      pricePaise,
      status: 'pending',
      roomId: randomUUID(),
    });

    return publicOne(consultation, memberId);
  } catch (error) {
    await creditWallet(memberId, pricePaise, 'Session booking refund', {
      reference: `consultation:${String(consultationId)}:refund`,
      type: 'refund',
    });
    throw error;
  }
}

export async function listConsultations(
  userId: string,
  role: UserRole,
  filters: { status?: ConsultationStatus; scope?: 'member' | 'mentor' },
): Promise<PublicConsultation[]> {
  const scope = filters.scope ?? (role === 'mentor' ? 'mentor' : 'member');
  const query: Record<string, unknown> = scope === 'mentor' ? { mentorId: userId } : { memberId: userId };
  if (filters.status) query.status = filters.status;

  const docs = await Consultation.find(query)
    .sort({ scheduledAt: 1 })
    .limit(200)
    .lean<IConsultation[]>();

  const ids = new Set<string>();
  for (const doc of docs) {
    ids.add(String(doc.memberId));
    ids.add(String(doc.mentorId));
  }
  const participants = await participantMap([...ids]);

  return Promise.all(docs.map((doc) => toPublicConsultation(doc, userId, participants)));
}

export async function getConsultation(
  userId: string,
  role: UserRole,
  id: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  assertParticipant(doc, userId, role);
  return publicOne(doc, userId);
}

export async function acceptConsultation(
  userId: string,
  role: UserRole,
  id: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');

  if (role !== 'admin' && String(doc.mentorId) !== userId) {
    throw AppError.forbidden('Only the booked mentor can accept this session.');
  }
  if (doc.status === 'accepted' || doc.status === 'in_progress') {
    return publicOne(doc, userId);
  }
  if (doc.status !== 'pending') {
    throw AppError.conflict('This session can no longer be accepted.');
  }

  doc.status = 'accepted';
  doc.acceptedAt = new Date();
  await doc.save();
  logger.info({ consultationId: id, mentorId: userId }, 'Consultation accepted');
  return publicOne(doc, userId);
}

export async function declineConsultation(
  userId: string,
  role: UserRole,
  id: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');

  if (role !== 'admin' && String(doc.mentorId) !== userId) {
    throw AppError.forbidden('Only the booked mentor can decline this session.');
  }
  if (doc.status === 'declined') return publicOne(doc, userId);
  if (doc.status !== 'pending') {
    throw AppError.conflict('Only a pending request can be declined.');
  }

  await refundMember(doc);
  doc.status = 'declined';
  doc.declinedAt = new Date();
  await doc.save();
  return publicOne(doc, userId);
}

async function refundMember(doc: IConsultation): Promise<void> {
  await creditWallet(String(doc.memberId), doc.pricePaise, 'Session booking refund', {
    reference: `consultation:${String(doc._id)}:refund`,
    type: 'refund',
  });
}

export async function cancelConsultation(
  userId: string,
  role: UserRole,
  id: string,
  reason?: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  assertParticipant(doc, userId, role);

  if (doc.status === 'cancelled') return publicOne(doc, userId);
  if (!MEMBER_CANCELLABLE.includes(doc.status)) {
    throw AppError.conflict('This session can no longer be cancelled.');
  }

  await refundMember(doc);
  doc.status = 'cancelled';
  doc.cancelledAt = new Date();
  doc.cancelReason = reason ?? null;
  await doc.save();
  return publicOne(doc, userId);
}

export async function completeConsultation(
  userId: string,
  role: UserRole,
  id: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');

  if (role !== 'admin' && String(doc.mentorId) !== userId) {
    throw AppError.forbidden('Only the mentor can complete this session.');
  }
  if (doc.status === 'completed') return publicOne(doc, userId);
  if (!LIVE_STATUSES.has(doc.status)) {
    throw AppError.conflict('This session cannot be completed.');
  }

  doc.status = 'completed';
  doc.endedAt = new Date();
  await doc.save();

  await creditWallet(String(doc.mentorId), doc.pricePaise, '1-on-1 session earning', {
    reference: `consultation:${String(doc._id)}:earning`,
    type: 'earning',
  });

  // When the recorder never produced a file (disabled, agent failure, or an
  // empty room) the summary can never be generated. Resolve it now instead of
  // leaving the UI on "being prepared" forever. If the recording is still in
  // flight, the upload path marks the summary pending and it resolves there.
  if (doc.recording.status === 'none' || doc.recording.status === 'failed') {
    doc.summary.status = 'unavailable';
    doc.summary.error = 'No recording was captured for this session.';
    await Consultation.updateOne(
      { _id: id },
      {
        $set: {
          'summary.status': 'unavailable',
          'summary.error': 'No recording was captured for this session.',
        },
      },
    );
  }

  logger.info({ consultationId: id, mentorId: userId }, 'Consultation completed');
  return publicOne(doc, userId);
}

export interface JoinResult {
  consultation: PublicConsultation;
  roomId: string;
  iceServers: ReturnType<typeof iceServers>;
  recorder: boolean;
}

export async function joinConsultation(
  userId: string,
  role: UserRole,
  id: string,
): Promise<JoinResult> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  assertParticipant(doc, userId, role);

  if (doc.status === 'pending') {
    throw AppError.conflict('The mentor has not accepted this session yet.');
  }
  if (!LIVE_STATUSES.has(doc.status)) {
    throw AppError.conflict('This session is no longer live.');
  }

  const { opensAt, closesAt } = joinWindow(doc);
  const now = Date.now();
  if (now < opensAt.getTime()) {
    throw AppError.conflict('The meeting room is not open yet.', {
      opensAt: opensAt.toISOString(),
    });
  }
  if (now > closesAt.getTime()) {
    throw AppError.conflict('The meeting room has closed.', {
      closesAt: closesAt.toISOString(),
    });
  }

  if (doc.status === 'accepted') {
    doc.status = 'in_progress';
    doc.startedAt = new Date();
    await doc.save();
  }

  return {
    consultation: await publicOne(doc, userId),
    roomId: doc.roomId,
    iceServers: iceServers(),
    recorder: env.RECORDER_ENABLED,
  };
}

export async function getConsultationForRecorder(id: string): Promise<IConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  return doc;
}

export async function markRecordingStarted(id: string): Promise<IConsultation | null> {
  return Consultation.findByIdAndUpdate(
    id,
    {
      $set: {
        'recording.status': 'recording',
        'recording.startedAt': new Date(),
        'recording.error': null,
      },
    },
    { new: true },
  );
}

export async function failRecording(id: string, error: string): Promise<void> {
  await Consultation.updateOne(
    { _id: id },
    {
      $set: {
        'recording.status': 'failed',
        'recording.error': error.slice(0, 500),
        // A failed recording can never yield a summary.
        'summary.status': 'unavailable',
        'summary.error': 'Recording failed, so no summary could be generated.',
      },
    },
  );
}

export async function attachRecording(
  id: string,
  input: {
    url: string | null;
    publicId: string | null;
    storage: 'cloudinary' | 'local';
    mimeType: string;
    sizeBytes: number;
    durationSeconds: number;
  },
): Promise<void> {
  await Consultation.updateOne(
    { _id: id },
    {
      $set: {
        'recording.status': 'ready',
        'recording.url': input.url,
        'recording.publicId': input.publicId,
        'recording.storage': input.storage,
        'recording.mimeType': input.mimeType,
        'recording.sizeBytes': input.sizeBytes,
        'recording.durationSeconds': input.durationSeconds,
        'recording.endedAt': new Date(),
        'recording.error': null,
        'summary.status': 'pending',
      },
    },
  );
}

export async function saveSummary(
  id: string,
  input: {
    status: 'ready' | 'failed' | 'unavailable';
    text?: string | null;
    transcript?: string | null;
    highlights?: string[];
    actionItems?: string[];
    model?: string | null;
    error?: string | null;
  },
): Promise<void> {
  await Consultation.updateOne(
    { _id: id },
    {
      $set: {
        'summary.status': input.status,
        'summary.text': input.text ?? null,
        'summary.transcript': input.transcript ?? null,
        'summary.highlights': input.highlights ?? [],
        'summary.actionItems': input.actionItems ?? [],
        'summary.model': input.model ?? null,
        'summary.generatedAt': input.status === 'ready' ? new Date() : null,
        'summary.error': input.error ? input.error.slice(0, 500) : null,
      },
    },
  );
}
