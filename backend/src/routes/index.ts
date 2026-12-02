import { Router } from 'express';
import type { Request, Response } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { uploadLimiter } from '../middleware/rateLimiters.js';
import { avatarUpload } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { User, toPublicProfile } from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { sendData } from '../utils/http.js';
import { updateProfileSchema } from '../validators/user.validators.js';
import { authRouter } from './auth.routes.js';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);

apiRouter.get('/users/me', authenticate, asyncHandler(authController.me));
apiRouter.patch(
  '/users/me',
  authenticate,
  validate({ body: updateProfileSchema }),
  asyncHandler(authController.updateMe),
);
apiRouter.post(
  '/users/me/avatar',
  authenticate,
  verifyOrigin,
  uploadLimiter,
  avatarUpload.single('avatar'),
  asyncHandler(authController.uploadAvatar),
);

apiRouter.get(
  '/users/:id',
  asyncHandler(async (req: Request, res: Response) => {
    const user = await User.findById(req.params.id).lean();
    if (!user) {
      throw AppError.notFound('User not found.');
    }
    sendData(res, { user: toPublicProfile(user) });
  }),
);
