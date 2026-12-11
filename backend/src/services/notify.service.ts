import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { NotifyInterest } from '../models/NotifyInterest.js';
import { User } from '../models/User.js';

export interface MentorFreeEvent {
  mentorId: string;
  userIds: string[];
}

type MentorFreeListener = (event: MentorFreeEvent) => void;
const listeners = new Set<MentorFreeListener>();

/** Socket layer subscribes to push "mentor is free" to waiting members. */
export function onMentorFree(listener: MentorFreeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function subscribeToMentorFree(mentorId: string, userId: string): Promise<void> {
  if (mentorId === userId) {
    throw AppError.validation('You cannot notify yourself.');
  }
  const mentor = await User.findById(mentorId).select('role').lean();
  if (!mentor || mentor.role !== 'mentor') {
    throw AppError.notFound('Mentor not found.');
  }
  await NotifyInterest.updateOne(
    { mentorId, userId },
    { $setOnInsert: { mentorId, userId } },
    { upsert: true },
  );
}

export async function unsubscribeFromMentorFree(mentorId: string, userId: string): Promise<void> {
  await NotifyInterest.deleteOne({ mentorId, userId });
}

export async function listMyInterests(userId: string): Promise<string[]> {
  const rows = await NotifyInterest.find({ userId }).select('mentorId').lean();
  return rows.map((row) => String(row.mentorId));
}

/**
 * Fires (and clears) all pending notify-me interests for a mentor. Called
 * when their meeting ends or they come back online.
 */
export async function notifyMentorFree(mentorId: string): Promise<void> {
  const rows = await NotifyInterest.find({ mentorId }).select('userId').lean();
  if (rows.length === 0) return;
  await NotifyInterest.deleteMany({ mentorId });
  const userIds = rows.map((row) => String(row.userId));
  logger.info({ mentorId, waiting: userIds.length }, 'Notifying waiting members mentor is free');
  for (const listener of listeners) {
    try {
      listener({ mentorId, userIds });
    } catch (error) {
      logger.warn({ err: error }, 'Mentor-free listener failed');
    }
  }
}
