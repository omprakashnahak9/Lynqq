import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type WalletOrderStatus = 'created' | 'paid' | 'failed';

/**
 * A Razorpay order created for a wallet top-up. Storing the amount server-side
 * means the credit amount always comes from our database, never the client.
 */
export interface IWalletOrder {
  userId: Types.ObjectId;
  orderId: string;
  amountPaise: number;
  status: WalletOrderStatus;
  paymentId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const walletOrderSchema = new Schema<IWalletOrder>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    orderId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
      maxlength: 120,
    },
    amountPaise: {
      type: Number,
      required: true,
      min: 100,
      max: 10_000_000,
    },
    status: {
      type: String,
      enum: ['created', 'paid', 'failed'],
      default: 'created',
      required: true,
    },
    paymentId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

export const WalletOrder: Model<IWalletOrder> = mongoose.model<IWalletOrder>(
  'WalletOrder',
  walletOrderSchema,
);
