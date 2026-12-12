import mongoose, { Schema, type Model, type Types } from 'mongoose';

/**
 * A user follows a mentor. One row per (follower, mentor) pair; the row count
 * per mentor is the public followers number shown on mentor profiles.
 */
export interface IFollow {
  _id: Types.ObjectId;
  followerId: Types.ObjectId;
  mentorId: Types.ObjectId;
  createdAt: Date;
}

const followSchema = new Schema<IFollow>(
  {
    followerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    mentorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

followSchema.index({ followerId: 1, mentorId: 1 }, { unique: true });

export const Follow: Model<IFollow> =
  mongoose.models.Follow ?? mongoose.model<IFollow>('Follow', followSchema);
