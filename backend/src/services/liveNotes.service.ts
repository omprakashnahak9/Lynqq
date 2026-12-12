import { Modality, type Session } from '@google/genai';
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

/** Live transcription streams raw 16-bit PCM mono at this rate. */
export const LIVE_SAMPLE_RATE = 16_000;

/** The Live API caps one streaming session at 10 minutes; rotate just before. */
const LIVE_SESSION_MAX_MS = 8 * 60 * 1000;
/** Close sessions that have not received audio for a while (crashed recorder). */
const LIVE_SESSION_IDLE_MS = 3 * 60 * 1000;
/** After a failed connect, wait before retrying so one bad model cannot spam. */
const LIVE_CONNECT_RETRY_MS = 60 * 1000;

const TRANSCRIBE_PROMPT = `You are LYNQQ's live meeting-note assistant.
Transcribe the speech in this short audio excerpt from a private mentoring call.
Rules:
- ALWAYS use the Roman (Latin) script only — never Devanagari, Arabic or any other script. If a speaker speaks Hindi or Hinglish, write it as Hinglish in Roman letters (e.g. "aapko ye topic kal tak complete karna hai"). If a speaker speaks English, write English. Mirror the speaker's language, but always in Roman script.
- Output ONLY the spoken words as plain text. No commentary, no headings, no timestamps.
- If two speakers are clearly distinguishable, prefix turns with "Speaker 1:" or "Speaker 2:".
- Add light punctuation and fix obvious filler words, but never invent, complete, or summarise content. Transcribe ONLY words you clearly hear. If you cannot make out distinct words with confidence, output exactly: [silence]. Never guess a plausible greeting or sentence from noise, echo, or room tone.`;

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
const COALESCE_WINDOW_MS = 8_000;

export async function appendLiveNote(
  consultationId: string,
  text: string,
  at: Date = new Date(),
): Promise<void> {
  const clean = text.slice(0, 2000);
  // The transcription model emits small finals mid-sentence; coalesce
  // fragments that arrive right after an unterminated note into that note
  // instead of flooding the overlay with sentence shards.
  const last = await Consultation.findById(consultationId)
    .select('recording.notes')
    .lean<{ recording: { notes: Array<{ at: Date; text: string }> } } | null>()
    .then((doc) => {
      const notes = doc?.recording?.notes ?? [];
      return notes.length > 0 ? notes[notes.length - 1] : null;
    })
    .catch(() => null);

  if (
    last &&
    at.getTime() - new Date(last.at).getTime() <= COALESCE_WINDOW_MS &&
    !/[.!?…]$/.test(last.text.trim()) &&
    `${last.text} ${clean}`.length <= 2000
  ) {
    const merged = `${last.text.trim()} ${clean}`.trim();
    await Consultation.updateOne(
      { _id: consultationId },
      { $set: { 'recording.notes.$[last].text': merged } },
      { arrayFilters: [{ 'last.at': new Date(last.at), 'last.text': last.text }] },
    );
    broadcastConsultation(consultationId, 'agent-note', {
      at: new Date(last.at).toISOString(),
      text: merged,
    });
    return;
  }

  const note = { at, text: clean };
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
 * Primary transcription: Groq Whisper (whisper-large-v3-turbo). Dictation-grade
 * accuracy on soft/noisy speech — the Wispr-Flow-class model. Returns null on
 * any failure so callers fall back to Gemini automatically.
 */
async function transcribeWithGroq(audio: Buffer): Promise<string | null> {
  if (!env.groqConfigured) return null;
  try {
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(audio)], { type: 'audio/wav' }),
      'excerpt.wav',
    );
    form.append('model', env.GROQ_WHISPER_MODEL);
    form.append('response_format', 'json');
    // Bias toward the languages our calls actually use; spelling stays Roman
    // because Whisper's Hinglish output is Latin-script by default.
    form.append('prompt', 'Roman Hinglish or English speech from a mentoring call:');
    const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.GROQ_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      logger.warn(
        { status: response.status },
        'Groq Whisper transcription failed; falling back to Gemini',
      );
      return null;
    }
    const payload = (await response.json()) as { text?: string };
    return normalizeTranscript(payload.text ?? '');
  } catch (error) {
    logger.warn({ err: error }, 'Groq Whisper transcription error; falling back to Gemini');
    return null;
  }
}

/**
 * Transcribes a short (10–15s) audio excerpt and posts the result to the room.
 * Groq Whisper is primary (when configured); the Gemini excerpt models are the
 * automatic backup. A failure here must never interrupt the call or recording.
 */
export async function transcribeLiveAudio(
  consultationId: string,
  audio: Buffer,
  mimeType = 'audio/wav',
): Promise<void> {
  if (audio.length === 0) return;

  const groqText = await transcribeWithGroq(audio);
  if (groqText) {
    await appendLiveNote(consultationId, groqText).catch((error: unknown) => {
      logger.warn({ err: error, consultationId }, 'Could not persist a live meeting note');
    });
    return;
  }

  if (!env.geminiConfigured) return;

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

interface LiveStreamState {
  id: number;
  session: Session;
  createdAt: number;
  lastAudioAt: number;
  lastText: string | null;
  closing: boolean;
  closed: boolean;
}

const LIVE_STREAMS = new Map<string, LiveStreamState>();
const LIVE_CONNECTING = new Map<string, Promise<LiveStreamState | null>>();
let liveStreamCounter = 0;
let liveUnavailableUntil = 0;

async function openLiveStream(
  consultationId: string,
): Promise<LiveStreamState | null> {
  if (!env.geminiConfigured) return null;
  const existing = LIVE_STREAMS.get(consultationId);
  if (existing && !existing.closing && !existing.closed) return existing;
  if (Date.now() < liveUnavailableUntil) return null;

  const inFlight = LIVE_CONNECTING.get(consultationId);
  if (inFlight) return inFlight;

  const pending = (async (): Promise<LiveStreamState | null> => {
    const id = (liveStreamCounter += 1);
    let state: LiveStreamState | null = null;
    try {
      const session: Session = await geminiClient().live.connect({
        model: env.GEMINI_LIVE_MODEL,
        config: {
          responseModalities: [Modality.TEXT],
          // NOTE: languageCodes is rejected by the Gemini API at setup, which
          // silently kills the stream and dumps every chunk into the
          // hallucination-prone excerpt fallback. Auto-detection stays on;
          // Roman-script/Hinglish enforcement happens in the fallback prompt
          // and the post-call summary prompt.
          // VERBATIM emits one finalized transcript per spoken turn, which is
          // exactly what the overlay appends (SMART mode would replace the
          // whole buffer every turn).
          inputAudioTranscription: {},
        },
        callbacks: {
          onopen: () => {
            logger.info(
              { consultationId, model: env.GEMINI_LIVE_MODEL },
              'Live transcription stream connected',
            );
          },
          onmessage: (message) => {
            if (!state || state.closed) return;
            if (message.goAway) {
              // The server is about to close the socket; rotate early so the
              // next audio chunk opens a fresh session.
              closeLiveStream(consultationId, 'server-go-away');
              return;
            }
            const text = normalizeTranscript(
              message.serverContent?.inputTranscription?.text ?? '',
            );
            if (!text || text === state.lastText) return;
            state.lastText = text;
            void appendLiveNote(consultationId, text).catch((error: unknown) => {
              logger.warn(
                { err: error, consultationId },
                'Could not persist a live meeting note',
              );
            });
          },
          onerror: (error) => {
            logger.warn(
              { err: error, consultationId },
              'Live transcription stream errored',
            );
            closeLiveStream(consultationId, 'error');
          },
          onclose: (event) => {
            if (state) state.closed = true;
            if (LIVE_STREAMS.get(consultationId)?.id === id) {
              LIVE_STREAMS.delete(consultationId);
            }
            logger.info(
              { consultationId, reason: event.reason },
              'Live transcription stream closed',
            );
          },
        },
      });

      state = {
        id,
        session,
        createdAt: Date.now(),
        lastAudioAt: Date.now(),
        lastText: null,
        closing: false,
        closed: false,
      };
      LIVE_STREAMS.set(consultationId, state);
      return state;
    } catch (error) {
      // Streaming is unavailable (bad model id, quota, network). Fall back to
      // per-excerpt transcription and retry the stream later.
      liveUnavailableUntil = Date.now() + LIVE_CONNECT_RETRY_MS;
      logger.warn(
        { err: error, consultationId, model: env.GEMINI_LIVE_MODEL },
        'Live transcription stream unavailable; falling back to excerpt transcription',
      );
      return null;
    } finally {
      LIVE_CONNECTING.delete(consultationId);
    }
  })();

  LIVE_CONNECTING.set(consultationId, pending);
  return pending;
}

/**
 * Drains and closes a consultation's streaming session. Final transcripts for
 * audio already sent may still arrive for a moment, so the socket is closed on
 * a short delay.
 */
export function closeLiveStream(consultationId: string, reason = 'closed'): void {
  const state = LIVE_STREAMS.get(consultationId);
  if (!state) return;
  LIVE_STREAMS.delete(consultationId);
  state.closing = true;
  try {
    state.session.sendRealtimeInput({ audioStreamEnd: true });
  } catch {
    // The socket may already be gone.
  }
  windowlessSetTimeout(() => {
    state.closed = true;
    try {
      state.session.close();
    } catch {
      // Already closed.
    }
    logger.info({ consultationId, reason }, 'Live transcription session ended');
  }, 1500);
}

function windowlessSetTimeout(fn: () => void, ms: number): void {
  const timer = setTimeout(fn, ms);
  // Never keep the process (or a test runner) alive for a drain timer.
  if (typeof timer.unref === 'function') timer.unref();
}

/**
 * Feeds one chunk of 16 kHz mono 16-bit PCM into the consultation's live
 * transcription stream. `wavFallback` is the same chunk as a WAV container, so
 * a failed stream can still be transcribed by the non-streaming fallback.
 */
export function feedLiveAudio(
  consultationId: string,
  pcm: Buffer,
  wavFallback: Buffer | null,
): void {
  if (pcm.length === 0) return;
  // Groq Whisper primary: skip the Gemini Live stream entirely and use the
  // buffered excerpt path (10s windows -> Whisper -> notes). Gemini's live
  // stream and excerpt models remain as automatic backup inside that path.
  if (env.groqConfigured) {
    queueLiveAudio(consultationId, wavFallback ?? pcmToWav(pcm), 'audio/wav');
    return;
  }
  if (!env.geminiConfigured) return;
  void feedLiveAudioAsync(consultationId, pcm, wavFallback);
}

async function feedLiveAudioAsync(
  consultationId: string,
  pcm: Buffer,
  wavFallback: Buffer | null,
): Promise<void> {
  try {
    let state: LiveStreamState | null | undefined = LIVE_STREAMS.get(consultationId);
    if (!state || state.closing || state.closed) {
      state = await openLiveStream(consultationId);
    }
    // A stream near the server's 10-minute limit is rotated rather than cut
    // off mid-sentence.
    if (state && Date.now() - state.createdAt > LIVE_SESSION_MAX_MS) {
      closeLiveStream(consultationId, 'rotated');
      state = await openLiveStream(consultationId);
    }
    if (!state) {
      if (wavFallback) queueLiveAudio(consultationId, wavFallback, 'audio/wav');
      return;
    }
    if (state.closing || state.closed) {
      if (wavFallback) queueLiveAudio(consultationId, wavFallback, 'audio/wav');
      return;
    }

    state.lastAudioAt = Date.now();
    state.session.sendRealtimeInput({
      audio: {
        data: pcm.toString('base64'),
        mimeType: `audio/pcm;rate=${LIVE_SAMPLE_RATE}`,
      },
    });
  } catch (error) {
    logger.warn(
      { err: error, consultationId, bytes: pcm.length },
      'Could not stream live audio to Gemini',
    );
    closeLiveStream(consultationId, 'send-failed');
    if (wavFallback) queueLiveAudio(consultationId, wavFallback, 'audio/wav');
  }
}

interface LiveQueueState {
  tail: Promise<void>;
  pending: number;
}

const LIVE_QUEUES = new Map<string, LiveQueueState>();
const MAX_QUEUED_CHUNKS = 4;

/**
 * Queues one audio excerpt for the non-streaming fallback. Chunks are
 * processed in order so the overlay reads chronologically; if Gemini falls
 * behind, extra chunks are dropped rather than buffering unbounded audio.
 */
interface FallbackBuffer {
  parts: Buffer[];
  bytes: number;
  timer: ReturnType<typeof setTimeout> | null;
}

const FALLBACK_BUFFERS = new Map<string, FallbackBuffer>();
/** ~10s of 16kHz mono 16-bit audio: long enough to transcribe honestly. */
const FALLBACK_FLUSH_BYTES = 320_000;

function flushFallbackBuffer(consultationId: string): void {
  const buffer = FALLBACK_BUFFERS.get(consultationId);
  if (!buffer || buffer.parts.length === 0) return;
  FALLBACK_BUFFERS.delete(consultationId);
  if (buffer.timer) clearTimeout(buffer.timer);
  // Parts are raw PCM (headers stripped in queueLiveAudio): concatenating
  // whole WAV files would embed a header mid-stream and corrupt the audio.
  // Wrap the merged PCM in a single WAV for the excerpt model.
  const audio = pcmToWav(Buffer.concat(buffer.parts));
  const state = LIVE_QUEUES.get(consultationId) ?? {
    tail: Promise.resolve(),
    pending: 0,
  };
  if (state.pending >= MAX_QUEUED_CHUNKS) {
    logger.warn({ consultationId }, 'Dropping buffered live note excerpt: transcription is behind');
    return;
  }
  state.pending += 1;
  const run = state.tail
    .catch(() => undefined)
    .then(() => transcribeLiveAudio(consultationId, audio, 'audio/wav'))
    .finally(() => {
      state.pending -= 1;
      if (state.pending === 0) LIVE_QUEUES.delete(consultationId);
    });
  state.tail = run;
  LIVE_QUEUES.set(consultationId, state);
}

export function queueLiveAudio(
  consultationId: string,
  audio: Buffer,
  mimeType = 'audio/wav',
): void {
  if (audio.length === 0 || (!env.geminiConfigured && !env.groqConfigured)) return;
  // Buffer 2s excerpts into ~10s windows before transcribing. Sending 2s
  // slivers makes the model invent a plausible sentence per sliver from
  // noise; a real window with actual speech transcribes honestly (and the
  // silence gate already dropped silent chunks upstream).
  let buffer = FALLBACK_BUFFERS.get(consultationId);
  if (!buffer) {
    buffer = { parts: [], bytes: 0, timer: null };
    FALLBACK_BUFFERS.set(consultationId, buffer);
    buffer.timer = setTimeout(() => flushFallbackBuffer(consultationId), 12_000);
    buffer.timer.unref?.();
  }
  const wav = extractWavPcm(audio);
  const pcm = wav && wav.sampleRate === LIVE_SAMPLE_RATE ? wav.pcm : audio;
  buffer.parts.push(pcm);
  buffer.bytes += pcm.length;
  if (buffer.bytes >= FALLBACK_FLUSH_BYTES) {
    flushFallbackBuffer(consultationId);
  }
}

/**
 * Ends all live-note work for a consultation (called when the recording has
 * been stored or the session failed). Idle sessions are also swept, so a
 * crashed recorder cannot leak a Gemini stream.
 */
export function closeLiveSession(consultationId: string): void {
  flushFallbackBuffer(consultationId);
  closeLiveStream(consultationId, 'session-finished');
}

export interface WavPcm {
  pcm: Buffer;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
}

/**
 * Extracts the raw PCM payload from a RIFF/WAVE buffer. Returns null when the
 * buffer is not a WAV file, so callers can treat it as raw PCM instead.
 */
export function extractWavPcm(wav: Buffer): WavPcm | null {
  if (
    wav.length < 44 ||
    wav.toString('ascii', 0, 4) !== 'RIFF' ||
    wav.toString('ascii', 8, 12) !== 'WAVE'
  ) {
    return null;
  }

  let offset = 12;
  let sampleRate = LIVE_SAMPLE_RATE;
  let channels = 1;
  let bitsPerSample = 16;

  while (offset + 8 <= wav.length) {
    const id = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === 'fmt ' && size >= 16 && start + 16 <= wav.length) {
      channels = wav.readUInt16LE(start + 2) || 1;
      sampleRate = wav.readUInt32LE(start + 4) || LIVE_SAMPLE_RATE;
      bitsPerSample = wav.readUInt16LE(start + 14) || 16;
    } else if (id === 'data') {
      const end = Math.min(start + size, wav.length);
      return {
        pcm: wav.subarray(start, end),
        sampleRate,
        channels,
        bitsPerSample,
      };
    }
    // Chunks are word-aligned: odd payloads carry one padding byte.
    offset = start + size + (size % 2);
  }
  return null;
}

/** Wraps raw 16 kHz mono PCM in a WAV header for the fallback transcriber. */
export function pcmToWav(
  pcm: Buffer,
  sampleRate = LIVE_SAMPLE_RATE,
  channels = 1,
  bitsPerSample = 16,
): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

const idleSweeper = setInterval(() => {
  const now = Date.now();
  for (const [consultationId, state] of LIVE_STREAMS) {
    if (now - state.lastAudioAt > LIVE_SESSION_IDLE_MS) {
      closeLiveStream(consultationId, 'idle');
    }
  }
}, 60_000);
if (typeof idleSweeper.unref === 'function') idleSweeper.unref();
