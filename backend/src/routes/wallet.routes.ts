import { Router } from 'express';
import * as walletController from '../controllers/wallet.controller.js';
import { authenticate } from '../middleware/authenticate.js';
import { paymentLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createWalletOrderSchema,
  spendFromWalletSchema,
  verifyWalletTopUpSchema,
} from '../validators/wallet.validators.js';

export const walletRouter = Router();

walletRouter.get('/', authenticate, asyncHandler(walletController.get));

walletRouter.post(
  '/orders',
  authenticate,
  verifyOrigin,
  paymentLimiter,
  validate({ body: createWalletOrderSchema }),
  asyncHandler(walletController.createOrder),
);

walletRouter.post(
  '/verify',
  authenticate,
  verifyOrigin,
  paymentLimiter,
  validate({ body: verifyWalletTopUpSchema }),
  asyncHandler(walletController.verify),
);

walletRouter.post(
  '/spend',
  authenticate,
  verifyOrigin,
  validate({ body: spendFromWalletSchema }),
  asyncHandler(walletController.spend),
);
