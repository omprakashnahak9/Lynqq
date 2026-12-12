import { Types } from 'mongoose';
import { Consultation } from '../models/Consultation.js';
import { SessionFeedback } from '../models/SessionFeedback.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';

export interface SessionFeedbackDTO {
  id: string;
  consultationId: string;
  memberId: string;
  memberName: string;
  mentorId: string;
  mentorName: string;
  rating: number;
  comment: string | null;
  reviewed: boolean;
  createdAt: string;
  /** When the rated session/meeting took place (shown instead of review date). */
  sessionAt: string | null;
}

function toDTO(
  doc: {
    _id: unknown;
    consultationId: unknown;
    memberId: unknown;
    mentorId: unknown;
    rating: number;
    comment: string | null;
    reviewed: boolean;
    createdAt: Date;
  },
  names: Map<string, string>,
  sessionTimes?: Map<string, string>,
): SessionFeedbackDTO {
  return {
    id: String(doc._id),
    consultationId: String(doc.consultationId),
    memberId: String(doc.memberId),
    memberName: names.get(String(doc.memberId)) ?? 'Member',
    mentorId: String(doc.mentorId),
    mentorName: names.get(String(doc.mentorId)) ?? 'Mentor',
    rating: doc.rating,
    comment: doc.comment,
    reviewed: doc.reviewed,
    createdAt: new Date(doc.createdAt).toISOString(),
    sessionAt: sessionTimes?.get(String(doc.consultationId)) ?? null,
  };
}

async function nameMap(ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select('name').lean<
    Array<{ _id: unknown; name: string }>
  >();
  return new Map(users.map((u) => [String(u._id), u.name]));
}

/** Submits (or updates) the member's compulsory feedback for a completed session. */
export async function submitSessionFeedback(
  memberId: string,
  consultationId: string,
  rating: number,
  comment: string | null,
): Promise<SessionFeedbackDTO> {
  const consultation = await Consultation.findById(consultationId)
    .select('memberId mentorId status')
    .lean();
  if (!consultation) throw AppError.notFound('Session not found.');
  if (String(consultation.memberId) !== memberId) {
    throw AppError.forbidden('Only the member can rate this session.');
  }
  if (consultation.status !== 'completed') {
    throw AppError.conflict('Feedback opens once the session has ended.');
  }

  const doc = await SessionFeedback.findOneAndUpdate(
    { consultationId },
    {
      $set: {
        memberId,
        mentorId: consultation.mentorId,
        rating,
        comment: comment?.trim() ? comment.trim().slice(0, 2000) : null,
      },
      $setOnInsert: { consultationId, reviewed: false },
    },
    { upsert: true, new: true },
  ).lean();
  if (!doc) throw AppError.conflict('Could not save your feedback.');

  const names = await nameMap([String(doc.memberId), String(doc.mentorId)]);
  return toDTO(doc, names);
}

export async function getSessionFeedback(
  consultationId: string,
): Promise<SessionFeedbackDTO | null> {
  const doc = await SessionFeedback.findOne({ consultationId }).lean();
  if (!doc) return null;
  const names = await nameMap([String(doc.memberId), String(doc.mentorId)]);
  return toDTO(doc, names);
}

/**
 * The oldest completed session of this member that still has no feedback, or
 * null. Used to make feedback compulsory before booking again.
 */
export async function findPendingFeedbackConsultationId(
  memberId: string,
): Promise<string | null> {
  const completed = await Consultation.find({ memberId, status: 'completed' })
    .sort({ scheduledAt: 1 })
    .select('_id')
    .lean<Array<{ _id: unknown }>>();
  if (completed.length === 0) return null;
  const ids = completed.map((c) => String(c._id));
  const existing = await SessionFeedback.find({ consultationId: { $in: ids } })
    .select('consultationId')
    .lean<Array<{ consultationId: unknown }>>();
  const done = new Set(existing.map((f) => String(f.consultationId)));
  return ids.find((id) => !done.has(id)) ?? null;
}

/** Feedback rows keyed by consultation id (for serializers). */
export async function feedbackByConsultationIds(
  consultationIds: string[],
): Promise<Map<string, { rating: number }>> {
  if (consultationIds.length === 0) return new Map();
  const rows = await SessionFeedback.find({ consultationId: { $in: consultationIds } })
    .select('consultationId rating')
    .lean<Array<{ consultationId: unknown; rating: number }>>();
  return new Map(rows.map((r) => [String(r.consultationId), { rating: r.rating }]));
}

/** Star averages per mentor for directory ranking display. */
export async function mentorRatingStats(
  mentorIds: unknown[],
): Promise<Map<string, { averageRating: number; ratingsCount: number }>> {
  if (mentorIds.length === 0) return new Map();
  // Aggregate pipelines do not reliably cast string ids to ObjectIds in $in;
  // convert explicitly so string callers (reviews endpoint) match rows too.
  const objectIds = mentorIds
    .map((id) => String(id))
    .filter((id) => /^[a-f\d]{24}$/i.test(id))
    .map((id) => new Types.ObjectId(id));
  const rows = await SessionFeedback.aggregate<{
    _id: unknown;
    avg: number;
    count: number;
  }>([
    { $match: { mentorId: { $in: objectIds } } },
    { $group: { _id: '$mentorId', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]);
  return new Map(
    rows.map((r) => [
      String(r._id),
      { averageRating: Math.round(r.avg * 10) / 10, ratingsCount: r.count },
    ]),
  );
}

/** Admin queue: latest feedback first, with member/mentor names resolved. */
export async function listFeedbackForAdmin(limit = 100): Promise<SessionFeedbackDTO[]> {
  const docs = await SessionFeedback.find({}).sort({ createdAt: -1 }).limit(limit).lean();
  const names = await nameMap([
    ...docs.map((d) => String(d.memberId)),
    ...docs.map((d) => String(d.mentorId)),
  ]);
  return docs.map((doc) => toDTO(doc, names));
}

/** Public mentor reviews (latest first) with the average-rating summary. */
export async function listMentorReviews(
  mentorId: string,
  limit = 50,
): Promise<{
  averageRating: number;
  ratingsCount: number;
  reviews: SessionFeedbackDTO[];
}> {
  const stats = await mentorRatingStats([mentorId]);
  const summary = stats.get(mentorId) ?? { averageRating: 0, ratingsCount: 0 };
  const docs = await SessionFeedback.find({ mentorId })
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  const names = await nameMap(docs.map((d) => String(d.memberId)));
  // Join each rated session's scheduled time so the UI shows when the
  // meeting happened, not when the review was typed.
  const consultations = await Consultation.find({
    _id: { $in: docs.map((d) => d.consultationId) },
  })
    .select('scheduledAt')
    .lean<Array<{ _id: unknown; scheduledAt: Date }>>();
  const sessionTimes = new Map(
    consultations.map((c) => [String(c._id), new Date(c.scheduledAt).toISOString()]),
  );
  return {
    averageRating: summary.averageRating,
    ratingsCount: summary.ratingsCount,
    reviews: docs.map((doc) => toDTO(doc, names, sessionTimes)),
  };
}

export async function markFeedbackReviewed(id: string, reviewed: boolean): Promise<void> {
  await SessionFeedback.updateOne({ _id: id }, { $set: { reviewed } });
}
