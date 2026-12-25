import { PayoutMethod, type IPayoutMethod, type PayoutMethodKind } from '../models/PayoutMethod.js';
import { decryptSecret, encryptSecret } from './secretBox.service.js';
import { AppError } from '../utils/AppError.js';

export interface PublicPayoutMethod {
  id: string;
  kind: PayoutMethodKind;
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

/** Masked view safe for the mentor's own UI (secrets never leave the server). */
export function toPublicPayoutMethod(doc: IPayoutMethod): PublicPayoutMethod {
  return {
    id: String(doc._id),
    kind: doc.kind,
    label: doc.label,
    bankName: doc.bankName,
    holderName: doc.holderName,
    ifsc: doc.ifsc,
    accountLast4: doc.accountLast4,
    walletProvider: doc.walletProvider,
    cardBrand: doc.cardBrand,
    cardLast4: doc.cardLast4,
    cardExpiry: doc.cardExpiry,
    createdAt: new Date(doc.createdAt).toISOString(),
  };
}

export interface CreatePayoutMethodInput {
  kind: PayoutMethodKind;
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

function digitsOnly(value: string | undefined): string {
  return (value ?? '').replace(/\D/g, '');
}

export async function createPayoutMethod(
  userId: string,
  input: CreatePayoutMethodInput,
): Promise<PublicPayoutMethod> {
  const base = { userId, kind: input.kind };

  if (input.kind === 'bank') {
    const account = digitsOnly(input.accountNumber);
    if (!input.holderName?.trim() || !input.bankName?.trim()) {
      throw AppError.validation('Enter the account holder and bank name.');
    }
    if ((input.ifsc ?? '').trim().length < 6) {
      throw AppError.validation('Enter a valid IFSC or routing number (at least 6 characters).');
    }
    if (account.length < 4) {
      throw AppError.validation('Enter an account number (at least 4 digits).');
    }
    const last4 = account.slice(-4);
    const doc = await PayoutMethod.create({
      ...base,
      bankName: input.bankName.trim(),
      holderName: input.holderName.trim(),
      ifsc: input.ifsc!.trim().toUpperCase(),
      accountNumberEnc: encryptSecret(account),
      accountLast4: last4,
      label: `${input.bankName.trim()} •••• ${last4}`,
    });
    return toPublicPayoutMethod(doc);
  }

  if (input.kind === 'card') {
    const card = digitsOnly(input.cardNumber);
    if (card.length < 12) {
      throw AppError.validation('Enter a valid debit card number.');
    }
    if (!/^\d{2}\/\d{2}$/.test((input.cardExpiry ?? '').trim())) {
      throw AppError.validation('Enter card expiry in MM/YY format.');
    }
    const last4 = card.slice(-4);
    const brand = (input.cardBrand ?? 'Debit Card').trim() || 'Debit Card';
    const doc = await PayoutMethod.create({
      ...base,
      cardBrand: brand,
      cardLast4: last4,
      cardExpiry: input.cardExpiry!.trim(),
      label: `${brand} •••• ${last4}`,
    });
    return toPublicPayoutMethod(doc);
  }

  const handle = (input.walletHandle ?? '').trim();
  if (!handle) {
    throw AppError.validation(`Enter your ${input.walletProvider ?? 'wallet'} payout email or handle.`);
  }
  const provider = (input.walletProvider ?? 'Wallet').trim() || 'Wallet';
  const doc = await PayoutMethod.create({
    ...base,
    walletProvider: provider,
    walletHandleEnc: encryptSecret(handle),
    // Display name only (no handle): mentors identify it as their UPI
    // method; the full UPI ID stays encrypted for the admin withdrawal
    // review. Non-UPI legacy providers keep their provider name.
    label: provider === 'UPI' ? 'UPI' : provider,
  });
  return toPublicPayoutMethod(doc);
}

export async function listPayoutMethods(userId: string): Promise<PublicPayoutMethod[]> {
  const docs = await PayoutMethod.find({ userId }).sort({ createdAt: -1 }).lean();
  return docs.map(toPublicPayoutMethod);
}

export async function deletePayoutMethod(userId: string, methodId: string): Promise<void> {
  const result = await PayoutMethod.deleteOne({ _id: methodId, userId });
  if (result.deletedCount === 0) throw AppError.notFound('Payout method not found.');
}

/** Full payout destination for admin payout execution (decrypted server-side). */
export interface PayoutDestinationDetails {
  kind: PayoutMethodKind | null;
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

export function decryptPayoutSnapshot(doc: {
  payoutKind: PayoutMethodKind | null;
  payoutBankName: string | null;
  payoutHolderName: string | null;
  payoutIfsc: string | null;
  payoutAccountEnc: string | null;
  payoutAccountLast4: string | null;
  payoutWalletHandleEnc: string | null;
  payoutWalletProvider: string | null;
  payoutCardBrand: string | null;
  payoutCardLast4: string | null;
  payoutCardExpiry: string | null;
}): PayoutDestinationDetails {
  return {
    kind: doc.payoutKind,
    bankName: doc.payoutBankName,
    holderName: doc.payoutHolderName,
    ifsc: doc.payoutIfsc,
    accountNumber: decryptSecret(doc.payoutAccountEnc),
    accountLast4: doc.payoutAccountLast4,
    walletProvider: doc.payoutWalletProvider,
    walletHandle: decryptSecret(doc.payoutWalletHandleEnc),
    cardBrand: doc.payoutCardBrand,
    cardLast4: doc.payoutCardLast4,
    cardExpiry: doc.payoutCardExpiry,
  };
}
