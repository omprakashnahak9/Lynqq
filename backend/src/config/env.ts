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
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    DATABASE_URL: z
      .string()
      .min(1, 'DATABASE_URL is required')
      .refine(
        (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
        'DATABASE_URL must be a mongodb:// or mongodb+srv:// connection string',
      ),

    // Optional resolver override for environments where Node's c-ares resolver
    // cannot perform SRV lookups (e.g. a local DNS shim on 127.0.0.1).
    DNS_SERVERS: csv,

    FRONTEND_ORIGINS: csv,
    FRONTEND_URL: z.string().url().default('http://localhost:3000'),

    ACCESS_TOKEN_SECRET: z.string().min(32).optional(),
    ACCESS_TOKEN_TTL: z.string().default('15m'),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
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
    MAIL_FROM: z.string().default('LYNQQ <auth@lynqq.space>'),

    // Cloudinary stores profile photos. Without these three values the avatar
    // endpoint responds 503 and the rest of the app keeps working.
    CLOUDINARY_CLOUD_NAME: z.string().trim().optional(),
    CLOUDINARY_API_KEY: z.string().trim().optional(),
    CLOUDINARY_API_SECRET: z.string().trim().optional(),

    // Razorpay wallet top-ups. Use rzp_test_* keys in development. Without
    // these values the wallet still loads, but top-up orders return 503.
    RAZORPAY_KEY_ID: z.string().trim().optional(),
    RAZORPAY_KEY_SECRET: z.string().trim().optional(),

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

    if (value.NODE_ENV === 'production' && !value.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      });
    }

    if (
      value.NODE_ENV === 'production' &&
      value.REQUIRE_EMAIL_VERIFICATION &&
      (!value.SMTP_HOST || !value.SMTP_USER || !value.SMTP_PASS)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message:
          'SMTP_HOST, SMTP_USER, and SMTP_PASS are required when production email verification is enabled',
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
  // Development gets an ephemeral secret so the service still boots, but every
  // restart invalidates access tokens (refresh cookies keep working).
  accessTokenSecret:
    raw.ACCESS_TOKEN_SECRET ??
    'development-only-insecure-secret-change-me-please-000000',
} as const;

export type Env = typeof env;
