import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.js';

/**
 * Google retires model IDs regularly (gemini-2.0-flash already 404s). Treat
 * GEMINI_MODEL as an override and fall back to the rolling "latest" alias so
 * summaries keep working after a retirement without a redeploy.
 */
export const FALLBACK_GEMINI_MODELS = ['gemini-flash-latest'] as const;
/**
 * Non-streaming fallback for live-note excerpts when the Live API session is
 * unavailable. These must be generateContent-capable models (the streaming
 * `gemini-transcribe-live-1` cannot be used here).
 */
export const FALLBACK_LIVE_MODELS = [
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
] as const;

let client: GoogleGenAI | null = null;

export function geminiClient(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: env.GEMINI_API_KEY! });
  return client;
}

/** Primary model first, then deduplicated fallbacks. */
export function geminiModels(): string[] {
  return Array.from(new Set([env.GEMINI_MODEL, ...FALLBACK_GEMINI_MODELS]));
}

/** Low-latency models for the non-streaming excerpt fallback, in order. */
export function liveNoteModels(): string[] {
  return [...FALLBACK_LIVE_MODELS];
}

/** True when the API rejected the model itself, so trying another ID can help. */
export function isGeminiModelUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? '');
  return /no longer available|NOT_FOUND|not found|does not exist|unsupported model|invalid model/i.test(
    message,
  );
}
