import mongoose, { Schema, type Model, type Types } from 'mongoose';

/**
 * A mentor's payout destination. Bank account numbers and wallet handles are
 * stored AES-256-GCM encrypted (see secretBox.service); card methods store
 * only brand + last4 + expiry — full card numbers are NEVER stored (PCI).
 */
export type PayoutMethodKind = 'bank' | 'card' | 'wallet';

export interface IPayoutMethod {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  kind: PayoutMethodKind;
  label: string;
  bankName: string | null;
  holderName: string | null;
  ifsc: string | null;
  /** Encrypted full account number (bank) — null for card/wallet kinds. */
  accountNumberEnc: string | null;
  accountLast4: string | null;
  /** Encrypted wallet handle (wallet kind). */
  walletHandleEnc: string | null;
  walletProvider: string | null;
  cardBrand: string | null;
  cardLast4: string | null;
  cardExpiry: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const payoutMethodSchema = new Schema<IPayoutMethod>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    kind: { type: String, enum: ['bank', 'card', 'wallet'], required: true },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    bankName: { type: String, default: null, trim: true, maxlength: 80 },
    holderName: { type: String, default: null, trim: true, maxlength: 80 },
    ifsc: { type: String, default: null, trim: true, maxlength: 20 },
    accountNumberEnc: { type: String, default: null },
    accountLast4: { type: String, default: null, maxlength: 4 },
    walletHandleEnc: { type: String, default: null },
    walletProvider: { type: String, default: null, trim: true, maxlength: 40 },
    cardBrand: { type: String, default: null, trim: true, maxlength: 20 },
    cardLast4: { type: String, default: null, maxlength: 4 },
    cardExpiry: { type: String, default: null, maxlength: 5 },
  },
  { timestamps: true, versionKey: false },
);

export const PayoutMethod: Model<IPayoutMethod> =
  mongoose.models.PayoutMethod ??
  mongoose.model<IPayoutMethod>('PayoutMethod', payoutMethodSchema);
