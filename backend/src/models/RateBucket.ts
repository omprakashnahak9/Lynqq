import mongoose, { Schema, type Model } from 'mongoose';

/**
 * Fixed-window counter row for DB-backed rate limiting. One document per
 * limiter key; TTL index removes it when the window expires. Shared across
 * restarts and instances (unlike express-rate-limit's in-memory store).
 */
export interface IRateBucket {
  _id: string;
  count: number;
  windowStart: Date;
  expiresAt: Date;
}

const rateBucketSchema = new Schema<IRateBucket>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0, min: 0 },
    windowStart: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

rateBucketSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RateBucket: Model<IRateBucket> =
  mongoose.models.RateBucket ??
  mongoose.model<IRateBucket>('RateBucket', rateBucketSchema);
