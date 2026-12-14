import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(254)
  .email('Enter a valid email address.');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.')
  .refine((value) => /[A-Za-z]/.test(value), 'Password must include a letter.')
  .refine((value) => /\d/.test(value), 'Password must include a number.');

export const nameSchema = z
  .string()
  .trim()
  .min(2, 'Name must be at least 2 characters.')
  .max(80, 'Name must be at most 80 characters.');

export const signupSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    role: z.enum(['user', 'mentor']).default('user'),
    phoneCountry: z
      .string()
      .trim()
      .length(2, 'Select your country code.')
      .regex(/^[A-Za-z]{2}$/, 'Select your country code.'),
    phoneNumber: z
      .string()
      .trim()
      .min(6, 'Enter your phone number.')
      .max(20, 'Enter a valid phone number.'),
  })
  .strict();

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, 'Password is required.').max(128),
  })
  .strict();

export const forgotPasswordSchema = z
  .object({
    email: emailSchema,
  })
  .strict();

export const resetPasswordSchema = z
  .object({
    token: z.string().min(20).max(256),
    password: passwordSchema,
  })
  .strict();

export const verifyEmailSchema = z
  .object({
    email: emailSchema,
    code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
  })
  .strict();

export const refreshSchema = z
  .object({
    refreshToken: z.string().min(20).max(256).optional(),
  })
  .strict()
  .optional()
  .default({});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
