import { api } from './api';

export interface WalletTransactionDto {
  id: string;
  type: 'topup' | 'session' | 'refund' | 'earning' | 'withdrawal';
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

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export interface PayoutDestinationDetails {
  kind: 'bank' | 'card' | 'wallet' | null;
  bankName: string | null;
  holderName: string | null;
  ifsc: string | null;
  accountNumber: string | null;
  accountLast4: string | null;
  walletProvider: string | null;
  walletHandle: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  cardExpiry: string | null;
}

export interface WithdrawalRequestDto {
  id: string;
  amount: number;
  methodLabel: string;
  status: WithdrawalStatus;
  mentor: { id: string; name: string; email: string } | null;
  /** Full payout destination — populated for admin views only. */
  payoutDetails: PayoutDestinationDetails | null;
  createdAt: string;
  reviewedAt: string | null;
  /** Transfer reference after approval (simulated until RazorpayX is live). */
  payoutTransferId?: string | null;
  payoutSimulated?: boolean;
  payoutProcessedAt?: string | null;
}

/** Mentor withdrawal: funds are held server-side until an admin reviews. */
export const requestWithdrawal = (amount: number, methodLabel: string, payoutMethodId?: string) =>
  api.post<{ withdrawal: WithdrawalRequestDto }>('/wallet/withdrawals', {
    amount,
    methodLabel,
    ...(payoutMethodId ? { payoutMethodId } : {}),
  });

export interface PayoutMethodDto {
  id: string;
  kind: 'bank' | 'card' | 'wallet';
  label: string;
  bankName: string | null;
  holderName: string | null;
  ifsc: string | null;
  accountLast4: string | null;
  walletProvider: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  cardExpiry: string | null;
  createdAt: string;
}

export interface CreatePayoutMethodInput {
  kind: 'bank' | 'card' | 'wallet';
  bankName?: string;
  holderName?: string;
  ifsc?: string;
  accountNumber?: string;
  cardBrand?: string;
  cardNumber?: string;
  cardExpiry?: string;
  walletProvider?: string;
  walletHandle?: string;
}

export const fetchPayoutMethods = () =>
  api.get<{ payoutMethods: PayoutMethodDto[] }>('/wallet/payout-methods');

export const createPayoutMethod = (input: CreatePayoutMethodInput) =>
  api.post<{ payoutMethod: PayoutMethodDto }>('/wallet/payout-methods', input);

export const deletePayoutMethod = (id: string) => api.delete<void>(`/wallet/payout-methods/${id}`);

export const fetchMyWithdrawals = () =>
  api.get<{ withdrawals: WithdrawalRequestDto[] }>('/wallet/withdrawals/me');
