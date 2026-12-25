import 'dotenv/config';
import { z } from 'zod';

const booleanString = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue ? 'true' : 'false')
    .transform((value) => value === 'true');

const csv = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),

    DATABASE_URL: z
      .string()
      .trim()
      .default('')
      .refine(
        (value) => !value || value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
        'DATABASE_URL must be a mongodb:// or mongodb+srv:// connection string',
      ),

    // Optional resolver override for environments where Node's c-ares resolver
    // cannot perform SRV lookups (e.g. a local DNS shim on 127.0.0.1).
    DNS_SERVERS: csv,

    FRONTEND_ORIGINS: csv,
    FRONTEND_URL: z.string().url().default('http://localhost:3000'),

    ACCESS_TOKEN_SECRET: z.string().min(32).optional(),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(7),
    BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),

    COOKIE_DOMAIN: z.string().optional(),
    COOKIE_SECURE: booleanString(false),
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),

    TRUST_PROXY: z.string().default('loopback'),

    REQUIRE_EMAIL_VERIFICATION: booleanString(false),
    MAX_LOGIN_ATTEMPTS: z.coerce.number().int().min(3).max(50).default(10),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),

    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanString(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    // Optional: when unset, mail.service falls back to SMTP_USER (providers
    // like Gmail reject a From that does not match the authenticated account,
    // which silently breaks summary/auth delivery).
    MAIL_FROM: z.string().optional(),
    // Resend HTTP API (port 443) — primary transport when set, because
    // Render's free tier blocks outbound SMTP ports. SMTP remains fallback.
    RESEND_API_KEY: z.string().trim().optional(),

    // Web Push (VAPID) for browser-closed notifications. Generate with:
    //   node -e "const w=require('web-push');console.log(JSON.stringify(w.generateVAPIDKeys()))"
    VAPID_PUBLIC_KEY: z.string().trim().optional(),
    VAPID_PRIVATE_KEY: z.string().trim().optional(),
    VAPID_SUBJECT: z.string().trim().default('mailto:no-reply@lynqq.space'),

    // Cloudinary stores profile photos. Without these three values the avatar
    // endpoint responds 503 and the rest of the app keeps working.
    CLOUDINARY_CLOUD_NAME: z.string().trim().optional(),
    CLOUDINARY_API_KEY: z.string().trim().optional(),
    CLOUDINARY_API_SECRET: z.string().trim().optional(),

    // Razorpay wallet top-ups. Use rzp_test_* keys in development. Without
    // these values the wallet still loads, but top-up orders return 503.
    RAZORPAY_KEY_ID: z.string().trim().optional(),
    RAZORPAY_KEY_SECRET: z.string().trim().optional(),
    // RazorpayX (outgoing payouts). Absent = withdrawals are simulated on
    // approval until RazorpayX is activated and these keys are set.
    RAZORPAYX_KEY_ID: z.string().trim().optional(),
    RAZORPAYX_KEY_SECRET: z.string().trim().optional(),

    // WebRTC meetings. MEETING_TOKEN_SECRET signs short-lived recorder/media
    // tokens; it MUST be its own secret in production (no fallback reuse of
    // the access-token secret — see the production check below).
    MEETING_TOKEN_SECRET: z.string().min(32).optional(),

    // Payout destination encryption (AES-256-GCM key material). Separate from
    // ACCESS_TOKEN_SECRET so rotating the auth secret never makes stored
    // payout destinations undecryptable. In production it may initially be
    // set to the CURRENT access secret value for a seamless migration.
    PAYOUT_ENCRYPTION_SECRET: z.string().min(32).optional(),
    MEETING_JOIN_EARLY_MINUTES: z.coerce.number().int().min(0).max(60).default(10),
    MEETING_JOIN_LATE_MINUTES: z.coerce.number().int().min(0).max(120).default(20),
    STUN_URLS: csv,
    TURN_URL: z.string().trim().optional(),
    TURN_USERNAME: z.string().trim().optional(),
    TURN_CREDENTIAL: z.string().trim().optional(),

    // Recording agent. Playwright drives a headless browser that joins the room
    // as a recorder. Install Chrome/Edge or set the executable/channel.
    RECORDER_ENABLED: booleanString(false),
    RECORDER_BROWSER_CHANNEL: z.string().trim().optional(),
    RECORDER_BROWSER_EXECUTABLE: z.string().trim().optional(),
    RECORDER_MAX_MINUTES: z.coerce.number().int().min(1).max(240).default(90),
    // Where the agent should open the recorder page. Falls back to FRONTEND_URL.
    RECORDER_URL_BASE: z.string().url().optional(),

    // Session recordings live ONLY in Cloudinary (lynqq/sessions-recording).
    // RECORDING_DIR is just the transient upload staging dir (files are
    // deleted right after upload); nothing is persisted locally.
    RECORDING_DIR: z.string().trim().default('storage/recordings'),
    RECORDING_MAX_BYTES: z.coerce.number().int().min(1).default(500 * 1024 * 1024),

    // Server-side transcript and summary generation. Without a key the
    // recording is still stored, and the summary is marked unavailable.
    GEMINI_API_KEY: z.string().trim().optional(),
    GEMINI_MODEL: z.string().trim().default('gemini-flash-latest'),
    // Live in-meeting notes stream through the dedicated Live transcription
    // model; the final summary uses the generateContent model above.
    GEMINI_LIVE_MODEL: z.string().trim().default('gemini-transcribe-live-1'),

    // Groq Whisper (primary transcription when configured): free-tier
    // whisper-large-v3-turbo gives dictation-grade accuracy on soft/noisy
    // speech. Gemini remains the automatic backup when Groq is unset/down.
    GROQ_API_KEY: z.string().trim().optional(),
    GROQ_WHISPER_MODEL: z.string().trim().default('whisper-large-v3-turbo'),

    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .superRefine((value, ctx) => {
    if (value.NODE_ENV === 'production' && !value.ACCESS_TOKEN_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ACCESS_TOKEN_SECRET'],
        message: 'ACCESS_TOKEN_SECRET is required in production',
      });
    }

    // SECURITY: separate secrets per trust boundary in production. The
    // meeting secret signs recorder/media tokens; the payout secret derives
    // the encryption key for stored bank destinations. Neither may silently
    // fall back to the access secret (which would couple their rotation).
    if (value.NODE_ENV === 'production' && !value.MEETING_TOKEN_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MEETING_TOKEN_SECRET'],
        message:
          'MEETING_TOKEN_SECRET (32+ chars, distinct from ACCESS_TOKEN_SECRET) is required in production',
      });
    }
    if (value.NODE_ENV === 'production' && !value.PAYOUT_ENCRYPTION_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['PAYOUT_ENCRYPTION_SECRET'],
        message:
          'PAYOUT_ENCRYPTION_SECRET (32+ chars) is required in production — initially set it to the current ACCESS_TOKEN_SECRET value so existing payout destinations stay decryptable',
      });
    }
    if (
      value.MEETING_TOKEN_SECRET &&
      value.ACCESS_TOKEN_SECRET &&
      value.MEETING_TOKEN_SECRET === value.ACCESS_TOKEN_SECRET
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MEETING_TOKEN_SECRET'],
        message: 'MEETING_TOKEN_SECRET must differ from ACCESS_TOKEN_SECRET',
      });
    }

    if (value.NODE_ENV === 'production' && !value.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      });
    }

    // SECURITY: production accounts must verify email ownership. Fail closed
    // at boot rather than silently allowing unverified/fake-email signups.
    if (value.NODE_ENV === 'production' && !value.REQUIRE_EMAIL_VERIFICATION) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['REQUIRE_EMAIL_VERIFICATION'],
        message:
          'REQUIRE_EMAIL_VERIFICATION must be true in production (set SMTP_HOST/SMTP_USER/SMTP_PASS and enable verification)',
      });
    }

    // Either a full SMTP trio OR a Resend API key satisfies mail delivery.
    // (Render free blocks outbound SMTP ports; Resend over HTTPS works.)
    if (
      value.NODE_ENV === 'production' &&
      value.REQUIRE_EMAIL_VERIFICATION &&
      !value.RESEND_API_KEY &&
      (!value.SMTP_HOST || !value.SMTP_USER || !value.SMTP_PASS)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message:
          'Configure RESEND_API_KEY (recommended) or SMTP_HOST/SMTP_USER/SMTP_PASS when production email verification is enabled',
      });
    }

    if (value.COOKIE_SAMESITE === 'none' && !value.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SAMESITE'],
        message: 'COOKIE_SAMESITE=none requires COOKIE_SECURE=true',
      });
    }

    if (Boolean(value.RAZORPAY_KEY_ID) !== Boolean(value.RAZORPAY_KEY_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['RAZORPAY_KEY_ID'],
        message: 'RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set together',
      });
    }

    if (
      value.NODE_ENV === 'production' &&
      value.DATABASE_URL &&
      value.DATABASE_URL.startsWith('mongodb://localhost')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'Production must not use a local MongoDB instance',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('\n');
  // Fail fast: a misconfigured auth service is worse than a dead process.
  console.error(`Invalid environment configuration:\n${details}`);
  process.exit(1);
}

const raw = parsed.data;
const isProduction = raw.NODE_ENV === 'production';

const defaultOrigins = ['http://localhost:3000', 'http://localhost:5173'];
const allowedOrigins = Array.from(
  new Set([...raw.FRONTEND_ORIGINS, raw.FRONTEND_URL, ...(isProduction ? [] : defaultOrigins)]),
);

// Development gets an ephemeral secret so the service still boots, but every
// restart invalidates access tokens (refresh cookies keep working).
const accessTokenSecret =
  raw.ACCESS_TOKEN_SECRET ?? 'development-only-insecure-secret-change-me-please-000000';
const meetingTokenSecret = raw.MEETING_TOKEN_SECRET ?? accessTokenSecret;

const iceServers: Array<{
  urls: string | string[];
  username?: string;
  credential?: string;
}> = [
  { urls: raw.STUN_URLS.length > 0 ? raw.STUN_URLS : ['stun:stun.l.google.com:19302'] },
];
if (raw.TURN_URL) {
  iceServers.push({
    urls: raw.TURN_URL,
    ...(raw.TURN_USERNAME ? { username: raw.TURN_USERNAME } : {}),
    ...(raw.TURN_CREDENTIAL ? { credential: raw.TURN_CREDENTIAL } : {}),
  });
}

export const env = {
  ...raw,
  isProduction,
  isDevelopment: raw.NODE_ENV === 'development',
  isTest: raw.NODE_ENV === 'test',
  allowedOrigins,
  cloudinaryConfigured: Boolean(
    raw.CLOUDINARY_CLOUD_NAME && raw.CLOUDINARY_API_KEY && raw.CLOUDINARY_API_SECRET,
  ),
  razorpayConfigured: Boolean(raw.RAZORPAY_KEY_ID && raw.RAZORPAY_KEY_SECRET),
  razorpayxConfigured: Boolean(raw.RAZORPAYX_KEY_ID && raw.RAZORPAYX_KEY_SECRET),
  accessTokenSecret,
  meetingTokenSecret,
  iceServers,
  geminiConfigured: Boolean(raw.GEMINI_API_KEY),
  groqConfigured: Boolean(raw.GROQ_API_KEY),
} as const;

export type Env = typeof env;
