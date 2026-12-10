import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type WalletTransactionType = 'topup' | 'session' | 'refund' | 'earning' | 'withdrawal';
export type WalletTransactionStatus = 'Completed' | 'Pending';

export interface IWalletTransaction {
  _id?: Types.ObjectId;
  type: WalletTransactionType;
  title: string;
  amountPaise: number;
  status: WalletTransactionStatus;
  /** Razorpay payment id for top-ups. Unique so a payment can only credit once. */
  reference?: string;
  createdAt: Date;
}

export interface IWallet {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  balancePaise: number;
  transactions: IWalletTransaction[];
  createdAt: Date;
  updatedAt: Date;
}

const walletTransactionSchema = new Schema<IWalletTransaction>(
  {
    type: {
      type: String,
      enum: ['topup', 'session', 'refund', 'earning', 'withdrawal'],
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      max: 10_000_000,
    },
    status: {
      type: String,
      enum: ['Completed', 'Pending'],
      default: 'Completed',
      required: true,
    },
    reference: {
      type: String,
      trim: true,
      maxlength: 120,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    versionKey: false,
    _id: true,
  },
);

// Sparse keeps legacy transactions without a reference out of the index while
// guaranteeing a Razorpay payment, booking debit, refund or mentor earning can
// only ever be applied to one wallet.
walletTransactionSchema.index({ reference: 1 }, { unique: true, sparse: true });

const walletSchema = new Schema<IWallet>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    balancePaise: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    transactions: {
      type: [walletTransactionSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export const Wallet: Model<IWallet> = mongoose.model<IWallet>('Wallet', walletSchema);
