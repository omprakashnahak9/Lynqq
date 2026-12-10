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
  const { amount, methodLabel } = req.body as { amount: number; methodLabel: string };
  const withdrawal = await requestWithdrawal(req.auth!.userId, { amount, methodLabel });
  sendData(res, { withdrawal }, 201);
}

export async function listWithdrawals(req: Request, res: Response): Promise<void> {
  const withdrawals = await listOwnWithdrawals(req.auth!.userId);
  sendData(res, { withdrawals });
}
