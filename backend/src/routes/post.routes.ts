import { Router } from 'express';
import * as postController from '../controllers/post.controller.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { postUpload } from '../middleware/postUpload.js';
import { interactionLimiter, postLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createPostCommentSchema,
  createPostSchema,
  editPostCommentSchema,
  postCommentsQuerySchema,
  postCommentParamsSchema,
  postIdParamsSchema,
  postListQuerySchema,
  sharePostSchema,
} from '../validators/post.validators.js';

export const postRouter = Router();

// Every post endpoint requires a signed-in member; only mentors and admins may publish.
postRouter.use(authenticate);

postRouter.get(
  '/',
  validate({ query: postListQuerySchema }),
  asyncHandler(postController.list),
);

postRouter.get(
  '/:id',
  validate({ params: postIdParamsSchema }),
  asyncHandler(postController.detail),
);

postRouter.post(
  '/',
  requireRole('mentor', 'admin'),
  verifyOrigin,
  postLimiter,
  postUpload.fields([
    { name: 'images', maxCount: 10 },
    { name: 'videos', maxCount: 10 },
  ]),
  validate({ body: createPostSchema }),
  asyncHandler(postController.create),
);

postRouter.delete(
  '/:id',
  verifyOrigin,
  validate({ params: postIdParamsSchema }),
  asyncHandler(postController.remove),
);

postRouter.post(
  '/:id/like',
  verifyOrigin,
  interactionLimiter,
  validate({ params: postIdParamsSchema }),
  asyncHandler(postController.like),
);

postRouter.post(
  '/:id/bookmark',
  verifyOrigin,
  interactionLimiter,
  validate({ params: postIdParamsSchema }),
  asyncHandler(postController.bookmark),
);

postRouter.post(
  '/:id/share',
  verifyOrigin,
  interactionLimiter,
  validate({ params: postIdParamsSchema, body: sharePostSchema }),
  asyncHandler(postController.share),
);

postRouter.get(
  '/:id/comments',
  validate({ params: postIdParamsSchema, query: postCommentsQuerySchema }),
  asyncHandler(postController.comments),
);

postRouter.post(
  '/:id/comments',
  verifyOrigin,
  interactionLimiter,
  validate({ params: postIdParamsSchema, body: createPostCommentSchema }),
  asyncHandler(postController.comment),
);

postRouter.patch(
  '/:id/comments/:commentId',
  verifyOrigin,
  interactionLimiter,
  validate({ params: postCommentParamsSchema, body: editPostCommentSchema }),
  asyncHandler(postController.updateComment),
);

postRouter.delete(
  '/:id/comments/:commentId',
  verifyOrigin,
  interactionLimiter,
  validate({ params: postCommentParamsSchema }),
  asyncHandler(postController.removeComment),
);
