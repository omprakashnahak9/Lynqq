import { Router } from 'express';
import * as rankingController from '../controllers/ranking.controller.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  categoryParamsSchema,
  categoryQuerySchema,
  leaderboardQuerySchema,
  listRankedMentorsQuerySchema,
  mentorIdParamsSchema,
  recalculateRankingBodySchema,
  topMentorsQuerySchema,
} from '../validators/ranking.validators.js';

export const rankingRouter = Router();

rankingRouter.get(
  '/mentors',
  validate({ query: listRankedMentorsQuerySchema }),
  asyncHandler(rankingController.listMentors),
);

rankingRouter.get(
  '/top',
  validate({ query: topMentorsQuerySchema }),
  asyncHandler(rankingController.getTopMentors),
);

rankingRouter.get(
  '/mentor/:id',
  validate({ params: mentorIdParamsSchema }),
  asyncHandler(rankingController.getMentorById),
);

rankingRouter.get(
  '/leaderboard',
  validate({ query: leaderboardQuerySchema }),
  asyncHandler(rankingController.getLeaderboard),
);

rankingRouter.get(
  '/categories/:category',
  validate({ params: categoryParamsSchema, query: categoryQuerySchema }),
  asyncHandler(rankingController.getByCategory),
);

// Protected admin recalculation endpoint — prevents unauthorized ranking modifications.
rankingRouter.post(
  '/recalculate',
  authenticate,
  requireRole('admin'),
  verifyOrigin,
  validate({ body: recalculateRankingBodySchema }),
  asyncHandler(rankingController.recalculate),
);
