import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Wallet, type IWallet, type WalletTransactionType } from '../models/Wallet.js';
import { WalletOrder } from '../models/WalletOrder.js';
import { User } from '../models/User.js';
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
    // Failure notification (fire-and-forget; the validation error below is
    // the user-facing outcome). Amount comes from our own order record.
    void (async () => {
      const { sendWalletTopupFailureEmail } = await import('./mail.service.js');
      const user = await User.findById(userId).select('email').lean<{ email: string } | null>();
      if (user?.email) {
        await sendWalletTopupFailureEmail(user.email, {
          amountRupees: Math.round(order.amountPaise) / 100,
        }).catch(() => undefined);
      }
    })();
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

  // Notify the user (push + email receipt) — fire-and-forget so a mail
  // hiccup never fails an already-credited top-up.
  void (async () => {
    const { sendPushToUser } = await import('./push.service.js');
    const { sendWalletTopupEmail } = await import('./mail.service.js');
    const amountRupees = Math.round(order.amountPaise) / 100;
    const balanceRupees = Math.round(updated.balancePaise) / 100;
    await sendPushToUser(userId, {
      title: 'Money added to your wallet',
      body: `Rs ${amountRupees.toFixed(2)} added. Balance: Rs ${balanceRupees.toFixed(2)}.`,
      url: '/',
    }).catch(() => undefined);
    const user = await User.findById(userId).select('email').lean<{ email: string } | null>();
    if (user?.email) {
      await sendWalletTopupEmail(user.email, { amountRupees, balanceRupees }).catch(() => undefined);
    }
  })();

  return toPublicWallet(updated);
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: number }).code === 11000
  );
}

async function hasReference(userId: string, reference: string): Promise<boolean> {
  const existing = await Wallet.exists({ userId, 'transactions.reference': reference });
  return Boolean(existing);
}

/**
 * Debits a wallet atomically. Passing a reference makes the debit idempotent, so
 * a retried booking request can never charge the member twice.
 */
export async function debitWallet(
  userId: string,
  amountPaise: number,
  title: string,
  options: { reference?: string; type?: WalletTransactionType } = {},
): Promise<PublicWallet> {
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw AppError.validation('Session price must be at least Rs 1.');
  }

  const wallet = await findOrCreateWallet(userId);

  if (options.reference && (await hasReference(userId, options.reference))) {
    return toPublicWallet(wallet);
  }

  if (wallet.balancePaise < amountPaise) {
    throw AppError.conflict('Insufficient wallet balance.', {
      balance: toRupees(wallet.balancePaise),
      required: toRupees(amountPaise),
      shortfall: toRupees(amountPaise - wallet.balancePaise),
    });
  }

  try {
    const updated = await Wallet.findOneAndUpdate(
      {
        _id: wallet._id,
        balancePaise: { $gte: amountPaise },
        ...(options.reference
          ? { 'transactions.reference': { $ne: options.reference } }
          : {}),
      },
      {
        $inc: { balancePaise: -amountPaise },
        $push: {
          transactions: {
            type: options.type ?? 'session',
            title,
            amountPaise,
            status: 'Completed',
            ...(options.reference ? { reference: options.reference } : {}),
            createdAt: new Date(),
          },
        },
      },
      { new: true },
    );

    if (updated) return toPublicWallet(updated);
  } catch (error) {
    if (isDuplicateKey(error) && options.reference) {
      return getWallet(userId);
    }
    throw error;
  }

  const fresh = await Wallet.findOne({ _id: wallet._id });
  if (options.reference && (await hasReference(userId, options.reference))) {
    return getWallet(userId);
  }
  const balance = fresh ? toRupees(fresh.balancePaise) : 0;
  throw AppError.conflict('Insufficient wallet balance.', {
    balance,
    required: toRupees(amountPaise),
    shortfall: Math.max(0, toRupees(amountPaise) - balance),
  });
}

/**
 * Credits a wallet atomically. A reference makes the credit idempotent so a
 * retried refund or mentor earning is applied exactly once.
 */
export async function creditWallet(
  userId: string,
  amountPaise: number,
  title: string,
  options: { reference: string; type?: WalletTransactionType },
): Promise<PublicWallet> {
  if (!Number.isInteger(amountPaise) || amountPaise < 1) {
    throw AppError.validation('Credit amount must be at least 1 paisa.');
  }

  const wallet = await findOrCreateWallet(userId);
  if (await hasReference(userId, options.reference)) {
    return toPublicWallet(wallet);
  }

  try {
    const updated = await Wallet.findOneAndUpdate(
      {
        _id: wallet._id,
        'transactions.reference': { $ne: options.reference },
      },
      {
        $inc: { balancePaise: amountPaise },
        $push: {
          transactions: {
            type: options.type ?? 'refund',
            title,
            amountPaise,
            status: 'Completed',
            reference: options.reference,
            createdAt: new Date(),
          },
        },
      },
      { new: true },
    );

    if (updated) return toPublicWallet(updated);
    return getWallet(userId);
  } catch (error) {
    if (isDuplicateKey(error)) {
      return getWallet(userId);
    }
    throw error;
  }
}

/** Debits a session fee. The balance guard keeps the wallet from going negative. */
export async function spendFromWallet(
  userId: string,
  amountRupees: number,
  title: string,
): Promise<PublicWallet> {
  return debitWallet(userId, Math.round(amountRupees * 100), title, { type: 'session' });
}
