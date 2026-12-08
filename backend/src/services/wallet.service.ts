import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Wallet, type IWallet, type WalletTransactionType } from '../models/Wallet.js';
import { WalletOrder } from '../models/WalletOrder.js';
import { AppError } from '../utils/AppError.js';
import { createRazorpayOrder, verifyRazorpaySignature } from './razorpay.service.js';

export interface PublicWalletTransaction {
  id: string;
  type: WalletTransactionType;
  title: string;
  date: string;
  amount: number;
  status: 'Completed' | 'Pending';
}

export interface PublicWallet {
  balance: number;
  transactions: PublicWalletTransaction[];
}

const toRupees = (paise: number): number => Math.round(paise) / 100;

function razorpayNotConfigured(): AppError {
  logger.warn('Razorpay top-up requested but RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET are not set');
  return AppError.serviceUnavailable(
    'Wallet top-ups are temporarily unavailable. Please try again later.',
  );
}

function formatDate(value: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(value);
}

export function toPublicWallet(wallet: IWallet): PublicWallet {
  const transactions = [...wallet.transactions]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map<PublicWalletTransaction>((transaction) => ({
      id: String(transaction._id ?? ''),
      type: transaction.type,
      title: transaction.title,
      date: formatDate(new Date(transaction.createdAt)),
      amount: toRupees(transaction.amountPaise),
      status: transaction.status,
    }));

  return {
    balance: toRupees(wallet.balancePaise),
    transactions,
  };
}

async function findOrCreateWallet(userId: string): Promise<IWallet> {
  const existing = await Wallet.findOne({ userId });
  if (existing) return existing;

  try {
    return await Wallet.create({ userId, balancePaise: 0, transactions: [] });
  } catch (error) {
    // Two first-time requests can race on the unique userId index.
    const wallet = await Wallet.findOne({ userId });
    if (wallet) return wallet;
    throw error;
  }
}

export async function getWallet(userId: string): Promise<PublicWallet> {
  return toPublicWallet(await findOrCreateWallet(userId));
}

export interface WalletOrderIntent {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

export async function createTopUpOrder(
  userId: string,
  amountRupees: number,
): Promise<WalletOrderIntent> {
  if (!env.razorpayConfigured) {
    throw razorpayNotConfigured();
  }

  const amountPaise = Math.round(amountRupees * 100);
  if (amountPaise < 100 || amountPaise > 10_000_000) {
    throw AppError.validation('Enter a top-up amount between Rs 1 and Rs 1,00,000.');
  }

  const rzpOrder = await createRazorpayOrder({
    amountPaise,
    receipt: `wallet_${userId}_${Date.now()}`,
    notes: { userId, purpose: 'wallet_topup' },
  });

  await WalletOrder.create({
    userId,
    orderId: rzpOrder.id,
    amountPaise: rzpOrder.amount,
    status: 'created',
  });

  return {
    orderId: rzpOrder.id,
    amount: toRupees(rzpOrder.amount),
    currency: rzpOrder.currency,
    keyId: env.RAZORPAY_KEY_ID as string,
  };
}

export interface VerifyTopUpInput {
  orderId: string;
  paymentId: string;
  signature: string;
}

/** Credits a verified Razorpay payment exactly once. */
export async function verifyTopUp(
  userId: string,
  input: VerifyTopUpInput,
): Promise<PublicWallet> {
  if (!env.razorpayConfigured) {
    throw razorpayNotConfigured();
  }

  const order = await WalletOrder.findOne({ orderId: input.orderId, userId });
  if (!order) {
    throw AppError.notFound('Wallet top-up order not found.');
  }

  if (order.status === 'failed') {
    throw AppError.conflict('This top-up order can no longer be used.');
  }

  if (order.status === 'paid') {
    if (order.paymentId && order.paymentId !== input.paymentId) {
      throw AppError.conflict('This order was already paid with a different payment.');
    }
    return getWallet(userId);
  }

  if (
    !verifyRazorpaySignature({
      orderId: input.orderId,
      paymentId: input.paymentId,
      signature: input.signature,
    })
  ) {
    throw AppError.validation('The payment signature could not be verified.');
  }

  const wallet = await findOrCreateWallet(userId);

  // A retry of the same verified payment must not credit twice.
  if (wallet.transactions.some((transaction) => transaction.reference === input.paymentId)) {
    order.status = 'paid';
    order.paymentId = input.paymentId;
    await order.save();
    return toPublicWallet(wallet);
  }

  const updated = await Wallet.findOneAndUpdate(
    {
      _id: wallet._id,
      'transactions.reference': { $ne: input.paymentId },
    },
    {
      $inc: { balancePaise: order.amountPaise },
      $push: {
        transactions: {
          type: 'topup',
          title: 'Wallet top-up via Razorpay',
          amountPaise: order.amountPaise,
          status: 'Completed',
          reference: input.paymentId,
          createdAt: new Date(),
        },
      },
    },
    { new: true },
  );

  order.status = 'paid';
  order.paymentId = input.paymentId;
  await order.save();

  if (!updated) {
    // Concurrent verification won the race and already credited this payment.
    return getWallet(userId);
  }

  return toPublicWallet(updated);
}

/** Debits a session fee. The balance guard keeps the wallet from going negative. */
export async function spendFromWallet(
  userId: string,
  amountRupees: number,
  title: string,
): Promise<PublicWallet> {
  const amountPaise = Math.round(amountRupees * 100);
  if (amountPaise < 100) {
    throw AppError.validation('Session price must be at least Rs 1.');
  }

  const wallet = await findOrCreateWallet(userId);
  if (wallet.balancePaise < amountPaise) {
    throw AppError.conflict('Insufficient wallet balance.', {
      balance: toRupees(wallet.balancePaise),
      required: toRupees(amountPaise),
      shortfall: toRupees(amountPaise - wallet.balancePaise),
    });
  }

  const updated = await Wallet.findOneAndUpdate(
    {
      _id: wallet._id,
      balancePaise: { $gte: amountPaise },
    },
    {
      $inc: { balancePaise: -amountPaise },
      $push: {
        transactions: {
          type: 'session',
          title,
          amountPaise,
          status: 'Completed',
          createdAt: new Date(),
        },
      },
    },
    { new: true },
  );

  if (!updated) {
    const fresh = await Wallet.findOne({ _id: wallet._id });
    const balance = fresh ? toRupees(fresh.balancePaise) : 0;
    throw AppError.conflict('Insufficient wallet balance.', {
      balance,
      required: toRupees(amountPaise),
      shortfall: Math.max(0, toRupees(amountPaise) - balance),
    });
  }

  return toPublicWallet(updated);
}
