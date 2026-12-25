import { Types } from 'mongoose';
import { AppError } from '../utils/AppError.js';
import { logger } from '../config/logger.js';
import {
  WithdrawalRequest,
  type IWithdrawalRequest,
  type WithdrawalStatus,
} from '../models/WithdrawalRequest.js';
import { creditWallet, debitWallet } from './wallet.service.js';
import { env } from '../config/env.js';
import { randomUUID } from 'node:crypto';
import { PayoutMethod } from '../models/PayoutMethod.js';
import { decryptPayoutSnapshot } from './payoutMethod.service.js';

export interface PublicWithdrawal {
  id: string;
  amount: number;
  methodLabel: string;
  status: WithdrawalStatus;
  mentor: { id: string; name: string; email: string } | null;
  /** Full payout destination — populated for admin views only. */
  payoutDetails: import('./payoutMethod.service.js').PayoutDestinationDetails | null;
  createdAt: string;
  reviewedAt: string | null;
  /** Transfer reference once payout is initiated (simulated until RazorpayX). */
  payoutTransferId: string | null;
  payoutSimulated: boolean;
  payoutProcessedAt: string | null;
}

export interface WithdrawalChange {
  type: 'requested' | 'approved' | 'rejected';
  withdrawalId: string;
  mentorId: string;
  status: WithdrawalStatus;
}

type WithdrawalChangeListener = (change: WithdrawalChange) => void;
const listeners = new Set<WithdrawalChangeListener>();

/** The socket layer subscribes to push requests to admins and outcomes to mentors. */
export function onWithdrawalChanged(listener: WithdrawalChangeListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emit(change: WithdrawalChange): void {
  for (const listener of listeners) {
    try {
      listener(change);
    } catch (error) {
      logger.warn({ err: error }, 'Withdrawal change listener failed');
    }
  }
}

const toRupees = (paise: number): number => Math.round(paise) / 100;

/**
 * Legacy method labels stored before the label-format change contain the
 * US term "(ACH •••• 1234)" / "Instant Debit (...)". Normalize everywhere
 * a label is stored or shown so emails/UI never surface the old format.
 */
export function sanitizeMethodLabel(label: string): string {
  return label
    .replace(/^Instant Debit \(/i, '')
    .replace(/\s*\(ACH\s*••••\s*/i, '•••• ')
    .replace(/\)$/, '')
    .trim();
}

interface MentorRef {
  _id: unknown;
  name: string;
  email: string;
}

function toPublicWithdrawal(
  doc: IWithdrawalRequest & { mentorId: MentorRef | Types.ObjectId },
  includeDetails = false,
): PublicWithdrawal {
  const mentor =
    doc.mentorId && typeof doc.mentorId === 'object' && 'name' in (doc.mentorId as MentorRef)
      ? (doc.mentorId as MentorRef)
      : null;
  return {
    id: String(doc._id),
    amount: toRupees(doc.amountPaise),
    methodLabel: sanitizeMethodLabel(doc.methodLabel),
    status: doc.status,
    mentor: mentor
      ? { id: String(mentor._id), name: mentor.name, email: mentor.email }
      : null,
    payoutDetails: includeDetails
      ? decryptPayoutSnapshot(doc)
      : null,
    createdAt: new Date(doc.createdAt).toISOString(),
    reviewedAt: doc.reviewedAt ? new Date(doc.reviewedAt).toISOString() : null,
    payoutTransferId: doc.payoutTransferId ?? null,
    payoutSimulated: doc.payoutSimulated ?? false,
    payoutProcessedAt: doc.payoutProcessedAt
      ? new Date(doc.payoutProcessedAt).toISOString()
      : null,
  };
}

/**
 * Creates a withdrawal request and holds the funds by debiting the mentor's
 * wallet. The hold is released (refunded) only if the admin rejects it.
 */
export async function requestWithdrawal(
  mentorId: string,
  input: { amount: number; methodLabel: string; payoutMethodId?: string },
): Promise<PublicWithdrawal> {
  const amountPaise = Math.round(input.amount * 100);
  if (!Number.isInteger(amountPaise) || amountPaise < 100) {
    throw AppError.validation('Withdraw at least Rs 1.');
  }

  // Snapshot the destination at request time so the admin can pay out even
  // if the mentor later edits/removes the method. Full secrets stay encrypted.
  let snapshot: Partial<IWithdrawalRequest> = {};
  let methodLabel = sanitizeMethodLabel(input.methodLabel.trim());
  if (input.payoutMethodId) {
    const method = await PayoutMethod.findOne({ _id: input.payoutMethodId, userId: mentorId }).lean();
    if (!method) throw AppError.notFound('Payout method not found.');
    methodLabel = sanitizeMethodLabel(method.label);
    snapshot = {
      payoutKind: method.kind,
      payoutBankName: method.bankName,
      payoutHolderName: method.holderName,
      payoutIfsc: method.ifsc,
      payoutAccountEnc: method.accountNumberEnc,
      payoutAccountLast4: method.accountLast4,
      payoutWalletHandleEnc: method.walletHandleEnc,
      payoutWalletProvider: method.walletProvider,
      payoutCardBrand: method.cardBrand,
      payoutCardLast4: method.cardLast4,
      payoutCardExpiry: method.cardExpiry,
    };
  }

  const id = new Types.ObjectId();
  const doc = await WithdrawalRequest.create({
    _id: id,
    mentorId,
    amountPaise,
    methodLabel,
    ...snapshot,
    status: 'pending',
  });

  try {
    await debitWallet(mentorId, amountPaise, `Withdrawal to ${methodLabel}`, {
      reference: `withdrawal:${String(id)}:debit`,
      type: 'withdrawal',
    });
  } catch (error) {
    await WithdrawalRequest.deleteOne({ _id: id });
    throw error;
  }

  logger.info({ withdrawalId: String(id), mentorId, amountPaise }, 'Withdrawal requested');
  emit({ type: 'requested', withdrawalId: String(id), mentorId, status: 'pending' });
  return toPublicWithdrawal(doc as never);
}

export async function listOwnWithdrawals(mentorId: string): Promise<PublicWithdrawal[]> {
  const docs = await WithdrawalRequest.find({ mentorId })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  return docs.map((doc) => toPublicWithdrawal(doc as never));
}

export async function listWithdrawalsForAdmin(
  status?: WithdrawalStatus,
): Promise<PublicWithdrawal[]> {
  const query: Record<string, unknown> = status ? { status } : {};
  const docs = await WithdrawalRequest.find(query)
    .populate('mentorId', 'name email')
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  return docs.map((doc) => toPublicWithdrawal(doc as never, true));
}

/**
 * Approves (payout arranged by admin; funds stay debited) or rejects a request
 * (funds refunded to the mentor). Idempotent: re-reviewing returns the outcome.
 */
export async function reviewWithdrawal(
  adminId: string,
  withdrawalId: string,
  status: 'approved' | 'rejected',
): Promise<PublicWithdrawal> {
  const doc = await WithdrawalRequest.findById(withdrawalId).populate('mentorId', 'name email');
  if (!doc) throw AppError.notFound('Withdrawal request not found.');
  if (doc.status !== 'pending') {
    return toPublicWithdrawal(doc as never);
  }

  const mentorId = String(
    (doc.mentorId as unknown as MentorRef)?._id ?? doc.mentorId,
  );

  doc.status = status;
  doc.reviewedBy = new Types.ObjectId(adminId);
  doc.reviewedAt = new Date();
  if (status === 'approved') {
    // Payout initiation. Until RazorpayX is activated (keys configured),
    // the transfer is SIMULATED: a reference is recorded and the payout is
    // marked processed so the full approve→paid flow is exercised and
    // visible in admin — no money moves. When RazorpayX keys land, this
    // branch calls the real transfer API instead.
    if (env.razorpayxConfigured) {
      logger.warn(
        { withdrawalId },
        'RazorpayX keys configured but transfer integration not enabled yet; recording payout as pending manual processing',
      );
    } else {
      doc.payoutTransferId = `sim_${randomUUID().slice(0, 12)}`;
      doc.payoutSimulated = true;
      doc.payoutProcessedAt = new Date();
    }
  }
  await doc.save();

  if (status === 'rejected') {
    await creditWallet(mentorId, doc.amountPaise, 'Withdrawal request rejected — refund', {
      reference: `withdrawal:${withdrawalId}:refund`,
      type: 'refund',
    });
  }
  logger.info({ withdrawalId, mentorId, status, adminId }, 'Withdrawal reviewed');
  emit({ type: status, withdrawalId, mentorId, status });

  // Notify the mentor everywhere: live socket (above), web push (works with
  // browser closed), and an email receipt.
  void (async () => {
    const { sendPushToUser } = await import('./push.service.js');
    const { sendWithdrawalStatusEmail } = await import('./mail.service.js');
    const { User } = await import('../models/User.js');
    const amountRupees = Math.round(doc.amountPaise) / 100;
    await sendPushToUser(mentorId, {
      title: status === 'approved' ? 'Withdrawal approved' : 'Withdrawal rejected',
      body:
        status === 'approved'
          ? `Your Rs ${amountRupees.toFixed(2)} withdrawal is approved and being processed.`
          : `Your Rs ${amountRupees.toFixed(2)} withdrawal was rejected — amount refunded to your wallet.`,
      url: '/',
    }).catch(() => undefined);
    const mentor = await User.findById(mentorId).select('email').lean<{ email: string } | null>();
    if (mentor?.email) {
      await sendWithdrawalStatusEmail(mentor.email, {
        amountRupees,
        status,
        methodLabel: doc.methodLabel,
      }).catch(() => undefined);
    }
  })();
  return toPublicWithdrawal(doc as never);
}
