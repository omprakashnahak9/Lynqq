import mongoose, { Schema, type Model, type Types } from 'mongoose';

/**
 * A member asked to be notified when a busy mentor becomes free again.
 * One row per (mentor, member) pair; rows are consumed (deleted) the moment
 * the mentor's meeting ends and the notification fires.
 */
export interface INotifyInterest {
  _id: Types.ObjectId;
  mentorId: Types.ObjectId;
  userId: Types.ObjectId;
  createdAt: Date;
}

const notifyInterestSchema = new Schema<INotifyInterest>(
  {
    mentorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

notifyInterestSchema.index({ mentorId: 1, userId: 1 }, { unique: true });

export const NotifyInterest: Model<INotifyInterest> =
  mongoose.models.NotifyInterest ??
  mongoose.model<INotifyInterest>('NotifyInterest', notifyInterestSchema);
