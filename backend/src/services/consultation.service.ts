import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation, type ConsultationStatus, type IConsultation } from '../models/Consultation.js';
import { ProfessionalApplication } from '../models/ProfessionalApplication.js';
import { User, type UserRole } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { creditWallet, debitWallet, getWallet } from './wallet.service.js';
import { effectivePerMinutePaise, MIN_BILLING_MINUTES, paiseToRupees } from '../utils/pricing.js';
import { iceServers } from './meeting.service.js';
import { storeRecording } from './recording.service.js';

export interface PublicParticipant {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface PublicConsultation {
  id: string;
  viewerRole: 'member' | 'mentor' | 'admin';
  topic: string;
  scheduledAt: string;
  /** Rupees charged for every started minute. */
  ratePerMinute: number;
  /** Minutes billed so far (or final, for a completed session). */
  billedMinutes: number;
  /** Amount actually debited for this session. */
  charge: number;
  /** Platform commission (30% of charge) retained by LYNQQ, rupees. */
  commission: number;
  /** Net amount credited to the mentor (charge − commission), rupees. */
  mentorEarning: number;
  /** Commission percentage applied at settlement. */
  commissionPercent: number;
  /** Backwards-compatible alias for `charge`. */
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
    demoClipStatus: 'none' | 'processing' | 'ready' | 'failed' | 'skipped';
    demoClipError: string | null;
    /** Live notes captured by the agent during the call. */
    notes: Array<{ at: string; text: string }>;
  };
  summary: {
    status: IConsultation['summary']['status'];
    text: string | null;
    transcript: string | null;
    highlights: string[];
    actionItems: string[];
    generatedAt: string | null;
  };
  /** True once the member has submitted the compulsory post-session feedback. */
  feedbackSubmitted: boolean;
  /** Member opted in at booking to a public highlight clip on the mentor profile. */
  demoClipConsent: boolean;
  /** When the live meeting actually started (drives the in-room timer). */
  startedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const MEMBER_CANCELLABLE: ConsultationStatus[] = ['pending', 'accepted'];
const LIVE_STATUSES = new Set<ConsultationStatus>(['accepted', 'in_progress']);
/** Nominal slot reserved for overlap/join-window purposes, not billing. */
const DEFAULT_SLOT_MINUTES = 60;

function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/** LYNQQ retains 30% of every session charge; the mentor earns the rest. */
export const PLATFORM_COMMISSION_PERCENT = 30;

export function computeCommission(chargePaise: number): {
  commissionPaise: number;
  mentorEarningPaise: number;
} {
  const commissionPaise = Math.round((chargePaise * PLATFORM_COMMISSION_PERCENT) / 100);
  return { commissionPaise, mentorEarningPaise: chargePaise - commissionPaise };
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
  includeNotes = true,
  feedbackSubmitted = false,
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
  const legacyDuration = doc.durationMinutes || 0;
  const legacyPrice = doc.pricePaise ?? 0;
  const ratePaisePerMinute =
    doc.ratePaisePerMinute ||
    (legacyPrice > 0 && legacyDuration > 0
      ? Math.round(legacyPrice / legacyDuration)
      : 0);
  const chargePaise = doc.chargePaise || legacyPrice;
  const billedMinutes =
    doc.billedMinutes || (legacyPrice > 0 ? legacyDuration : 0);

  // SECURITY: browsers never receive the raw Cloudinary signed URL (anyone
  // holding it could download the private recording for its full lifetime).
  // Instead they get a session-bound media-token stream path; the backend
  // proxies the bytes. Token TTL is 10 minutes and re-issued per read.
  let recordingUrl: string | null = null;
  if (doc.recording.status === 'ready' && doc.recording.publicId) {
    const { signMediaToken } = await import('./meeting.service.js');
    const mediaToken = await signMediaToken(String(doc._id), viewerId);
    recordingUrl = `/consultations/${String(doc._id)}/recording/stream?token=${mediaToken}`;
  }

  return {
    id: String(doc._id),
    viewerRole,
    topic: doc.topic,
    scheduledAt: doc.scheduledAt.toISOString(),
    ratePerMinute: paiseToRupees(ratePaisePerMinute),
    billedMinutes,
    charge: toRupees(chargePaise),
    price: toRupees(chargePaise),
    // Legacy sessions settled before commission existed have no stored
    // split — derive it the same way settlement now computes it.
    commission: toRupees(
      doc.commissionPaise || computeCommission(chargePaise).commissionPaise,
    ),
    mentorEarning: toRupees(
      doc.mentorEarningPaise || computeCommission(chargePaise).mentorEarningPaise,
    ),
    commissionPercent: PLATFORM_COMMISSION_PERCENT,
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
      demoClipStatus: doc.recording.demoClipStatus ?? 'none',
      demoClipError: doc.recording.demoClipError ?? null,
      notes: includeNotes
        ? (doc.recording.notes ?? []).map((note) => ({
            at: new Date(note.at).toISOString(),
            text: note.text,
          }))
        : [],
    },
    summary: {
      status: doc.summary.status,
      text: doc.summary.text,
      transcript: doc.summary.transcript ?? null,
      highlights: doc.summary.highlights ?? [],
      actionItems: doc.summary.actionItems ?? [],
      generatedAt: doc.summary.generatedAt?.toISOString() ?? null,
    },
    feedbackSubmitted,
    demoClipConsent: doc.demoClipConsent ?? false,
    // Anchor the in-room timer to memberJoinedAt — the same instant billing
    // starts — so elapsed time and billed minutes always agree (the earlier
    // `startedAt` is set by whoever REST-joins first, often the mentor
    // waiting alone, which made the timer run ahead of the charges).
    startedAt: (doc.memberJoinedAt ?? doc.startedAt)?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

async function publicOne(doc: IConsultation, viewerId: string): Promise<PublicConsultation> {
  const participants = await participantMap([String(doc.memberId), String(doc.mentorId)]);
  const { feedbackByConsultationIds } = await import('./feedback.service.js');
  const feedback = await feedbackByConsultationIds([String(doc._id)]);
  return toPublicConsultation(
    doc,
    viewerId,
    participants,
    true,
    feedback.has(String(doc._id)),
  );
}

async function mentorRate(mentorId: string): Promise<{ ratePaise: number; name: string }> {
  const mentor = await User.findById(mentorId).select('name role').lean();
  if (!mentor || mentor.role !== 'mentor') {
    throw AppError.notFound('Mentor not found.');
  }

  const application = await ProfessionalApplication.findOne({
    userId: mentorId,
    status: 'Approved',
  })
    .select('hourlyRate perMinuteRatePaise')
    .lean<{ hourlyRate: number; perMinuteRatePaise?: number } | null>();

  const ratePaise = application ? effectivePerMinutePaise(application) : 0;
  if (!application || ratePaise < 100) {
    throw AppError.validation('This mentor has not published a per-minute rate yet.');
  }

  return { ratePaise, name: mentor.name };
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
  /** Consultation to ignore (itself, when rescheduling). */
  excludeId?: string;
}) {
  await expireStalePending(input);

  const startsAt = input.scheduledAt;
  const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60 * 1000);

  const overlap = await Consultation.findOne({
    ...(input.excludeId ? { _id: { $ne: new Types.ObjectId(input.excludeId) } } : {}),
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
    scheduledAt: Date;
    demoClipConsent?: boolean;
  },
): Promise<PublicConsultation> {
  if (memberId === input.mentorId) {
    throw AppError.validation('You cannot book a session with yourself.');
  }

  // Feedback is compulsory: a completed session without the member's rating
  // blocks booking another session until it is submitted.
  const { findPendingFeedbackConsultationId } = await import('./feedback.service.js');
  const pendingFeedbackId = await findPendingFeedbackConsultationId(memberId);
  if (pendingFeedbackId) {
    throw AppError.conflict(
      'Please share your feedback for your last session before booking another.',
      { feedbackConsultationId: pendingFeedbackId },
    );
  }

  const rate = await mentorRate(input.mentorId);
  const wallet = await getWallet(memberId);
  const balancePaise = Math.round(wallet.balance * 100);
  if (balancePaise < rate.ratePaise) {
    throw AppError.conflict(
      `Add Rs ${paiseToRupees(rate.ratePaise - balancePaise)} to your wallet to start a session at Rs ${paiseToRupees(rate.ratePaise)}/min.`,
      {
        balance: wallet.balance,
        ratePerMinute: paiseToRupees(rate.ratePaise),
        shortfall: paiseToRupees(rate.ratePaise - balancePaise),
      },
    );
  }

  await assertSlotFree({
    memberId,
    mentorId: input.mentorId,
    scheduledAt: input.scheduledAt,
    durationMinutes: DEFAULT_SLOT_MINUTES,
  });

  const consultationId = new Types.ObjectId();
  const consultation = await Consultation.create({
    _id: consultationId,
    memberId,
    mentorId: input.mentorId,
    topic: input.topic,
    durationMinutes: DEFAULT_SLOT_MINUTES,
    scheduledAt: input.scheduledAt,
    ratePaisePerMinute: rate.ratePaise,
    pricePaise: 0,
    billedMinutes: 0,
    chargePaise: 0,
    status: 'pending',
    demoClipConsent: input.demoClipConsent === true,
    roomId: randomUUID(),
  });

  logger.info(
    { consultationId: String(consultationId), mentorId: input.mentorId, ratePaise: rate.ratePaise },
    'Per-minute consultation booked',
  );
  notifyConsultationChanged(consultation, 'created');
  scheduleSessionReminders(consultation);
  return publicOne(consultation, memberId);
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

  await Promise.all(docs.map((doc) => reconcileStaleRecording(doc)));

  const ids = new Set<string>();
  for (const doc of docs) {
    ids.add(String(doc.memberId));
    ids.add(String(doc.mentorId));
  }
  const participants = await participantMap([...ids]);
  const { feedbackByConsultationIds } = await import('./feedback.service.js');
  const feedback = await feedbackByConsultationIds(docs.map((d) => String(d._id)));

  return Promise.all(
    docs.map((doc) =>
      toPublicConsultation(doc, userId, participants, false, feedback.has(String(doc._id))),
    ),
  );
}

export async function getConsultation(
  userId: string,
  role: UserRole,
  id: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  assertParticipant(doc, userId, role);
  await reconcileStaleRecording(doc);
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
  notifyConsultationChanged(doc, 'accepted');
  scheduleSessionReminders(doc);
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
  notifyConsultationChanged(doc, 'declined', userId);
  return publicOne(doc, userId);
}

async function refundMember(doc: IConsultation): Promise<void> {
  // Pay-per-minute bookings never debit upfront. Only legacy bookings that
  // still hold a fee are refundable, and only if nothing has been metered.
  const refundable = doc.pricePaise ?? 0;
  if (refundable <= 0 || (doc.chargePaise ?? 0) > 0) return;
  await creditWallet(String(doc.memberId), refundable, 'Session booking refund', {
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
  notifyConsultationChanged(doc, 'cancelled', userId);
  return publicOne(doc, userId);
}

/** How long an instant-connect request stays open awaiting the mentor. */
export const INSTANT_REQUEST_TTL_MS = 5 * 60 * 1000;

/**
 * Auto-declines a still-pending instant request once its window passes.
 * No-op if the mentor already accepted/declined or the member cancelled.
 * Returns the participant ids when an expiry actually happened.
 */
export async function expireInstantRequest(
  consultationId: string,
): Promise<{ memberId: string; mentorId: string } | null> {
  const doc = await Consultation.findById(consultationId);
  if (!doc || doc.status !== 'pending') return null;

  await refundMember(doc);
  doc.status = 'declined';
  doc.declinedAt = new Date();
  await doc.save();
  notifyConsultationChanged(doc, 'declined');
  logger.info({ consultationId }, 'Instant connect request expired (5 min)');
  return { memberId: String(doc.memberId), mentorId: String(doc.mentorId) };
}

/* --------------------------- scheduled reminders --------------------------- */

export type SessionReminderKind = 'starting-soon' | 'join-window-open';

export interface SessionReminder {
  kind: SessionReminderKind;
  consultationId: string;
  memberId: string;
  mentorId: string;
  scheduledAt: string;
  status: ConsultationStatus;
}

type SessionReminderListener = (reminder: SessionReminder) => void;
const sessionReminderListeners = new Set<SessionReminderListener>();
const REMINDER_TIMERS = new Map<string, ReturnType<typeof setTimeout>[]>();

/** Socket layer subscribes to push reminders to both participants. */
export function onSessionReminder(listener: SessionReminderListener): () => void {
  sessionReminderListeners.add(listener);
  return () => sessionReminderListeners.delete(listener);
}

function emitSessionReminder(reminder: SessionReminder): void {
  for (const listener of sessionReminderListeners) {
    try {
      listener(reminder);
    } catch (error) {
      logger.warn({ err: error }, 'Session reminder listener failed');
    }
  }
}

function clearSessionReminders(consultationId: string): void {
  const timers = REMINDER_TIMERS.get(consultationId);
  if (timers) timers.forEach((timer) => clearTimeout(timer));
  REMINDER_TIMERS.delete(consultationId);
}

interface ReminderDoc {
  _id: unknown;
  scheduledAt: Date;
  status: ConsultationStatus;
  memberId: unknown;
  mentorId: unknown;
}

/**
 * (Re)schedules the two pre-session reminders for a pending/accepted booking:
 * "starting soon" 15 minutes before start, and "join window open" when the
 * room opens. Firing re-reads the document, so stale timers are harmless.
 */
export function scheduleSessionReminders(doc: ReminderDoc): void {
  const consultationId = String(doc._id);
  clearSessionReminders(consultationId);
  if (doc.status !== 'pending' && doc.status !== 'accepted') return;

  const startsAt = new Date(doc.scheduledAt).getTime();
  // Instant bookings start immediately; pre-session reminders don't apply
  // (scheduled bookings always lead by at least 5 minutes).
  if (startsAt - Date.now() < 5 * 60 * 1000) return;
  const opensAt = startsAt - env.MEETING_JOIN_EARLY_MINUTES * 60 * 1000;
  const soonAt = startsAt - 15 * 60 * 1000;
  const now = Date.now();
  const timers: ReturnType<typeof setTimeout>[] = [];

  const fire = async (kind: SessionReminderKind): Promise<void> => {
    const fresh = await Consultation.findById(consultationId)
      .select('scheduledAt status memberId mentorId')
      .lean<ReminderDoc | null>();
    if (!fresh || (fresh.status !== 'pending' && fresh.status !== 'accepted')) return;
    emitSessionReminder({
      kind,
      consultationId,
      memberId: String(fresh.memberId),
      mentorId: String(fresh.mentorId),
      scheduledAt: new Date(fresh.scheduledAt).toISOString(),
      status: fresh.status,
    });
  };

  const plan: Array<{ kind: SessionReminderKind; at: number }> = [
    { kind: 'starting-soon', at: soonAt },
    { kind: 'join-window-open', at: opensAt },
  ];
  for (const { kind, at } of plan) {
    const delay = at - now;
    if (delay > 0) {
      const timer = setTimeout(() => void fire(kind), delay);
      timer.unref?.();
      timers.push(timer);
    } else if (kind === 'join-window-open' && now < startsAt) {
      // Window already open (e.g. server restarted): remind once, now.
      void fire(kind);
    }
  }

  if (timers.length > 0) REMINDER_TIMERS.set(consultationId, timers);
}

/** Re-arms reminders for all upcoming bookings (called at server start). */
export async function scheduleAllSessionReminders(): Promise<void> {
  const docs = await Consultation.find({
    status: { $in: ['pending', 'accepted'] },
    scheduledAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) },
  })
    .select('scheduledAt status memberId mentorId')
    .limit(500)
    .lean<ReminderDoc[]>();
  for (const doc of docs) scheduleSessionReminders(doc);
  logger.info({ count: docs.length }, 'Session reminders scheduled');
}

/** Moves an upcoming (pending/accepted) session to a new start time. */
export async function rescheduleConsultation(
  userId: string,
  role: UserRole,
  id: string,
  scheduledAt: Date,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  assertParticipant(doc, userId, role);

  if (doc.status !== 'pending' && doc.status !== 'accepted') {
    throw AppError.conflict('Only upcoming sessions can be rescheduled.');
  }
  if (scheduledAt.getTime() < Date.now() + 5 * 60 * 1000) {
    throw AppError.validation('Pick a time at least 5 minutes from now.');
  }

  await assertSlotFree({
    memberId: String(doc.memberId),
    mentorId: String(doc.mentorId),
    scheduledAt,
    durationMinutes: doc.durationMinutes || DEFAULT_SLOT_MINUTES,
    excludeId: id,
  });

  doc.scheduledAt = scheduledAt;
  await doc.save();
  notifyConsultationChanged(doc, 'rescheduled', userId);
  scheduleSessionReminders(doc);
  logger.info({ consultationId: id, scheduledAt: scheduledAt.toISOString() }, 'Consultation rescheduled');
  return publicOne(doc, userId);
}

/* ------------------------------ live billing ------------------------------ */

export interface BillingSnapshot {
  consultationId: string;
  billedMinutes: number;
  chargePaise: number;
  ratePaisePerMinute: number;
  /** Final settlement only: net mentor earning after 30% commission. */
  mentorEarningPaise?: number;
  commissionPaise?: number;
}

type BillingUpdateListener = (snapshot: BillingSnapshot) => void;
type BillingEndedListener = (consultationId: string, reason: string) => void;

const billingUpdateListeners = new Set<BillingUpdateListener>();
const billingEndedListeners = new Set<BillingEndedListener>();
const METERS = new Map<string, ReturnType<typeof setInterval>>();

/** The socket layer subscribes to push live cost updates into the room. */
export function onBillingUpdate(listener: BillingUpdateListener): () => void {
  billingUpdateListeners.add(listener);
  return () => billingUpdateListeners.delete(listener);
}

/** Fired when billing itself (not a user) ended the live session. */
export function onBillingEnded(listener: BillingEndedListener): () => void {
  billingEndedListeners.add(listener);
  return () => billingEndedListeners.delete(listener);
}

function emitBilling(snapshot: BillingSnapshot): void {
  for (const listener of billingUpdateListeners) {
    try {
      listener(snapshot);
    } catch (error) {
      logger.warn({ err: error }, 'Billing update listener failed');
    }
  }
}

function emitEnded(consultationId: string, reason: string): void {
  for (const listener of billingEndedListeners) {
    try {
      listener(consultationId, reason);
    } catch (error) {
      logger.warn({ err: error }, 'Billing ended listener failed');
    }
  }
}

/* ------------------------- lifecycle notifications ------------------------- */

export type ConsultationChangeType =
  | 'created'
  | 'rescheduled'
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'in_progress'
  | 'completed'
  | 'recording'
  | 'recording-ready'
  | 'recording-failed'
  | 'demo-clip-ready'
  | 'summary-updated';

export interface ConsultationChange {
  type: ConsultationChangeType;
  consultationId: string;
  memberId: string;
  mentorId: string;
  status: ConsultationStatus;
  /** Who performed the change, when known (lets UIs skip self-notifications). */
  actorId?: string;
}

type ConsultationChangeListener = (change: ConsultationChange) => void;

const consultationChangeListeners = new Set<ConsultationChangeListener>();

/**
 * The socket layer subscribes to push `consultation-updated` to both
 * participants' dashboards, so neither side needs a manual refresh to see
 * bookings, acceptances, endings, recordings or summaries land.
 */
export function onConsultationChanged(
  listener: ConsultationChangeListener,
): () => void {
  consultationChangeListeners.add(listener);
  return () => consultationChangeListeners.delete(listener);
}

function notifyConsultationChanged(
  doc: {
    _id: unknown;
    memberId: unknown;
    mentorId: unknown;
    status: ConsultationStatus;
  },
  type: ConsultationChangeType,
  actorId?: string,
): void {
  const change: ConsultationChange = {
    type,
    consultationId: String(doc._id),
    memberId: String(doc.memberId),
    mentorId: String(doc.mentorId),
    status: doc.status,
    actorId,
  };
  for (const listener of consultationChangeListeners) {
    try {
      listener(change);
    } catch (error) {
      logger.warn({ err: error }, 'Consultation change listener failed');
    }
  }
}

export async function notifyConsultationChangedById(
  consultationId: string,
  type: ConsultationChangeType,
): Promise<void> {
  const doc = await Consultation.findById(consultationId)
    .select('memberId mentorId status')
    .lean<{ _id: unknown; memberId: unknown; mentorId: unknown; status: ConsultationStatus } | null>();
  if (doc) notifyConsultationChanged(doc, type);
}

function stopMeter(consultationId: string): void {
  const timer = METERS.get(consultationId);
  if (timer) clearInterval(timer);
  METERS.delete(consultationId);
}

/**
 * Starts metering the member's presence. Called when the member's meeting socket
 * connects; every started minute is debited from their wallet. The first debit
 * happens after 60 seconds, and the final partial minute is settled on leave.
 */
export async function beginMemberBilling(consultationId: string): Promise<void> {
  const doc = await Consultation.findById(consultationId)
    .select('status memberJoinedAt')
    .lean<{ status: ConsultationStatus; memberJoinedAt: Date | null } | null>();
  if (!doc || !LIVE_STATUSES.has(doc.status)) return;

  if (!doc.memberJoinedAt) {
    await Consultation.updateOne(
      { _id: consultationId, memberJoinedAt: null },
      { $set: { memberJoinedAt: new Date() } },
    );
  }

  if (METERS.has(consultationId)) return;
  const timer = setInterval(() => {
    void chargeNextMinute(consultationId);
  }, 60_000);
  // A waiting meter should never keep the process alive on shutdown.
  timer.unref?.();
  METERS.set(consultationId, timer);
}

async function chargeNextMinute(consultationId: string): Promise<void> {
  const doc = await Consultation.findById(consultationId)
    .select('memberId status memberJoinedAt ratePaisePerMinute billedMinutes')
    .lean<{
      memberId: Types.ObjectId;
      status: ConsultationStatus;
      memberJoinedAt: Date | null;
      ratePaisePerMinute: number;
      billedMinutes: number;
    } | null>();

  if (!doc || !LIVE_STATUSES.has(doc.status) || !doc.memberJoinedAt) {
    stopMeter(consultationId);
    return;
  }

  const rate = doc.ratePaisePerMinute ?? 0;
  if (rate < 100) return;

  const nextMinute = (doc.billedMinutes ?? 0) + 1;
  try {
    await debitWallet(String(doc.memberId), rate, 'Live 1-on-1 session', {
      reference: `consultation:${consultationId}:minute:${nextMinute}`,
      type: 'session',
    });
  } catch (error) {
    stopMeter(consultationId);
    logger.warn(
      { consultationId, err: error },
      'Billing stopped because the member wallet could not cover the next minute',
    );
    await finalizeBilling(consultationId, 'wallet-empty');
    emitEnded(consultationId, 'wallet-empty');
    return;
  }

  const updated = await Consultation.findOneAndUpdate(
    {
      _id: consultationId,
      billedMinutes: nextMinute - 1,
      status: { $in: ['accepted', 'in_progress'] },
    },
    { $inc: { billedMinutes: 1, chargePaise: rate } },
    { new: true },
  );

  if (updated) {
    emitBilling({
      consultationId,
      billedMinutes: updated.billedMinutes,
      chargePaise: updated.chargePaise,
      ratePaisePerMinute: updated.ratePaisePerMinute,
    });
  }
}

/** Charges every minute up to `targetMinutes`, stopping if the wallet runs dry. */
async function chargeUpTo(doc: IConsultation, targetMinutes: number): Promise<IConsultation> {
  let current = doc;
  let guard = 0;
  while ((current.billedMinutes ?? 0) < targetMinutes && guard < 10_000) {
    guard += 1;
    const nextMinute = current.billedMinutes + 1;
    try {
      await debitWallet(
        String(current.memberId),
        current.ratePaisePerMinute,
        'Live 1-on-1 session',
        {
          reference: `consultation:${String(current._id)}:minute:${nextMinute}`,
          type: 'session',
        },
      );
    } catch (error) {
      logger.warn(
        { consultationId: String(current._id), err: error },
        'Could not settle a billing minute; stopping at the amount already paid',
      );
      break;
    }

    const updated = await Consultation.findOneAndUpdate(
      { _id: current._id, billedMinutes: nextMinute - 1 },
      { $inc: { billedMinutes: 1, chargePaise: current.ratePaisePerMinute } },
      { new: true },
    );

    if (updated) {
      current = updated;
    } else {
      const fresh = await Consultation.findById(current._id);
      if (!fresh || (fresh.billedMinutes ?? 0) <= (current.billedMinutes ?? 0)) break;
      current = fresh;
    }
  }
  return current;
}

/** In-flight settlements, so simultaneous end triggers share one run. */
const FINALIZING = new Map<string, Promise<IConsultation>>();

/**
 * Stops the meter, charges for the member's actual presence (rounding a started
 * minute up), credits the mentor and marks the session completed. Idempotent.
 * Concurrent calls (member socket leave + end-call API racing each other) await
 * the same settlement instead of doing all the wallet/DB work twice.
 */
function finalizeBilling(consultationId: string, reason: string): Promise<IConsultation> {
  const inFlight = FINALIZING.get(consultationId);
  if (inFlight) return inFlight;
  const attempt = finalizeBillingOnce(consultationId, reason).finally(() => {
    FINALIZING.delete(consultationId);
  });
  FINALIZING.set(consultationId, attempt);
  return attempt;
}

async function finalizeBillingOnce(
  consultationId: string,
  reason: string,
): Promise<IConsultation> {
  stopMeter(consultationId);

  const doc = await Consultation.findById(consultationId);
  if (!doc) throw AppError.notFound('Session not found.');
  if (doc.status === 'completed') return doc;
  if (!LIVE_STATUSES.has(doc.status)) return doc;

  const endedAt = new Date();
  let current: IConsultation = doc;

  if (doc.memberJoinedAt && (doc.ratePaisePerMinute ?? 0) >= 100) {
    const elapsedMs = Math.max(0, endedAt.getTime() - doc.memberJoinedAt.getTime());
    const targetMinutes = Math.max(MIN_BILLING_MINUTES, Math.ceil(elapsedMs / 60_000));
    current = await chargeUpTo(doc, targetMinutes);
  }

  current.status = 'completed';
  current.endedAt = endedAt;

  // No recording means a summary can never be produced; resolve it now instead
  // of leaving the UI waiting forever.
  if (current.recording.status === 'none' || current.recording.status === 'failed') {
    current.summary.status = 'unavailable';
    current.summary.error = 'No recording was captured for this session.';
  }
  // The recorder is wrapping up and uploading right now. Persist that state so
  // session cards show "Saving recording" instead of a stuck "recording" label.
  const recordingWrappingUp =
    current.recording.status === 'recording' || current.recording.status === 'processing';
  if (current.recording.status === 'recording') {
    current.recording.status = 'processing';
  }
  const { commissionPaise, mentorEarningPaise } = computeCommission(current.chargePaise ?? 0);
  current.commissionPaise = commissionPaise;
  current.mentorEarningPaise = mentorEarningPaise;
  await Consultation.updateOne(
    { _id: current._id },
    {
      $set: {
        status: current.status,
        endedAt: current.endedAt,
        commissionPaise,
        mentorEarningPaise,
        'recording.status': current.recording.status,
        'summary.status': current.summary.status,
        'summary.error': current.summary.error,
      },
    },
  );
  if (recordingWrappingUp) {
    scheduleRecordingReconcile(consultationId);
  }
  notifyConsultationChanged(current, 'completed');

  // Mentor is credited the NET earning (charge − 30% platform commission).
  if (mentorEarningPaise > 0) {
    await creditWallet(
      String(current.mentorId),
      mentorEarningPaise,
      `1-on-1 session earning (after ${PLATFORM_COMMISSION_PERCENT}% platform fee)`,
      {
        reference: `consultation:${consultationId}:earning`,
        type: 'earning',
      },
    );
  }

  emitBilling({
    consultationId,
    billedMinutes: current.billedMinutes,
    chargePaise: current.chargePaise,
    ratePaisePerMinute: current.ratePaisePerMinute,
    mentorEarningPaise,
    commissionPaise,
  });
  logger.info(
    {
      consultationId,
      reason,
      billedMinutes: current.billedMinutes,
      chargePaise: current.chargePaise,
    },
    'Consultation billed and completed',
  );
  return current;
}

/** Socket-side hook: the member's presence ended, so end the session for both. */
export async function endConsultationForPresence(
  consultationId: string,
  reason = 'member-left',
): Promise<void> {
  try {
    const doc = await Consultation.findById(consultationId).select('status');
    if (!doc || !LIVE_STATUSES.has(doc.status)) return;
    await finalizeBilling(consultationId, reason);
    emitEnded(consultationId, reason);
  } catch (error) {
    logger.error({ err: error, consultationId, reason }, 'Failed to end consultation');
  }
}

/** Ends a live session on behalf of a participant (member or mentor). */
export async function endConsultation(
  userId: string,
  role: UserRole,
  id: string,
  reason?: string,
): Promise<PublicConsultation> {
  const doc = await Consultation.findById(id);
  if (!doc) throw AppError.notFound('Session not found.');
  assertParticipant(doc, userId, role);

  if (doc.status === 'completed' || doc.status === 'cancelled' || doc.status === 'declined') {
    return publicOne(doc, userId);
  }
  if (!LIVE_STATUSES.has(doc.status)) {
    throw AppError.conflict('This session is not live.');
  }

  const settled = await finalizeBilling(id, reason ?? 'ended-by-participant');
  return publicOne(settled, userId);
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

  const settled = await finalizeBilling(id, 'completed-by-mentor');
  return publicOne(settled, userId);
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

  if (String(doc.memberId) === userId && (doc.ratePaisePerMinute ?? 0) >= 100) {
    const wallet = await getWallet(userId);
    const balancePaise = Math.round(wallet.balance * 100);
    if (balancePaise < doc.ratePaisePerMinute) {
      const shortfall = paiseToRupees(doc.ratePaisePerMinute - balancePaise);
      throw AppError.conflict(
        `Add Rs ${shortfall} to your wallet to keep talking at Rs ${paiseToRupees(doc.ratePaisePerMinute)}/min.`,
        {
          balance: wallet.balance,
          ratePerMinute: paiseToRupees(doc.ratePaisePerMinute),
          shortfall,
        },
      );
    }
  }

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
    notifyConsultationChanged(doc, 'in_progress');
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

/* ----------------------- recording reconciliation ----------------------- */

/** How long an ended session may stay in "processing" before it is failed. */
const RECORDING_UPLOAD_GRACE_MS = 5 * 60 * 1000;
/** Completed sessions older than this with a stuck recording are failed on read. */
const STALE_RECORDING_MS = 10 * 60 * 1000;
const recordingTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clearRecordingTimer(consultationId: string): void {
  const timer = recordingTimers.get(consultationId);
  if (timer) clearTimeout(timer);
  recordingTimers.delete(consultationId);
}

/**
 * If the recorder never uploads after the session ended, resolve the stuck
 * recording as failed instead of leaving the UI on "Saving recording" forever.
 */
function scheduleRecordingReconcile(consultationId: string): void {
  clearRecordingTimer(consultationId);
  const timer = setTimeout(() => {
    recordingTimers.delete(consultationId);
    void (async () => {
      const doc = await Consultation.findById(consultationId)
        .select('status recording.status')
        .lean<{ status: ConsultationStatus; recording: { status: string } } | null>();
      if (
        doc &&
        doc.status === 'completed' &&
        (doc.recording.status === 'recording' || doc.recording.status === 'processing')
      ) {
        // Rescue path: the mentor browser may have uploaded every chunk but
        // failed to call finalize (e.g. expired access token at call end).
        // The staged WebM is still on disk — ship it instead of failing.
        const { stat } = await import('node:fs/promises');
        const stagingPath = `${env.RECORDING_DIR}/.incoming/client-${consultationId}.webm`;
        const stagedSize = await stat(stagingPath)
          .then((info) => info.size)
          .catch(() => 0);
        if (stagedSize > 0) {
          try {
            logger.warn(
              { consultationId, stagedSize },
              'Recording finalize never arrived; rescuing staged client recording',
            );
            const stored = await storeRecording({
              consultationId,
              tempPath: stagingPath,
              mimeType: 'video/webm',
            });
            await attachRecording(consultationId, {
              url: stored.url,
              publicId: stored.publicId,
              storage: stored.storage,
              mimeType: 'video/webm',
              sizeBytes: stored.sizeBytes,
              durationSeconds: 0,
            });
            const { queueSummary } = await import('./summary.service.js');
            await queueSummary(consultationId);
            return;
          } catch (error) {
            logger.warn({ err: error, consultationId }, 'Staged recording rescue failed');
          }
        }
        await failRecording(
          consultationId,
          'The recording upload did not finish after the session ended.',
        );
      }
    })().catch((error) => {
      logger.warn({ err: error, consultationId }, 'Recording reconciliation failed');
    });
  }, RECORDING_UPLOAD_GRACE_MS);
  timer.unref?.();
  recordingTimers.set(consultationId, timer);
}

/**
 * Repairs sessions that ended while their recorder was mid-upload (including
 * rows written before this reconciliation existed) so reads never report a
 * completed session as still recording.
 */
async function reconcileStaleRecording(doc: IConsultation): Promise<void> {
  if (doc.status !== 'completed') return;
  const recordingStatus = doc.recording?.status;
  if (recordingStatus !== 'recording' && recordingStatus !== 'processing') return;
  const endedAt = doc.endedAt ? new Date(doc.endedAt).getTime() : 0;
  if (!endedAt || Date.now() - endedAt < STALE_RECORDING_MS) return;

  await failRecording(String(doc._id), 'The recording upload did not finish.');
  doc.recording.status = 'failed';
  doc.recording.error = 'The recording upload did not finish.';
  doc.summary.status = 'unavailable';
  doc.summary.error = 'Recording failed, so no summary could be generated.';
}

export async function markRecordingStarted(id: string): Promise<IConsultation | null> {
  const started = await Consultation.findByIdAndUpdate(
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
  if (started) notifyConsultationChanged(started, 'recording');
  return started;
}

export async function failRecording(id: string, error: string): Promise<void> {
  const existing = await Consultation.findById(id)
    .select('recording.status recording.notes memberId mentorId topic scheduledAt')
    .lean<{
      _id: unknown;
      memberId: unknown;
      mentorId: unknown;
      topic: string;
      scheduledAt: Date;
      recording: {
        status: string;
        notes: Array<{ at: Date; text: string }>;
      };
    } | null>();
  if (!existing) return;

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
  await notifyConsultationChangedById(id, 'recording-failed');

  // Live notes remain visible in-app on the session card (no email anymore).
}

export async function attachRecording(
  id: string,
  input: {
    url: string | null;
    publicId: string | null;
    storage: 'cloudinary';
    mimeType: string;
    sizeBytes: number;
    durationSeconds: number;
  },
): Promise<void> {
  clearRecordingTimer(id);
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
  await notifyConsultationChangedById(id, 'recording-ready');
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
  await notifyConsultationChangedById(id, 'summary-updated');
}
