import { Router } from 'express';
import * as adminController from '../controllers/admin.controller.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  adminApplicationsQuerySchema,
  adminUsersQuerySchema,
  applicationDocumentParamsSchema,
  applicationIdParamsSchema,
  applicationReviewSchema,
} from '../validators/admin.validators.js';

export const adminRouter = Router();

adminRouter.use(authenticate, requireRole('admin'));

adminRouter.get('/overview', asyncHandler(adminController.overview));
adminRouter.get(
  '/users',
  validate({ query: adminUsersQuerySchema }),
  asyncHandler(adminController.users),
);
adminRouter.get(
  '/applications',
  validate({ query: adminApplicationsQuerySchema }),
  asyncHandler(adminController.applications),
);
adminRouter.get(
  '/applications/:id/documents/:documentId',
  validate({ params: applicationDocumentParamsSchema }),
  asyncHandler(adminController.applicationDocument),
);
adminRouter.patch(
  '/applications/:id',
  verifyOrigin,
  validate({ params: applicationIdParamsSchema, body: applicationReviewSchema }),
  asyncHandler(adminController.reviewApplication),
);
