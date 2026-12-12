import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation } from '../models/Consultation.js';
import { broadcastConsultation } from '../realtime/socket.js';
import {
  geminiClient,
  isGeminiModelUnavailable,
  liveNoteModels,
} from './gemini.service.js';

/** How many live notes are kept per session (older ones roll off). */
export const MAX_LIVE_NOTES = 400;

const TRANSCRIBE_PROMPT = `You are LYNQQ's live meeting-note assistant.
Transcribe the speech in this short audio excerpt from a private mentoring call.
Rules:
- Output ONLY the spoken words as plain text. No commentary, no headings, no timestamps.
- If two speakers are clearly distinguishable, prefix turns with "Speaker 1:" or "Speaker 2:".
- Add light punctuation and fix obvious filler words, but never invent or summarise content.
- If the excerpt contains no intelligible speech (silence, noise, music), output exactly: [silence]`;

const SILENCE_PATTERN =
  /^\[?\s*(silence|no speech|inaudible|music|noise|none)\s*\]?\.?$/i;

function normalizeTranscript(raw: string): string | null {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/^["'`]+|["'`]+$/g, '')
    .trim();
  if (!cleaned || cleaned.length < 3) return null;
  if (SILENCE_PATTERN.test(cleaned)) return null;
  return cleaned.slice(0, 2000);
}

/**
 * Appends one transcript excerpt to the session and pushes it to everyone in
 * the meeting room so the agent overlay updates live.
 */
export async function appendLiveNote(
  consultationId: string,
  text: string,
  at: Date = new Date(),
): Promise<void> {
  const note = { at, text: text.slice(0, 2000) };
  await Consultation.updateOne(
    { _id: consultationId },
    {
      $push: {
        'recording.notes': { $each: [note], $slice: -MAX_LIVE_NOTES },
      },
    },
  );
  broadcastConsultation(consultationId, 'agent-note', {
    at: at.toISOString(),
    text: note.text,
  });
}

/**
 * Transcribes a short (10–15s) audio excerpt with a low-latency Gemini model
 * and posts the result to the room. Called by the recorder agent while the
 * meeting is live; a failure here must never interrupt the call or recording.
 */
export async function transcribeLiveAudio(
  consultationId: string,
  audio: Buffer,
  mimeType = 'audio/wav',
): Promise<void> {
  if (!env.geminiConfigured || audio.length === 0) return;

  try {
    const ai = geminiClient();
    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastError: unknown = null;
    for (const model of liveNoteModels()) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: audio.toString('base64'),
                  },
                },
                { text: TRANSCRIBE_PROMPT },
              ],
            },
          ],
          config: {
            temperature: 0,
            abortSignal: AbortSignal.timeout(40_000),
          },
        });
        break;
      } catch (error) {
        lastError = error;
        if (!isGeminiModelUnavailable(error)) throw error;
        logger.warn(
          { err: error, model, consultationId },
          'Live-note Gemini model unavailable, trying fallback',
        );
      }
    }
    if (!response) throw lastError ?? new Error('No Gemini model available.');

    const text = normalizeTranscript(response.text ?? '');
    if (!text) return;
    await appendLiveNote(consultationId, text);
  } catch (error) {
    // Transcription is best-effort: the recorded file still yields the final
    // transcript/summary email even if a live excerpt fails.
    logger.warn(
      { err: error, consultationId, bytes: audio.length },
      'Live note transcription failed',
    );
  }
}

interface LiveQueueState {
  tail: Promise<void>;
  pending: number;
}

const LIVE_QUEUES = new Map<string, LiveQueueState>();
const MAX_QUEUED_CHUNKS = 4;

/**
 * Queues one audio excerpt for transcription. Chunks are processed in order so
 * the overlay reads chronologically; if Gemini falls behind, extra chunks are
 * dropped rather than buffering unbounded audio in memory.
 */
export function queueLiveAudio(
  consultationId: string,
  audio: Buffer,
  mimeType = 'audio/wav',
): void {
  if (!env.geminiConfigured || audio.length === 0) return;

  const state = LIVE_QUEUES.get(consultationId) ?? {
    tail: Promise.resolve(),
    pending: 0,
  };
  if (state.pending >= MAX_QUEUED_CHUNKS) {
    logger.warn({ consultationId }, 'Dropping live note chunk: transcription is behind');
    return;
  }

  state.pending += 1;
  const run = state.tail
    .catch(() => undefined)
    .then(() => transcribeLiveAudio(consultationId, audio, mimeType))
    .finally(() => {
      state.pending -= 1;
      if (state.pending === 0) LIVE_QUEUES.delete(consultationId);
    });
  state.tail = run;
  LIVE_QUEUES.set(consultationId, state);
}
