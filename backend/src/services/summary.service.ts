import { rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Consultation } from '../models/Consultation.js';
import { saveSummary } from './consultation.service.js';
import { signedRecordingUrl } from './recording.service.js';
import { User } from '../models/User.js';
import { sendSessionSummaryEmail } from './mail.service.js';
import { sendLiveNotesFallback, notesToTranscript } from './sessionNotesMail.service.js';
import {
  geminiClient,
  geminiModels,
  isGeminiModelUnavailable,
} from './gemini.service.js';

const RUNNING = new Set<string>();

const SUMMARY_SCHEMA = {
  type: 'object',
  properties: {
    transcript: { type: 'string' },
    summary: { type: 'string' },
    highlights: { type: 'array', items: { type: 'string' } },
    actionItems: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'highlights', 'actionItems'],
} as const;

const PROMPT = `You are LYNQQ's private session assistant for a paid 1-on-1 mentoring call.
Listen to the recording and produce an accurate, useful record for the member and the mentor.
Return a JSON object with:
- "transcript": a clean, readable transcript with speaker turns where you can identify them.
- "summary": a concise paragraph (max 180 words) describing what was discussed and decided.
- "highlights": 3 to 7 short bullet strings of the most important points.
- "actionItems": 0 to 6 short bullet strings of concrete next steps, or an empty array.
Use Roman (Latin) script ONLY in every field — never Devanagari, Arabic or any other script. Mirror the speakers' language: English stays English; Hindi/Hinglish is written as Hinglish in Roman letters (e.g. "aapko ye topic kal tak complete karna hai").
Do not invent details that are not in the recording. Keep it professional and private.`;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface SummaryPayload {
  transcript?: string | null;
  summary: string;
  highlights: string[];
  actionItems: string[];
}

function parsePayload(raw: string): SummaryPayload {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned) as Partial<SummaryPayload>;
  if (typeof parsed.summary !== 'string' || !parsed.summary.trim()) {
    throw new Error('Gemini returned an empty summary.');
  }
  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string').map((item) => item.trim())
      : [];
  return {
    transcript: typeof parsed.transcript === 'string' ? parsed.transcript : null,
    summary: parsed.summary.trim(),
    highlights: strings(parsed.highlights).slice(0, 7),
    actionItems: strings(parsed.actionItems).slice(0, 6),
  };
}

async function downloadCloudinary(publicId: string, mimeType: string): Promise<string | null> {
  const url = signedRecordingUrl(publicId, mimeType);
  if (!url) return null;
  const response = await fetch(url);
  if (!response.ok) {
    logger.warn({ status: response.status }, 'Could not download recording for summary');
    return null;
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const target = path.join(tmpdir(), `lynqq-summary-${Date.now()}.webm`);
  await writeFile(target, buffer);
  return target;
}

/**
 * Generates the transcript/summary for a finished recording. Safe to call more
 * than once: concurrent runs for the same consultation are collapsed and a
 * ready summary is never regenerated.
 */
export async function generateSummary(consultationId: string): Promise<void> {
  if (RUNNING.has(consultationId)) return;
  RUNNING.add(consultationId);

  let tempFile: string | null = null;
  try {
    const consultation = await Consultation.findById(consultationId);
    if (!consultation) return;
    if (consultation.summary.status === 'ready') return;

    const recording = consultation.recording;
    if (recording.status !== 'ready') {
      await saveSummary(consultationId, {
        status: 'unavailable',
        error: 'No recording is available for this session.',
      });
      await sendLiveNotesFallback(
        consultation,
        'The recording could not be processed, so here are the live notes the LYNQQ agent captured during your session.',
      );
      return;
    }

    if (!env.geminiConfigured) {
      await saveSummary(consultationId, {
        status: 'unavailable',
        error: 'Summary generation is not configured on this server.',
      });
      await sendLiveNotesFallback(
        consultation,
        'Summary generation is unavailable, so here are the live notes the LYNQQ agent captured during your session.',
      );
      return;
    }

    // Recordings exist only in Cloudinary — download the private asset.
    const downloaded = recording.publicId
      ? await downloadCloudinary(recording.publicId, recording.mimeType ?? 'video/webm')
      : null;
    if (!downloaded) {
      await saveSummary(consultationId, {
        status: 'failed',
        error: 'Could not access the stored recording.',
      });
      await sendLiveNotesFallback(
        consultation,
        'The recording could not be accessed, so here are the live notes the LYNQQ agent captured during your session.',
      );
      return;
    }
    tempFile = downloaded;
    const filePath = downloaded;

    const mimeType = recording.mimeType ?? 'video/webm';
    const ai = geminiClient();

    const uploaded = await ai.files.upload({
      file: filePath,
      config: { mimeType },
    });

    let file = uploaded;
    const deadline = Date.now() + 6 * 60 * 1000;
    while (file.state === 'PROCESSING' && Date.now() < deadline) {
      await sleep(3000);
      file = await ai.files.get({ name: file.name! });
    }

    if (file.state !== 'ACTIVE') {
      throw new Error(`Gemini file did not become ready (state: ${file.state ?? 'unknown'}).`);
    }

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let usedModel = env.GEMINI_MODEL;
    let lastError: unknown = null;
    for (const model of geminiModels()) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { fileData: { fileUri: file.uri, mimeType: file.mimeType ?? mimeType } },
                { text: PROMPT },
              ],
            },
          ],
          config: {
            responseMimeType: 'application/json',
            responseSchema: SUMMARY_SCHEMA,
            temperature: 0.3,
          },
        });
        usedModel = model;
        break;
      } catch (error) {
        lastError = error;
        if (!isGeminiModelUnavailable(error)) throw error;
        logger.warn(
          { err: error, model, consultationId },
          'Gemini summary model unavailable, trying fallback',
        );
      }
    }
    if (!response) throw lastError ?? new Error('No Gemini model available.');

    const payload = parsePayload(response.text ?? '');
    // Fall back to the agent's live notes if the model omitted the transcript,
    // so the email always carries the conversation record.
    const transcript =
      payload.transcript ?? (notesToTranscript(consultation.recording.notes) || null);

    await saveSummary(consultationId, {
      status: 'ready',
      text: payload.summary,
      highlights: payload.highlights,
      actionItems: payload.actionItems,
      model: usedModel,
    });

    if (transcript) {
      await Consultation.updateOne(
        { _id: consultationId },
        { $set: { 'summary.transcript': transcript.slice(0, 100_000) } },
      );
    }

    // Email the summary + transcript (subtitles) to BOTH participants.
    // Best-effort: a mail failure must never fail the summary itself.
    try {
      const participants = await User.find({
        _id: { $in: [consultation.memberId, consultation.mentorId] },
      })
        .select('email')
        .lean<{ email: string }[]>();
      const scheduledAt = new Date(consultation.scheduledAt).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
      });
      const results = await Promise.allSettled(
        participants.map((participant) =>
          sendSessionSummaryEmail(participant.email, {
            topic: consultation.topic,
            scheduledAt,
            summary: payload.summary,
            highlights: payload.highlights,
            actionItems: payload.actionItems,
            transcript,
          }),
        ),
      );
      results.forEach((result, index) => {
        if (result.status === 'rejected') {
          logger.error(
            { err: result.reason, consultationId, to: participants[index]?.email },
            'Session summary email failed',
          );
        }
      });
      logger.info(
        {
          consultationId,
          delivered: results.filter((r) => r.status === 'fulfilled').length,
          total: results.length,
        },
        'Session summary emails sent',
      );
    } catch (error) {
      logger.warn({ err: error, consultationId }, 'Session summary emails failed');
    }

    await ai.files.delete({ name: file.name! }).catch(() => undefined);
    logger.info({ consultationId }, 'Session summary generated');
  } catch (error) {
    logger.error({ err: error, consultationId }, 'Summary generation failed');
    await saveSummary(consultationId, {
      status: 'failed',
      error: error instanceof Error ? error.message : 'Summary generation failed.',
      model: env.GEMINI_MODEL,
    }).catch(() => undefined);
    // Keep the session useful even when Gemini fails after recording.
    await Consultation.findById(consultationId)
      .select('memberId mentorId topic scheduledAt recording.notes')
      .lean()
      .then((doc) => {
        if (!doc) return;
        return sendLiveNotesFallback(
          doc,
          'The full summary could not be generated, so here are the live notes the LYNQQ agent captured during your session.',
        );
      })
      .catch(() => undefined);
  } finally {
    RUNNING.delete(consultationId);
    if (tempFile) {
      await rm(tempFile, { force: true }).catch(() => undefined);
    }
  }
}

/** Fire-and-forget entry point used after a recording is stored. */
export function queueSummary(consultationId: string): Promise<void> {
  return generateSummary(consultationId).catch((error) => {
    logger.error({ err: error, consultationId }, 'Queued summary failed');
  });
}

/** Re-runs a failed/unavailable summary when an admin asks for it. */
export async function retrySummary(consultationId: string): Promise<void> {
  await Consultation.updateOne(
    { _id: consultationId },
    { $set: { 'summary.status': 'pending', 'summary.error': null } },
  );
  return queueSummary(consultationId);
}
