import mongoose, { Schema, type Model, type Types } from 'mongoose';
import { logger } from '../config/logger.js';

export type ConsultationStatus = 'Pending' | 'Confirmed' | 'Completed' | 'Cancelled';

export interface IConsultation {
  expertId: Types.ObjectId;
  userId: Types.ObjectId;
  topic: string;
  durationMinutes: 30 | 60;
  slot: string;
  price: number;
  status: ConsultationStatus;
  isVerifiedSession: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

type RankingSyncListener = (expertId: string) => Promise<void>;
let onConsultationChanged: RankingSyncListener | null = null;

export function registerConsultationRankingSync(listener: RankingSyncListener): void {
  onConsultationChanged = listener;
}

const consultationSchema = new Schema<IConsultation>(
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
    topic: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 200,
    },
    durationMinutes: {
      type: Number,
      enum: [30, 60],
      required: true,
    },
    slot: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['Pending', 'Confirmed', 'Completed', 'Cancelled'],
      default: 'Pending',
      required: true,
    },
    isVerifiedSession: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

consultationSchema.pre('save', function normalizeSessionVerification(next) {
  if (this.status !== 'Completed') {
    this.isVerifiedSession = false;
    this.completedAt = null;
  } else {
    if (this.isModified('status') && !this.isModified('isVerifiedSession')) {
      this.isVerifiedSession = true;
    }
    if (!this.completedAt) {
      this.completedAt = new Date();
    }
  }
  next();
});

consultationSchema.pre('findOneAndUpdate', function normalizeSessionUpdate(next) {
  const update = this.getUpdate() as Record<string, unknown> | undefined;
  if (!update) {
    next();
    return;
  }
  const set = (update.$set as Record<string, unknown> | undefined) ?? update;
  const nextStatus = set.status as ConsultationStatus | undefined;

  if (nextStatus && nextStatus !== 'Completed') {
    set.isVerifiedSession = false;
    set.completedAt = null;
  } else if (nextStatus === 'Completed') {
    if (set.isVerifiedSession === undefined) {
      set.isVerifiedSession = true;
    }
    if (set.completedAt === undefined) {
      set.completedAt = new Date();
    }
  }
  next();
});

async function notifyRankingSync(expertId: Types.ObjectId | undefined): Promise<void> {
  if (!expertId || !onConsultationChanged) return;
  try {
    await onConsultationChanged(String(expertId));
  } catch (error) {
    logger.warn({ err: error, expertId: String(expertId) }, 'Ranking sync after consultation change failed');
  }
}

consultationSchema.post('save', async function handleConsultationSaved(doc) {
  await notifyRankingSync(doc.expertId);
});

consultationSchema.post('findOneAndUpdate', async function handleConsultationUpdated(doc) {
  if (doc) {
    await notifyRankingSync(doc.expertId);
  }
});

consultationSchema.post('findOneAndDelete', async function handleConsultationDeleted(doc) {
  if (doc) {
    await notifyRankingSync(doc.expertId);
  }
});

consultationSchema.index({ expertId: 1, status: 1, isVerifiedSession: 1 });
consultationSchema.index({ userId: 1, status: 1 });
consultationSchema.index({ expertId: 1, slot: 1 });

export const Consultation: Model<IConsultation> = mongoose.model<IConsultation>(
  'Consultation',
  consultationSchema,
);
