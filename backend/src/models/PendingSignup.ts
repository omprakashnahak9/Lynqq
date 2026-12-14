import mongoose, { Schema, type Model } from 'mongoose';

/**
 * A signup that has not been verified yet. Nothing is written to the User
 * collection until a correct verification code is presented, so abandoning the
 * flow never leaves an unverified account behind. Records expire automatically
 * via the TTL index on `expiresAt`.
 */
export interface IPendingSignup {
  name: string;
  email: string;
  passwordHash: string;
  phoneE164: string | null;
  phoneCountry: string | null;
  role: 'user' | 'mentor';
  codeHash: string;
  codeSalt: string;
  attempts: number;
  codeExpiresAt: Date;
  lastSentAt: Date | null;
  requestedByIp: string | null;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const pendingSignupSchema = new Schema<IPendingSignup>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      index: true,
    },
    passwordHash: { type: String, required: true },
    phoneE164: { type: String, default: null, trim: true, maxlength: 20 },
    phoneCountry: { type: String, default: null, trim: true, maxlength: 2 },
    role: {
      type: String,
      enum: ['user', 'mentor'],
      default: 'user',
      required: true,
    },
    codeHash: { type: String, required: true },
    codeSalt: { type: String, required: true },
    attempts: { type: Number, default: 0, min: 0 },
    codeExpiresAt: { type: Date, required: true },
    lastSentAt: { type: Date, default: null },
    requestedByIp: { type: String, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true, versionKey: false },
);

// Abandoned signups disappear on their own instead of lingering forever.
pendingSignupSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PendingSignup: Model<IPendingSignup> = mongoose.model<IPendingSignup>(
  'PendingSignup',
  pendingSignupSchema,
);
