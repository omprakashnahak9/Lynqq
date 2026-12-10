import { z } from 'zod';

const sectorSchema = z.enum(['Product & AI', 'Venture', 'Design', 'Growth']);

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid identifier.');

export const createPostSchema = z
  .object({
    title: z.string().trim().min(3, 'Add a title of at least 3 characters.').max(160),
    body: z
      .string()
      .trim()
      .min(10, 'Write at least 10 characters for the post.')
      .max(4000, 'Posts must be at most 4000 characters.'),
    sector: sectorSchema,
    kind: z.enum(['insight', 'video']).default('insight'),
    videoPlacement: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.enum(['feed', 'profile']).optional(),
    ),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.kind === 'insight' && value.videoPlacement === 'profile') {
      ctx.addIssue({
        code: 'custom',
        path: ['videoPlacement'],
        message: 'Demo videos must be published as a video post.',
      });
    }
  });

export const postListQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20),
    before: objectIdSchema.optional(),
    author: z.union([z.literal('me'), objectIdSchema]).optional(),
    sector: sectorSchema.optional(),
    saved: z.union([z.literal('1'), z.literal('0')]).optional(),
    sort: z.enum(['new', 'top']).default('new'),
  })
  .strict();

export const sharePostSchema = z
  .object({
    channel: z.enum(['native', 'copy', 'link']).optional(),
  })
  .strict();

export const editPostCommentSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Write a comment before posting.')
      .max(1000, 'Comments must be at most 1000 characters.'),
  })
  .strict();

export const postCommentsQuerySchema = z
  .object({
    /** Load comments older than this comment id (earlier pages). */
    before: objectIdSchema.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const postIdParamsSchema = z
  .object({
    id: objectIdSchema,
  })
  .strict();

export const postCommentParamsSchema = postIdParamsSchema
  .extend({
    commentId: objectIdSchema,
  })
  .strict();

export const createPostCommentSchema = z
  .object({
    body: z
      .string()
      .trim()
      .min(1, 'Write a comment before posting.')
      .max(1000, 'Comments must be at most 1000 characters.'),
  })
  .strict();

export type CreatePostInput = z.infer<typeof createPostSchema>;
export type PostListQuery = z.infer<typeof postListQuerySchema>;
