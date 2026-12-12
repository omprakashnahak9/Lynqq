import mongoose, { Schema, type Model } from 'mongoose';
import {
  effectivePerMinutePaise,
  MAX_PER_MINUTE_PAISE,
  MIN_PER_MINUTE_PAISE,
  paiseToRupees,
} from '../utils/pricing.js';

export type ApplicationSector = 'Product & AI' | 'Venture' | 'Design' | 'Growth';
export type ApplicationDocumentId = 'gov_id' | 'role_proof' | 'certifications';
export type ApplicationStatus = 'Pending Approval' | 'Approved' | 'Rejected';

export interface IApplicationDocument {
  id: ApplicationDocumentId;
  label: string;
  required: boolean;
  fileName: string;
  fileSize: string;
  cloudinaryUrl: string;
  cloudinaryPublicId: string;
  cloudinaryResourceType: 'image' | 'raw';
  fileFormat: 'pdf' | 'jpg' | 'png' | 'webp';
}

export interface IProfessionalApplication {
  userId: mongoose.Types.ObjectId;
  roleTitle: string;
  company: string;
  headlineRole: string;
  sector: ApplicationSector;
  experienceYears: string;
  /** Legacy field kept in sync for older ranking/profile views. */
  hourlyRate: number;
  /** What the member is actually charged for every started minute. */
  perMinuteRatePaise: number;
  expertise: string[];
  availabilitySlots: string[];
  portfolioUrl: string;
  pitch: string;
  documents: IApplicationDocument[];
  status: ApplicationStatus;
  submittedAt: Date;
  reviewedAt: Date | null;
  reviewedBy: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IApplicationDocument>(
  {
    id: {
      type: String,
      enum: ['gov_id', 'role_proof', 'certifications'],
      required: true,
    },
    label: { type: String, required: true, trim: true, maxlength: 120 },
    required: { type: Boolean, required: true },
    fileName: { type: String, required: true, trim: true, maxlength: 255 },
    fileSize: { type: String, required: true, maxlength: 20 },
    cloudinaryUrl: { type: String, required: true, select: false },
    cloudinaryPublicId: { type: String, required: true, select: false },
    cloudinaryResourceType: {
      type: String,
      enum: ['image', 'raw'],
      required: true,
      select: false,
    },
    fileFormat: {
      type: String,
      enum: ['pdf', 'jpg', 'png', 'webp'],
      required: true,
      select: false,
    },
  },
  { _id: false },
);

const professionalApplicationSchema = new Schema<IProfessionalApplication>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    roleTitle: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
    company: { type: String, default: '', trim: true, maxlength: 120 },
    headlineRole: { type: String, required: true, trim: true, maxlength: 250 },
    sector: {
      type: String,
      enum: ['Product & AI', 'Venture', 'Design', 'Growth'],
      required: true,
    },
    experienceYears: {
      type: String,
      enum: ['3–5 years', '5–8 years', '8–12 years', '12+ years'],
      required: true,
    },
    hourlyRate: { type: Number, required: true, min: 1, max: 1_000_000 },
    perMinuteRatePaise: {
      type: Number,
      min: MIN_PER_MINUTE_PAISE,
      max: MAX_PER_MINUTE_PAISE,
    },
    expertise: {
      type: [String],
      required: true,
      validate: {
        validator: (values: string[]) => values.length > 0 && values.length <= 20,
        message: 'Select between 1 and 20 expertise areas.',
      },
    },
    availabilitySlots: {
      // Legacy field: instant-only product no longer collects slots.
      type: [String],
      default: [],
      validate: {
        validator: (values: string[]) => values.length <= 4,
        message: 'Select at most 4 availability windows.',
      },
    },
    portfolioUrl: { type: String, default: '', trim: true, maxlength: 2048 },
    pitch: { type: String, required: true, trim: true, minlength: 20, maxlength: 2000 },
    documents: {
      type: [documentSchema],
      required: true,
      validate: {
        validator: (values: IApplicationDocument[]) =>
          values.some((document) => document.id === 'gov_id') &&
          values.some((document) => document.id === 'role_proof') &&
          values.length <= 3,
        message: 'Government ID and proof of role documents are required.',
      },
    },
    status: {
      type: String,
      enum: ['Pending Approval', 'Approved', 'Rejected'],
      default: 'Pending Approval',
      required: true,
    },
    submittedAt: { type: Date, default: Date.now, required: true },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, versionKey: false },
);

professionalApplicationSchema.index({ userId: 1 }, { unique: true });
professionalApplicationSchema.index({ status: 1, submittedAt: -1 });

export const ProfessionalApplication: Model<IProfessionalApplication> =
  mongoose.models.ProfessionalApplication ??
  mongoose.model<IProfessionalApplication>('ProfessionalApplication', professionalApplicationSchema);

export interface PublicProfessionalApplication {
  id: string;
  roleTitle: string;
  company: string;
  headlineRole: string;
  sector: ApplicationSector;
  experienceYears: string;
  hourlyRate: number;
  perMinuteRatePaise: number;
  /** Rupees charged per started minute, with up to two decimals. */
  perMinuteRate: number;
  expertise: string[];
  availabilitySlots: string[];
  portfolioUrl: string;
  pitch: string;
  documents: Array<
    Omit<
      IApplicationDocument,
      'cloudinaryUrl' | 'cloudinaryPublicId' | 'cloudinaryResourceType' | 'fileFormat'
    >
  >;
  status: ApplicationStatus;
  submittedAt: Date;
  reviewedAt: Date | null;
}

export function toPublicProfessionalApplication(
  application: IProfessionalApplication & { _id: unknown },
): PublicProfessionalApplication {
  const perMinuteRatePaise = effectivePerMinutePaise(application);
  return {
    id: String(application._id),
    roleTitle: application.roleTitle,
    company: application.company,
    headlineRole: application.headlineRole,
    sector: application.sector,
    experienceYears: application.experienceYears,
    hourlyRate: application.hourlyRate,
    perMinuteRatePaise,
    perMinuteRate: paiseToRupees(perMinuteRatePaise),
    expertise: application.expertise,
    availabilitySlots: application.availabilitySlots,
    portfolioUrl: application.portfolioUrl,
    pitch: application.pitch,
    documents: application.documents.map(
      ({
        cloudinaryUrl: _cloudinaryUrl,
        cloudinaryPublicId: _cloudinaryPublicId,
        cloudinaryResourceType: _cloudinaryResourceType,
        fileFormat: _fileFormat,
        ...document
      }) => document,
    ),
    status: application.status,
    submittedAt: application.submittedAt,
    reviewedAt: application.reviewedAt,
  };
}
