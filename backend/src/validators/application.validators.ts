import { z } from 'zod';

const expertiseSelection = z
  .array(z.string().trim().min(1).max(80))
  .min(1, 'Select at least one expertise area.')
  .max(20, 'Select at most 20 expertise areas.')
  .transform((values) => Array.from(new Set(values)));

const availabilitySelection = z
  .array(z.enum(['Weekday Mornings', 'Weekday Evenings', 'Weekends', 'Flexible Slots']))
  .min(1, 'Select at least one availability window.')
  .max(4)
  .transform((values) => Array.from(new Set(values)));

function isHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export const professionalApplicationSchema = z
  .object({
    roleTitle: z.string().trim().min(2).max(120),
    company: z.string().trim().max(120).default(''),
    sector: z.enum(['Product & AI', 'Venture', 'Design', 'Growth']),
    experienceYears: z.enum(['3–5 years', '5–8 years', '8–12 years', '12+ years']),
    /** Primary pricing input: paise charged per started minute. */
    perMinuteRatePaise: z.number().int().min(100).max(100_000).optional(),
    /** Legacy hourly rate; accepted so older clients keep working. */
    hourlyRate: z.number().int().min(1).max(1_000_000).optional(),
    expertise: expertiseSelection,
    availabilitySlots: availabilitySelection,
    portfolioUrl: z
      .string()
      .trim()
      .max(2048)
      .refine(isHttpUrl, {
        message: 'Enter a valid portfolio URL starting with http:// or https://.',
      })
      .default(''),
    pitch: z.string().trim().min(20).max(2000),
  })
  .strict()
  .refine((value) => value.perMinuteRatePaise !== undefined || value.hourlyRate !== undefined, {
    path: ['perMinuteRatePaise'],
    message: 'Set your per-minute charge.',
  });

export const mentorAvailabilitySchema = z
  .object({
    online: z.boolean(),
  })
  .strict();

export const updateApplicationRateSchema = z
  .object({
    perMinuteRatePaise: z.number().int().min(100).max(100_000),
    availabilitySlots: z.array(z.enum(['Weekday Mornings', 'Weekday Evenings', 'Weekends', 'Flexible Slots'])).min(1).max(4).optional(),
  })
  .strict();

export const multipartApplicationSchema = z
  .object({
    application: z.string().min(1, 'Application details are required.').max(32_000),
  })
  .strict()
  .transform(({ application }, context) => {
    let payload: unknown;
    try {
      payload = JSON.parse(application);
    } catch {
      context.addIssue({
        code: 'custom',
        path: ['application'],
        message: 'Application details must be valid JSON.',
      });
      return z.NEVER;
    }

    const parsed = professionalApplicationSchema.safeParse(payload);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        context.addIssue({
          code: 'custom',
          path: ['application', ...issue.path],
          message: issue.message,
        });
      }
      return z.NEVER;
    }

    return parsed.data;
  });

export type ProfessionalApplicationInput = z.infer<typeof professionalApplicationSchema>;
