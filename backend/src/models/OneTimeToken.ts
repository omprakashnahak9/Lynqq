import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type OneTimeTokenPurpose = 'password_reset' | 'email_verification';

export interface IOneTimeToken {
  userId: Types.ObjectId;
  tokenHash: string;
  purpose: OneTimeTokenPurpose;
  expiresAt: Date;
  usedAt: Date | null;
  requestedByIp: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const oneTimeTokenSchema = new Schema<IOneTimeToken>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    tokenHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    purpose: {
      type: String,
      enum: ['password_reset', 'email_verification'],
      required: true,
    },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    requestedByIp: { type: String, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

oneTimeTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const OneTimeToken: Model<IOneTimeToken> = mongoose.model<IOneTimeToken>(
  'OneTimeToken',
  oneTimeTokenSchema,
);
