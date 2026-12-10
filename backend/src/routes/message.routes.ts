import { Router } from 'express';
import * as messageController from '../controllers/message.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { interactionLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  conversationIdParamsSchema,
  createConversationSchema,
  messageListQuerySchema,
  sendMessageSchema,
} from '../validators/message.validators.js';

export const messageRouter = Router();

messageRouter.use(authenticate);

messageRouter.get(
  '/',
  asyncHandler(messageController.list),
);

messageRouter.post(
  '/',
  verifyOrigin,
  interactionLimiter,
  validate({ body: createConversationSchema }),
  asyncHandler(messageController.create),
);

messageRouter.get(
  '/:id/messages',
  validate({ params: conversationIdParamsSchema, query: messageListQuerySchema }),
  asyncHandler(messageController.messages),
);

messageRouter.post(
  '/:id/messages',
  verifyOrigin,
  interactionLimiter,
  validate({ params: conversationIdParamsSchema, body: sendMessageSchema }),
  asyncHandler(messageController.send),
);

messageRouter.post(
  '/:id/read',
  verifyOrigin,
  interactionLimiter,
  validate({ params: conversationIdParamsSchema }),
  asyncHandler(messageController.markRead),
);
