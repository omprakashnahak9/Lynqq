import { api } from './api';

export interface WalletTransactionDto {
  id: string;
  type: 'topup' | 'session' | 'refund' | 'earning';
  title: string;
  date: string;
  amount: number;
  status: 'Completed' | 'Pending';
}

export interface WalletSnapshot {
  balance: number;
  transactions: WalletTransactionDto[];
}

export interface WalletOrderIntent {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

export const fetchWallet = (): Promise<WalletSnapshot> => api.get<WalletSnapshot>('/wallet');

export const createWalletOrder = (amount: number): Promise<WalletOrderIntent> =>
  api.post<WalletOrderIntent>('/wallet/orders', { amount });

export const verifyWalletTopUp = (input: {
  orderId: string;
  paymentId: string;
  signature: string;
}): Promise<WalletSnapshot> => api.post<WalletSnapshot>('/wallet/verify', input);

export const spendFromWallet = (amount: number, title: string): Promise<WalletSnapshot> =>
  api.post<WalletSnapshot>('/wallet/spend', { amount, title });
