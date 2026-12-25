import { Router } from 'express';
import type { Request, Response } from 'express';

import * as applicationController from '../controllers/application.controller.js';
import * as authController from '../controllers/auth.controller.js';

import { applicationUpload } from '../middleware/applicationUpload.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { uploadLimiter } from '../middleware/rateLimiters.js';
import { avatarUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';

import { User, toPublicProfile } from '../models/User.js';

import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/http.js';

import { updateProfileSchema } from '../validators/user.validators.js';
import { mentorAvailabilitySchema, multipartApplicationSchema, updateApplicationRateSchema } from '../validators/application.validators.js';

import { adminRouter } from './admin.routes.js';
import { authRouter } from './auth.routes.js';
import { consultationRouter } from './consultation.routes.js';
import { mentorRouter } from './mentor.routes.js';
import { messageRouter } from './message.routes.js';
import { postRouter } from './post.routes.js';
import { walletRouter } from './wallet.routes.js';
import { rankingRouter } from './ranking.routes.js';

export const apiRouter = Router();

// Authentication
apiRouter.use('/auth', authRouter);

// Admin
apiRouter.use('/admin', adminRouter);

// Mentor
apiRouter.use('/mentors', mentorRouter);

// Posts
apiRouter.use('/posts', postRouter);

// Wallet
apiRouter.use('/wallet', walletRouter);
apiRouter.use('/consultations', consultationRouter);
apiRouter.use('/conversations', messageRouter);

// Mentor Ranking
apiRouter.use('/rankings', rankingRouter);

// Applications
apiRouter.post(
  '/applications',
  authenticate,
  verifyOrigin,
  uploadLimiter,
  applicationUpload.fields([
    { name: 'gov_id', maxCount: 1 },
    { name: 'role_proof', maxCount: 1 },
    { name: 'certifications', maxCount: 1 },
  ]),
  validate({ body: multipartApplicationSchema }),
  asyncHandler(applicationController.submit),
);

apiRouter.post(
  '/applications/resume/extract',
  authenticate,
  verifyOrigin,
  uploadLimiter,
  applicationUpload.single('resume'),
  asyncHandler(applicationController.extractResume),
);

apiRouter.get(
  '/applications/me',
  authenticate,
  asyncHandler(applicationController.getMine),
);

apiRouter.patch(
  '/applications/me',
  authenticate,
  verifyOrigin,
  validate({ body: updateApplicationRateSchema }),
  asyncHandler(applicationController.updateMine),
);

apiRouter.patch(
  '/applications/me/availability',
  authenticate,
  requireRole('mentor'),
  verifyOrigin,
  validate({ body: mentorAvailabilitySchema }),
  asyncHandler(applicationController.updateAvailability),
);

apiRouter.delete(
  '/applications/me',
  authenticate,
  verifyOrigin,
  asyncHandler(applicationController.withdraw),
);

// User Profile
apiRouter.get(
  '/users/me',
  authenticate,
  asyncHandler(authController.me),
);

apiRouter.patch(
  '/users/me',
  authenticate,
  validate({ body: updateProfileSchema }),
  asyncHandler(authController.updateMe),
);

// User Avatar
apiRouter.post(
  '/users/me/avatar',
  authenticate,
  verifyOrigin,
  uploadLimiter,
  avatarUpload.single('avatar'),
  asyncHandler(authController.uploadAvatar),
);

// Public User Profile
apiRouter.get(
  '/users/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.params.id).lean();

    if (!user) {
      throw AppError.notFound('User not found.');
    }

    sendData(res, {
      user: toPublicProfile(user),
    });
  }),
);