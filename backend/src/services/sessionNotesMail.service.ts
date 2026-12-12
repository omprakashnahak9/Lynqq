import { logger } from '../config/logger.js';
import { User } from '../models/User.js';
import { sendSessionSummaryEmail } from './mail.service.js';

export function notesToTranscript(
  notes: Array<{ at: Date | string; text: string }> | undefined,
): string {
  if (!notes || notes.length === 0) return '';
  return notes
    .map((note) => {
      const time = new Date(note.at).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `[${time}] ${note.text}`;
    })
    .join('\n');
}

/**
 * Emails the live notes the agent captured when the recording cannot be
 * summarised (failed upload, missing Gemini, or a processing error). This keeps
 * the session record useful instead of losing everything.
 */
export async function sendLiveNotesFallback(
  consultation: {
    _id: unknown;
    memberId: unknown;
    mentorId: unknown;
    topic: string;
    scheduledAt: Date;
    recording?: { notes?: Array<{ at: Date | string; text: string }> };
  },
  message: string,
): Promise<void> {
  const transcript = notesToTranscript(consultation.recording?.notes);
  if (!transcript) return;

  try {
    const participants = await User.find({
      _id: { $in: [consultation.memberId, consultation.mentorId] },
    })
      .select('email')
      .lean<{ email: string }[]>();
    if (participants.length === 0) return;

    const scheduledAt = new Date(consultation.scheduledAt).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const results = await Promise.allSettled(
      participants.map((participant) =>
        sendSessionSummaryEmail(participant.email, {
          topic: consultation.topic,
          scheduledAt,
          summary: message,
          highlights: [],
          actionItems: [],
          transcript,
        }),
      ),
    );
    logger.info(
      {
        consultationId: String(consultation._id),
        delivered: results.filter((result) => result.status === 'fulfilled').length,
        total: results.length,
      },
      'Live agent notes emailed as recording fallback',
    );
  } catch (error) {
    logger.warn(
      { err: error, consultationId: String(consultation._id) },
      'Live notes fallback email failed',
    );
  }
}
