import { z } from 'zod';
import { resolveRankingCategory } from '../config/ranking.js';

const objectIdString = z
  .string()
  .trim()
  .regex(/^[0-9a-fA-F]{24}$/, 'Invalid mentor identifier format.');

const categoryString = z
  .string()
  .trim()
  .min(1, 'Category is required.')
  .max(60)
  .refine((val) => resolveRankingCategory(val) !== null, {
    message: 'Supported categories: Product & AI, Venture, Design, Growth.',
  });

const booleanQuery = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .optional()
    .default(defaultValue ? 'true' : 'false')
    .transform((value) => value === 'true');

export const listRankedMentorsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    category: categoryString.optional(),
    includeProvisional: booleanQuery(true),
    sort: z.enum(['score', 'rating', 'sessions', 'reviews']).optional().default('score'),
  })
  .strict();

export const topMentorsQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).optional().default(10),
    category: categoryString.optional(),
  })
  .strict();

export const leaderboardQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    category: categoryString.optional(),
  })
  .strict();

export const categoryParamsSchema = z
  .object({
    category: categoryString,
  })
  .strict();

export const categoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    includeProvisional: booleanQuery(true),
  })
  .strict();

export const mentorIdParamsSchema = z
  .object({
    id: objectIdString,
  })
  .strict();

export const recalculateRankingBodySchema = z
  .object({
    expertId: objectIdString.optional(),
  })
  .strict()
  .optional()
  .default({});
