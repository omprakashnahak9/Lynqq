import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export interface IWithdrawalRequest {
  _id: Types.ObjectId;
  mentorId: Types.ObjectId;
  amountPaise: number;
  methodLabel: string;
  /** Snapshot of the payout destination at request time (admin payout needs). */
  payoutKind: 'bank' | 'card' | 'wallet' | null;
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
  status: WithdrawalStatus;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
  /** RazorpayX transfer id once payout is initiated (real or simulated). */
  payoutTransferId: string | null;
  /** True when the transfer is simulated (RazorpayX not activated yet). */
  payoutSimulated: boolean;
  payoutProcessedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const withdrawalRequestSchema = new Schema<IWithdrawalRequest>(
  {
    mentorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    amountPaise: { type: Number, required: true, min: 100, max: 100_000_000 },
    methodLabel: { type: String, required: true, trim: true, maxlength: 80 },
    payoutKind: {
      type: String,
      enum: ['bank', 'card', 'wallet', null],
      default: null,
    },
    payoutBankName: { type: String, default: null, trim: true, maxlength: 80 },
    payoutHolderName: { type: String, default: null, trim: true, maxlength: 80 },
    payoutIfsc: { type: String, default: null, trim: true, maxlength: 20 },
    payoutAccountEnc: { type: String, default: null },
    payoutAccountLast4: { type: String, default: null, maxlength: 4 },
    payoutWalletHandleEnc: { type: String, default: null },
    payoutWalletProvider: { type: String, default: null, trim: true, maxlength: 40 },
    payoutCardBrand: { type: String, default: null, trim: true, maxlength: 20 },
    payoutCardLast4: { type: String, default: null, maxlength: 4 },
    payoutCardExpiry: { type: String, default: null, maxlength: 5 },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    payoutTransferId: { type: String, default: null, trim: true, maxlength: 80 },
    payoutSimulated: { type: Boolean, default: false },
    payoutProcessedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

export const WithdrawalRequest: Model<IWithdrawalRequest> =
  mongoose.model<IWithdrawalRequest>('WithdrawalRequest', withdrawalRequestSchema);
