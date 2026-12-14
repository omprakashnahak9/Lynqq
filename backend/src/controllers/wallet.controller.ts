import type { Request, Response } from 'express';
import {
  createTopUpOrder,
  getWallet,
  spendFromWallet,
  verifyTopUp,
} from '../services/wallet.service.js';
import { sendData } from '../utils/http.js';
import {
  listOwnWithdrawals,
  requestWithdrawal,
} from '../services/withdrawal.service.js';
import {
  createPayoutMethod,
  deletePayoutMethod,
  listPayoutMethods,
  type CreatePayoutMethodInput,
} from '../services/payoutMethod.service.js';
import { sendNoContent } from '../utils/http.js';

export async function get(req: Request, res: Response): Promise<void> {
  sendData(res, await getWallet(req.auth!.userId));
}

export async function createOrder(req: Request, res: Response): Promise<void> {
  const { amount } = req.body as { amount: number };
  sendData(res, await createTopUpOrder(req.auth!.userId, amount), 201);
}

export async function verify(req: Request, res: Response): Promise<void> {
  const input = req.body as {
    orderId: string;
    paymentId: string;
    signature: string;
  };
  sendData(res, await verifyTopUp(req.auth!.userId, input));
}

export async function spend(req: Request, res: Response): Promise<void> {
  const { amount, title } = req.body as { amount: number; title: string };
  sendData(res, await spendFromWallet(req.auth!.userId, amount, title));
}

export async function createWithdrawal(req: Request, res: Response): Promise<void> {
  const { amount, methodLabel, payoutMethodId } = req.body as {
    amount: number;
    methodLabel: string;
    payoutMethodId?: string;
  };
  const withdrawal = await requestWithdrawal(req.auth!.userId, {
    amount,
    methodLabel,
    payoutMethodId,
  });
  sendData(res, { withdrawal }, 201);
}

export async function listPayoutMethodsHandler(req: Request, res: Response): Promise<void> {
  sendData(res, { payoutMethods: await listPayoutMethods(req.auth!.userId) });
}

export async function createPayoutMethodHandler(req: Request, res: Response): Promise<void> {
  const method = await createPayoutMethod(
    req.auth!.userId,
    req.body as CreatePayoutMethodInput,
  );
  sendData(res, { payoutMethod: method }, 201);
}

export async function deletePayoutMethodHandler(req: Request, res: Response): Promise<void> {
  await deletePayoutMethod(req.auth!.userId, String(req.params.id ?? ''));
  sendNoContent(res);
}

export async function listWithdrawals(req: Request, res: Response): Promise<void> {
  const withdrawals = await listOwnWithdrawals(req.auth!.userId);
  sendData(res, { withdrawals });
}
