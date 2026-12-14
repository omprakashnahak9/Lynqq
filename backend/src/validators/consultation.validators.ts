import { z } from 'zod';

const objectId = z
  .string()
  .trim()
  .regex(/^[a-f0-9]{24}$/i, 'Invalid identifier.');

export const createConsultationSchema = z
  .object({
    mentorId: objectId,
    topic: z.string().trim().min(2, 'Describe what you want to cover.').max(160),
    scheduledAt: z.coerce.date(),
    // Instant Connect: the client sends "now"; the 5-minute lead rule below
    // only applies to scheduled bookings.
    instant: z.boolean().optional(),
    // Member opt-in at booking time: publish a short highlight clip on the
    // mentor's public profile after the session. Defaults to NO.
    demoClipConsent: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.instant
        ? Math.abs(value.scheduledAt.getTime() - Date.now()) <= 10 * 60 * 1000
        : value.scheduledAt.getTime() > Date.now() + 5 * 60 * 1000,
    {
      path: ['scheduledAt'],
      message: 'Pick a time at least 5 minutes from now.',
    },
  );

export const consultationIdSchema = z
  .object({
    id: objectId,
  })
  .strict();

export const listConsultationsSchema = z
  .object({
    status: z
      .enum(['pending', 'accepted', 'in_progress', 'completed', 'declined', 'cancelled'])
      .optional(),
    scope: z.enum(['member', 'mentor']).optional(),
  })
  .strict();

export const cancelConsultationSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const rescheduleConsultationSchema = z
  .object({
    scheduledAt: z.coerce.date(),
  })
  .strict()
  .refine((value) => value.scheduledAt.getTime() > Date.now() + 5 * 60 * 1000, {
    path: ['scheduledAt'],
    message: 'Pick a time at least 5 minutes from now.',
  });

export const sessionFeedbackSchema = z
  .object({
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().max(2000).optional(),
  })
  .strict();

export const recordingUploadSchema = z
  .object({
    durationSeconds: z.coerce.number().min(0).max(4 * 60 * 60).default(0),
    mimeType: z.string().trim().max(80).default('video/webm'),
  })
  .strict();
