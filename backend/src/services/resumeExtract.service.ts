import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { detectImageType, detectPdf } from '../utils/fileSignature.js';
import { geminiClient, geminiModels } from './gemini.service.js';

export interface ExtractedResumeFields {
  roleTitle: string | null;
  company: string | null;
  sector: 'Product & AI' | 'Venture' | 'Design' | 'Growth' | null;
  /** One of the application form's experience buckets. */
  experienceYears: '3–5 years' | '5–8 years' | '8–12 years' | '12+ years' | null;
  expertise: string[];
  portfolioUrl: string | null;
  /** Short professional summary — used to prefill the pitch step. */
  pitch: string | null;
}

const SECTORS = ['Product & AI', 'Venture', 'Design', 'Growth'] as const;
const EXPERIENCE_BUCKETS = ['3–5 years', '5–8 years', '8–12 years', '12+ years'] as const;

// NOTE: no `nullable: true` — Gemini's schema subset rejects it (400),
// which surfaced as a generic 503. Missing values come back as "" and are
// normalized to null below.
const EXTRACT_SCHEMA = {
  type: 'object',
  properties: {
    roleTitle: { type: 'string' },
    company: { type: 'string' },
    // No enum here: Gemini rejects empty-string enum members, and the
    // values are validated against SECTORS/EXPERIENCE_BUCKETS below anyway.
    sector: { type: 'string' },
    experienceBucket: { type: 'string' },
    expertise: { type: 'array', items: { type: 'string' } },
    portfolioUrl: { type: 'string' },
    pitch: { type: 'string' },
  },
  required: ['roleTitle', 'company', 'sector', 'experienceBucket', 'expertise', 'portfolioUrl', 'pitch'],
} as const;

const PROMPT = `You are extracting structured application data from a resume/CV document.
Return JSON only, based strictly on what is written in the document — never invent details.
- roleTitle: the person's current/most recent job title.
- company: the current/most recent employer or company.
- sector: whichever fits best — "Product & AI", "Venture", "Design", or "Growth".
- experienceBucket: map total professional experience to one of "3–5 years", "5–8 years", "8–12 years", "12+ years". Null if not determinable.
- expertise: 4 to 10 concrete skills/topics from the resume (short phrases).
- portfolioUrl: LinkedIn or portfolio URL if present, else null.
- pitch: a 2–3 sentence professional summary written in first person, based only on the resume.
Use an empty string "" for anything not present.`;

/** Gemini accepts PDF inline; images keep their detected type. HEIC is out. */
const MIME_BY_KIND: Record<string, string> = {
  pdf: 'application/pdf',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function cleanString(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return trimmed ? trimmed.slice(0, max) : null;
}

/**
 * Reads a resume (PDF/JPG/PNG/WebP) with Gemini and returns structured
 * fields for pre-filling the mentor application. The file itself is NOT
 * stored — it is only used for this one extraction call.
 */
export async function extractResumeFields(
  buffer: Buffer,
  declaredMimeType: string,
): Promise<ExtractedResumeFields> {
  if (!env.geminiConfigured) {
    throw AppError.serviceUnavailable(
      'Resume reading is not configured on this server. Please fill the form manually.',
    );
  }

  // Content sniffing (declared MIME is attacker-controlled), same rules as
  // application documents.
  const isPdf = detectPdf(buffer);
  const imageKind = detectImageType(buffer);
  const kind = isPdf ? 'pdf' : imageKind;
  if (!kind || !(kind in MIME_BY_KIND) || declaredMimeType === 'image/heic' || declaredMimeType === 'image/heif') {
    throw AppError.validation('Resume must be a PDF, JPEG, PNG, or WebP file.');
  }
  const mimeType = MIME_BY_KIND[kind];

  const ai = geminiClient();
  let lastError: unknown = null;
  // Resume reading is latency-sensitive (user is staring at a spinner):
  // try the fast lite model first with a tighter timeout instead of
  // burning up to 60s on the slow rolling alias before falling back.
  const orderedModels = Array.from(
    new Set(['gemini-3.5-flash-lite', 'gemini-3.5-flash', ...geminiModels()]),
  );
  for (const model of orderedModels) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: buffer.toString('base64') } },
              { text: PROMPT },
            ],
          },
        ],
        config: {
          responseMimeType: 'application/json',
          responseSchema: EXTRACT_SCHEMA,
          temperature: 0,
          abortSignal: AbortSignal.timeout(30_000),
        },
      });

      const cleaned = (response.text ?? '').trim().replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as Record<string, unknown>;

      const sectorRaw = cleanString(parsed.sector, 40);
      // Models may return "3-5 years" (hyphen) while buckets use "3–5 years".
      const bucketRaw = cleanString(parsed.experienceBucket, 40)?.replace(/-/g, '–').replace(/\s+/g, ' ');
      const portfolio = cleanString(parsed.portfolioUrl, 300);
      let portfolioUrl: string | null = null;
      if (portfolio) {
        try {
          const u = new URL(portfolio);
          if (u.protocol === 'http:' || u.protocol === 'https:') portfolioUrl = u.toString();
        } catch {
          portfolioUrl = null;
        }
      }
      const expertise = Array.isArray(parsed.expertise)
        ? parsed.expertise
            .map((item) => cleanString(item, 60))
            .filter((item): item is string => Boolean(item))
            .slice(0, 10)
        : [];

      return {
        roleTitle: cleanString(parsed.roleTitle, 120),
        company: cleanString(parsed.company, 120),
        sector: (SECTORS as readonly string[]).includes(sectorRaw ?? '')
          ? (sectorRaw as ExtractedResumeFields['sector'])
          : null,
        experienceYears: (EXPERIENCE_BUCKETS as readonly string[]).includes(bucketRaw ?? '')
          ? (bucketRaw as ExtractedResumeFields['experienceYears'])
          : null,
        expertise,
        portfolioUrl,
        pitch: cleanString(parsed.pitch, 600),
      };
    } catch (error) {
      lastError = error;
      // Log the real Gemini error — a generic 503 with no cause is
      // impossible to debug from logs alone (this bit us once already).
      logger.warn(
        { err: error, model },
        'Resume extraction attempt failed',
      );
      // Continue to the next model on ANY failure (transient API errors
      // included); the final 503 still hides internals from the client.
    }
  }
  void lastError;
  throw AppError.serviceUnavailable('Could not read this resume. Please fill the form manually.');
}
