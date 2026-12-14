import { Router } from 'express';
import * as walletController from '../controllers/wallet.controller.js';
import { authenticate, requireRole } from '../middleware/authenticate.js';
import { paymentLimiter } from '../middleware/rateLimiters.js';
import { validate } from '../middleware/validate.js';
import { verifyOrigin } from '../middleware/verifyOrigin.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  createWalletOrderSchema,
  spendFromWalletSchema,
  verifyWalletTopUpSchema,
} from '../validators/wallet.validators.js';
import {
  createPayoutMethodSchema,
  createWithdrawalSchema,
} from '../validators/withdrawal.validators.js';

export const walletRouter = Router();

walletRouter.get('/', authenticate, asyncHandler(walletController.get));

// Web Push subscriptions (browser-closed notifications).
walletRouter.get(
  '/push/public-key',
  authenticate,
  asyncHandler(walletController.getVapidPublicKey),
);

walletRouter.post(
  '/push/subscriptions',
  authenticate,
  verifyOrigin,
  asyncHandler(walletController.subscribePush),
);

walletRouter.delete(
  '/push/subscriptions',
  authenticate,
  verifyOrigin,
  asyncHandler(walletController.unsubscribePush),
);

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

// Mentor withdrawal requests — held from the wallet until an admin reviews.
walletRouter.post(
  '/withdrawals',
  authenticate,
  requireRole('mentor'),
  verifyOrigin,
  paymentLimiter,
  validate({ body: createWithdrawalSchema }),
  asyncHandler(walletController.createWithdrawal),
);

walletRouter.get(
  '/withdrawals/me',
  authenticate,
  requireRole('mentor'),
  asyncHandler(walletController.listWithdrawals),
);

// Payout destinations (bank/card/wallet) — secrets encrypted at rest.
walletRouter.get(
  '/payout-methods',
  authenticate,
  asyncHandler(walletController.listPayoutMethodsHandler),
);

walletRouter.post(
  '/payout-methods',
  authenticate,
  verifyOrigin,
  paymentLimiter,
  validate({ body: createPayoutMethodSchema }),
  asyncHandler(walletController.createPayoutMethodHandler),
);

walletRouter.delete(
  '/payout-methods/:id',
  authenticate,
  verifyOrigin,
  asyncHandler(walletController.deletePayoutMethodHandler),
);
