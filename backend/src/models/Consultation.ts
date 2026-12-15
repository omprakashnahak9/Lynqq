import mongoose, { Schema, type Model, type Types } from 'mongoose';
import { logger } from '../config/logger.js';

// Merged schema: the mentor-ranking module uses expertId/userId/slot/price
// with capitalised statuses, while the booking/meeting flow uses
// memberId/mentorId/scheduledAt/pricePaise with lowercase statuses.
// Ranking-specific fields are optional so booking-flow documents (which
// never set them) still validate, and vice versa.
export type ConsultationStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Completed'
  | 'Cancelled'
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type RecordingStatus = 'none' | 'recording' | 'processing' | 'ready' | 'failed';

export type SummaryStatus = 'pending' | 'ready' | 'failed' | 'unavailable';

export interface IConsultationNote {
  /** When the agent transcribed this excerpt (server time). */
  at: Date;
  /** Verbatim (or lightly cleaned) transcript of the audio excerpt. */
  text: string;
}

export interface IConsultationRecording {
  status: RecordingStatus;
  url: string | null;
  publicId: string | null;
  storage: 'cloudinary' | 'local' | null;
  mimeType: string | null;
  sizeBytes: number;
  durationSeconds: number;
  startedAt: Date | null;
  endedAt: Date | null;
  error: string | null;
  /** Auto demo-clip pipeline state (shown as progress to the mentor). */
  demoClipStatus: 'none' | 'processing' | 'ready' | 'failed' | 'skipped';
  demoClipError: string | null;
  /**
   * Live notes the agent streams into the meeting room while it listens.
   * Bounded on write; used for the in-room overlay and as an email fallback.
   */
  notes: IConsultationNote[];
}

export interface IConsultationSummary {
  status: SummaryStatus;
  text: string | null;
  transcript: string | null;
  highlights: string[];
  actionItems: string[];
  model: string | null;
  generatedAt: Date | null;
  error: string | null;
}

export interface IConsultation {
  _id: Types.ObjectId;
  // Ranking-module fields (optional; set by ranking consultations only)
  expertId?: Types.ObjectId;
  userId?: Types.ObjectId;
  slot?: string;
  price?: number;
  isVerifiedSession: boolean;
  completedAt: Date | null;
  // Booking/meeting-flow fields
  memberId: Types.ObjectId;
  mentorId: Types.ObjectId;
  topic: string;
  /**
   * Nominal scheduling slot (minutes) used only for the join window and overlap
   * protection. Sessions are billed by actual minutes, not by this value.
   */
  durationMinutes: number;
  scheduledAt: Date;
  /** Snapshot of the mentor's per-minute rate at booking time. */
  ratePaisePerMinute: number;
  /** Legacy amount held at booking time (pre pay-per-minute bookings only). */
  pricePaise: number;
  /** Minutes actually billed for this session. */
  billedMinutes: number;
  /** Total paise debited from the member for this session. */
  chargePaise: number;
  /** Platform commission retained from the charge (30%), set at settlement. */
  commissionPaise: number;
  /** Net paise credited to the mentor wallet (charge − commission). */
  mentorEarningPaise: number;
  /** When the member actually entered the live room; billing starts here. */
  memberJoinedAt: Date | null;
  status: ConsultationStatus;
  /** Opaque room identifier. Never exposed before the booking is accepted. */
  roomId: string;
  acceptedAt: Date | null;
  declinedAt: Date | null;
  cancelledAt: Date | null;
  cancelReason: string | null;
  startedAt: Date | null;
  endedAt: Date | null;
  /** Member consented at booking to a highlight clip on the mentor profile. */
  demoClipConsent: boolean;
  recording: IConsultationRecording;
  summary: IConsultationSummary;
  createdAt: Date;
  updatedAt: Date;
}

const noteSchema = new Schema<IConsultationNote>(
  {
    at: { type: Date, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const recordingSchema = new Schema<IConsultationRecording>(
  {
    status: {
      type: String,
      enum: ['none', 'recording', 'processing', 'ready', 'failed'],
      default: 'none',
      required: true,
    },
    url: { type: String, default: null, trim: true, maxlength: 2048 },
    publicId: { type: String, default: null, trim: true, maxlength: 200 },
    storage: {
      type: String,
      enum: ['cloudinary', 'local', null],
      default: null,
    },
    mimeType: { type: String, default: null, trim: true, maxlength: 80 },
    sizeBytes: { type: Number, default: 0, min: 0 },
    durationSeconds: { type: Number, default: 0, min: 0 },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    error: { type: String, default: null, maxlength: 500 },
    demoClipStatus: {
      type: String,
      enum: ['none', 'processing', 'ready', 'failed', 'skipped'],
      default: 'none',
      required: true,
    },
    demoClipError: { type: String, default: null, maxlength: 500 },
    notes: { type: [noteSchema], default: [] },
  },
  { _id: false },
);

const summarySchema = new Schema<IConsultationSummary>(
  {
    status: {
      type: String,
      enum: ['pending', 'ready', 'failed', 'unavailable'],
      default: 'pending',
      required: true,
    },
    text: { type: String, default: null, maxlength: 20000 },
    transcript: { type: String, default: null, maxlength: 100_000 },
    highlights: { type: [String], default: [] },
    actionItems: { type: [String], default: [] },
    model: { type: String, default: null, trim: true, maxlength: 80 },
    generatedAt: { type: Date, default: null },
    error: { type: String, default: null, maxlength: 500 },
  },
  { _id: false },
);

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
      index: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    memberId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      index: true,
    },
    mentorId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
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
      default: 60,
      min: 1,
      required: true,
    },
    slot: {
      type: String,
      trim: true,
      maxlength: 100,
    },
    price: {
      type: Number,
      min: 0,
    },
    scheduledAt: { type: Date, index: true },
    ratePaisePerMinute: { type: Number, default: 0, min: 0 },
    pricePaise: { type: Number, min: 0, max: 10_000_000, default: 0 },
    billedMinutes: { type: Number, default: 0, min: 0 },
    chargePaise: { type: Number, default: 0, min: 0 },
    commissionPaise: { type: Number, default: 0, min: 0 },
    mentorEarningPaise: { type: Number, default: 0, min: 0 },
    memberJoinedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: [
        'Pending',
        'Confirmed',
        'Completed',
        'Cancelled',
        'pending',
        'accepted',
        'declined',
        'in_progress',
        'completed',
        'cancelled',
      ],
      default: 'pending',
      required: true,
      index: true,
    },
    isVerifiedSession: {
      type: Boolean,
      default: false,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    roomId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
      maxlength: 80,
    },
    acceptedAt: { type: Date, default: null },
    declinedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: null, maxlength: 300 },
    startedAt: { type: Date, default: null },
    endedAt: { type: Date, default: null },
    demoClipConsent: { type: Boolean, default: false },
    recording: { type: recordingSchema, default: () => ({}) },
    summary: { type: summarySchema, default: () => ({}) },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

const COMPLETED_STATUSES: ConsultationStatus[] = ['Completed', 'completed'];

consultationSchema.pre('save', function normalizeSessionVerification(next) {
  if (!COMPLETED_STATUSES.includes(this.status)) {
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

  if (nextStatus && !COMPLETED_STATUSES.includes(nextStatus)) {
    set.isVerifiedSession = false;
    set.completedAt = null;
  } else if (nextStatus && COMPLETED_STATUSES.includes(nextStatus)) {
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
consultationSchema.index({ memberId: 1, scheduledAt: -1 });
consultationSchema.index({ mentorId: 1, scheduledAt: -1 });
consultationSchema.index({ mentorId: 1, status: 1, scheduledAt: 1 });
consultationSchema.index({ status: 1, scheduledAt: 1 });

export const Consultation: Model<IConsultation> = mongoose.model<IConsultation>(
  'Consultation',
  consultationSchema,
);
