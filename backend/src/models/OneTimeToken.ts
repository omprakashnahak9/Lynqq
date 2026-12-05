import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type OneTimeTokenPurpose = 'password_reset' | 'email_verification';

export interface IOneTimeToken {
  userId: Types.ObjectId;
  tokenHash: string;
  codeSalt: string | null;
  purpose: OneTimeTokenPurpose;
  expiresAt: Date;
  usedAt: Date | null;
  attempts: number;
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
    codeSalt: { type: String, default: null },
    purpose: {
      type: String,
      enum: ['password_reset', 'email_verification'],
      required: true,
    },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
    attempts: { type: Number, default: 0, min: 0 },
    requestedByIp: { type: String, default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

oneTimeTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
oneTimeTokenSchema.index({ userId: 1, purpose: 1, createdAt: -1 });

export const OneTimeToken: Model<IOneTimeToken> = mongoose.model<IOneTimeToken>(
  'OneTimeToken',
  oneTimeTokenSchema,
);
