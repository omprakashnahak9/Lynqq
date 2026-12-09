import mongoose, { Schema, type Model, type Types } from 'mongoose';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { Consultation } from './Consultation.js';
import { Expert } from './Expert.js';

export interface IReview {
  expertId: Types.ObjectId;
  userId: Types.ObjectId;
  consultationId: Types.ObjectId;
  rating: number;
  satisfactionRating: number;
  text: string;
  isVerified: boolean;
  createdAt: Date;
  updatedAt: Date;
}

type RankingSyncListener = (expertId: string) => Promise<void>;
let onReviewChanged: RankingSyncListener | null = null;

export function registerReviewRankingSync(listener: RankingSyncListener): void {
  onReviewChanged = listener;
}

const reviewSchema = new Schema<IReview>(
  {
    expertId: {
      type: Schema.Types.ObjectId,
      ref: 'Expert',
      required: true,
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    consultationId: {
      type: Schema.Types.ObjectId,
      ref: 'Consultation',
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    satisfactionRating: {
      type: Number,
      min: 1,
      max: 5,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 2000,
    },
    isVerified: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

reviewSchema.pre('validate', function syncSatisfactionRating(next) {
  if (this.satisfactionRating === undefined || this.satisfactionRating === null) {
    this.satisfactionRating = this.rating;
  }
  next();
});

reviewSchema.pre('save', async function verifyReviewAuthenticity() {
  const [expert, consultation] = await Promise.all([
    Expert.findById(this.expertId).select('userId').lean(),
    Consultation.findById(this.consultationId).select('expertId userId status isVerifiedSession').lean(),
  ]);

  if (!expert) {
    throw AppError.notFound('Mentor profile not found for this review.');
  }

  if (String(expert.userId) === String(this.userId)) {
    throw AppError.forbidden('Mentors cannot review themselves.');
  }

  if (!consultation) {
    throw AppError.badRequest('A verified completed consultation is required to submit a review.');
  }

  if (
    String(consultation.expertId) !== String(this.expertId) ||
    String(consultation.userId) !== String(this.userId)
  ) {
    throw AppError.forbidden('You can only review a consultation you attended with this mentor.');
  }

  if (consultation.status !== 'Completed' || !consultation.isVerifiedSession) {
    throw AppError.badRequest('Only verified completed consultations can be reviewed.');
  }
});

async function notifyRankingSync(expertId: Types.ObjectId | undefined): Promise<void> {
  if (!expertId || !onReviewChanged) return;
  try {
    await onReviewChanged(String(expertId));
  } catch (error) {
    logger.warn({ err: error, expertId: String(expertId) }, 'Ranking sync after review change failed');
  }
}

reviewSchema.post('save', async function handleReviewSaved(doc) {
  await notifyRankingSync(doc.expertId);
});

reviewSchema.post('findOneAndUpdate', async function handleReviewUpdated(doc) {
  if (doc) {
    await notifyRankingSync(doc.expertId);
  }
});

reviewSchema.post('findOneAndDelete', async function handleReviewDeleted(doc) {
  if (doc) {
    await notifyRankingSync(doc.expertId);
  }
});

// One verified review per student per mentor, and one review per consultation.
reviewSchema.index({ expertId: 1, userId: 1 }, { unique: true });
reviewSchema.index({ consultationId: 1 }, { unique: true });
reviewSchema.index({ expertId: 1, isVerified: 1, createdAt: -1 });

export const Review: Model<IReview> = mongoose.model<IReview>('Review', reviewSchema);
