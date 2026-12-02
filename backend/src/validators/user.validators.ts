import { z } from 'zod';

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters.`)
    .nullable()
    .optional();

const selection = (maxItems: number) =>
  z
    .array(z.string().trim().min(1, 'Selection cannot be empty.').max(60))
    .max(maxItems, `Select at most ${maxItems} options.`)
    .transform((values) => Array.from(new Set(values)))
    .optional();

export const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(80, 'Name must be at most 80 characters.')
      .optional(),
    title: optionalTrimmed(120),
    company: optionalTrimmed(120),
    bio: optionalTrimmed(2000),
    persona: optionalTrimmed(60),
    industries: selection(20),
    topics: selection(30),
    language: optionalTrimmed(40),
    location: optionalTrimmed(120),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update.',
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
