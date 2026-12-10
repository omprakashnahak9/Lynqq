import { z } from 'zod';

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier.');

export const createConversationSchema = z
  .object({
    otherUserId: objectIdSchema,
  })
  .strict();

export const sendMessageSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Write a message first.')
      .max(4000, 'Messages must be at most 4000 characters.'),
  })
  .strict();

export const conversationIdParamsSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const messageListQuerySchema = z
  .object({
    before: objectIdSchema.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
