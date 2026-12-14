import mongoose, { Schema, type Model, type Types } from 'mongoose';

/**
 * Compulsory post-session feedback from the member. One row per consultation.
 * Feeds the mentor's public star rating and the admin review queue.
 */
export interface ISessionFeedback {
  _id: Types.ObjectId;
  consultationId: Types.ObjectId;
  memberId: Types.ObjectId;
  mentorId: Types.ObjectId;
  rating: number;
  comment: string | null;
  /** Member explicitly allowed a highlight clip on the mentor's public profile. */
  demoClipConsent: boolean;
  reviewed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const sessionFeedbackSchema = new Schema<ISessionFeedback>(
  {
    consultationId: {
      type: Schema.Types.ObjectId,
      ref: 'Consultation',
      required: true,
      unique: true,
      index: true,
    },
    memberId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    mentorId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: null, maxlength: 2000 },
    demoClipConsent: { type: Boolean, default: false },
    reviewed: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, versionKey: false },
);

export const SessionFeedback: Model<ISessionFeedback> =
  mongoose.models.SessionFeedback ??
  mongoose.model<ISessionFeedback>('SessionFeedback', sessionFeedbackSchema);
