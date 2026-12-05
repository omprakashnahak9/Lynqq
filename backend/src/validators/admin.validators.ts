import { z } from 'zod';

const pageParams = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
};

export const adminUsersQuerySchema = z.object(pageParams).strict();

export const adminApplicationsQuerySchema = z
  .object({
    ...pageParams,
    status: z.enum(['Pending Approval', 'Approved', 'Rejected']).optional(),
  })
  .strict();

export const applicationReviewSchema = z
  .object({
    status: z.enum(['Approved', 'Rejected']),
  })
  .strict();

export const applicationIdParamsSchema = z
  .object({
    id: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid application identifier.'),
  })
  .strict();

export const applicationDocumentParamsSchema = applicationIdParamsSchema.extend({
  documentId: z.enum(['gov_id', 'role_proof', 'certifications']),
});
