import { Router } from 'express';
import * as mentorController from '../controllers/mentor.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const mentorRouter = Router();

mentorRouter.use(authenticate);

mentorRouter.get('/', asyncHandler(mentorController.list));

// Notify-me interests for busy mentors (registered before /:id routes).
mentorRouter.get('/notify-me', asyncHandler(mentorController.myInterests));

// Follow state (registered before /:id routes).
mentorRouter.get('/following', asyncHandler(mentorController.following));
mentorRouter.get(
  '/:id/reviews',
  asyncHandler(mentorController.reviews),
);
mentorRouter.post(
  '/:id/follow',
  verifyOrigin,
  asyncHandler(mentorController.follow),
);
mentorRouter.delete(
  '/:id/follow',
  verifyOrigin,
  asyncHandler(mentorController.unfollow),
);
mentorRouter.post(
  '/:id/notify',
  verifyOrigin,
  asyncHandler(mentorController.subscribe),
);
mentorRouter.delete(
  '/:id/notify',
  verifyOrigin,
  asyncHandler(mentorController.unsubscribe),
);
