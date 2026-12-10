import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type WithdrawalStatus = 'pending' | 'approved' | 'rejected';

export interface IWithdrawalRequest {
  _id: Types.ObjectId;
  mentorId: Types.ObjectId;
  amountPaise: number;
  methodLabel: string;
  status: WithdrawalStatus;
  reviewedBy: Types.ObjectId | null;
  reviewedAt: Date | null;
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
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

export const WithdrawalRequest: Model<IWithdrawalRequest> =
  mongoose.model<IWithdrawalRequest>('WithdrawalRequest', withdrawalRequestSchema);
