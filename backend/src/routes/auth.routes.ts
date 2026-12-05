import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import {
  authLimiter,
  emailLimiter,
  loginLimiter,
  signupLimiter,
} from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  resetPasswordSchema,
  signupSchema,
  verifyEmailSchema,
} from '../validators/auth.validators.js';

export const authRouter = Router();

authRouter.post(
  '/signup',
  signupLimiter,
  verifyOrigin,
  validate({ body: signupSchema }),
  asyncHandler(authController.signup),
);

authRouter.post(
  '/login',
  loginLimiter,
  verifyOrigin,
  validate({ body: loginSchema }),
  asyncHandler(authController.login),
);

authRouter.post(
  '/refresh',
  authLimiter,
  verifyOrigin,
  validate({ body: refreshSchema }),
  asyncHandler(authController.refresh),
);

authRouter.post('/logout', verifyOrigin, asyncHandler(authController.logout));

authRouter.get('/me', authenticate, asyncHandler(authController.me));

authRouter.post(
  '/forgot-password',
  emailLimiter,
  verifyOrigin,
  validate({ body: forgotPasswordSchema }),
  asyncHandler(authController.forgotPassword),
);

authRouter.post(
  '/reset-password',
  authLimiter,
  verifyOrigin,
  validate({ body: resetPasswordSchema }),
  asyncHandler(authController.resetPassword),
);

authRouter.post(
  '/verify-email',
  emailLimiter,
  verifyOrigin,
  validate({ body: verifyEmailSchema }),
  asyncHandler(authController.verifyEmail),
);

authRouter.post(
  '/resend-verification',
  emailLimiter,
  verifyOrigin,
  validate({ body: forgotPasswordSchema }),
  asyncHandler(authController.resendVerification),
);
