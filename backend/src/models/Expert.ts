import mongoose, { Schema, type Model, type Types } from 'mongoose';
import {
  RANKING_CATEGORIES,
  type RankingCategory,
  type RankingStatus,
} from '../config/ranking.js';

export interface IExpert {
  userId: Types.ObjectId;
  role: string;
  company: string | null;
  sector: RankingCategory;
  verified: boolean;
  availableNow: boolean;
  ratePerHour: number;
  bio: string | null;
  expertise: string[];
  availableSlots: string[];
  rankingScore: number;
  overallRank: number | null;
  categoryRank: number | null;
  averageRating: number;
  totalVerifiedReviews: number;
  completedSessions: number;
  bookingSuccessRate: number;
  studentSatisfactionScore: number;
  rankingCategory: RankingCategory;
  isRankingEligible: boolean;
  rankingStatus: RankingStatus;
  rankingCalculatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const expertSchema = new Schema<IExpert>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    role: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 120,
    },
    company: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    sector: {
      type: String,
      enum: RANKING_CATEGORIES,
      required: true,
      index: true,
    },
    verified: {
      type: Boolean,
      default: false,
      index: true,
    },
    availableNow: {
      type: Boolean,
      default: true,
    },
    ratePerHour: {
      type: Number,
      required: true,
      min: 0,
      max: 100_000,
    },
    bio: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2000,
    },
    expertise: {
      type: [String],
      default: [],
      validate: {
        validator: (values: string[]) => values.length <= 20,
        message: 'Select at most 20 expertise areas.',
      },
    },
    availableSlots: {
      type: [String],
      default: [],
      validate: {
        validator: (values: string[]) => values.length <= 30,
        message: 'Provide at most 30 availability slots.',
      },
    },
    rankingScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    overallRank: {
      type: Number,
      default: null,
      min: 1,
    },
    categoryRank: {
      type: Number,
      default: null,
      min: 1,
    },
    averageRating: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
    },
    totalVerifiedReviews: {
      type: Number,
      default: 0,
      min: 0,
    },
    completedSessions: {
      type: Number,
      default: 0,
      min: 0,
    },
    bookingSuccessRate: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    studentSatisfactionScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    rankingCategory: {
      type: String,
      enum: RANKING_CATEGORIES,
      required: true,
    },
    isRankingEligible: {
      type: Boolean,
      default: false,
    },
    rankingStatus: {
      type: String,
      enum: ['unranked', 'provisional', 'ranked'],
      default: 'unranked',
    },
    rankingCalculatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

expertSchema.pre('validate', function syncRankingCategory(next) {
  if (!this.rankingCategory && this.sector) {
    this.rankingCategory = this.sector;
  }
  next();
});

expertSchema.index({
  isRankingEligible: 1,
  rankingScore: -1,
  averageRating: -1,
  completedSessions: -1,
  totalVerifiedReviews: -1,
  bookingSuccessRate: -1,
  studentSatisfactionScore: -1,
  createdAt: 1,
  _id: 1,
});
expertSchema.index({
  rankingCategory: 1,
  isRankingEligible: 1,
  rankingScore: -1,
  averageRating: -1,
  completedSessions: -1,
  totalVerifiedReviews: -1,
  createdAt: 1,
  _id: 1,
});
expertSchema.index({ overallRank: 1 }, { sparse: true });
expertSchema.index({ sector: 1, verified: 1 });

export const Expert: Model<IExpert> = mongoose.model<IExpert>('Expert', expertSchema);
