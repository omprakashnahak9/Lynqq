import {
  ProfessionalApplication,
  type ApplicationDocumentId,
  type IApplicationDocument,
  type PublicProfessionalApplication,
  toPublicProfessionalApplication,
} from '../models/ProfessionalApplication.js';
import { AppError } from '../utils/AppError.js';
import { deleteApplicationDocument, uploadApplicationDocument } from './cloudinary.service.js';
import {
  hourlyFromPerMinute,
  perMinuteFromHourly,
  effectivePerMinutePaise,
} from '../utils/pricing.js';
import type { ProfessionalApplicationInput } from '../validators/application.validators.js';
import { detectImageType, detectPdf } from '../utils/fileSignature.js';
import { User } from '../models/User.js';
import { sendApplicationReceivedEmail } from './mail.service.js';
import { logger } from '../config/logger.js';

export interface ApplicationFile {
  buffer: Buffer;
  originalname: string;
  size: number;
  mimetype: string;
}

export type ApplicationFiles = Partial<Record<ApplicationDocumentId, ApplicationFile>>;

const DOCUMENTS: Record<ApplicationDocumentId, { label: string; required: boolean }> = {
  gov_id: { label: 'Government-Issued ID', required: true },
  role_proof: { label: 'Proof of Role or Experience', required: true },
  certifications: { label: 'Portfolio or Certifications', required: false },
};

const MIME_FORMATS: Record<string, IApplicationDocument['fileFormat']> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function readableFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function safeFileName(originalName: string): string {
  const fileName = originalName
    .replace(/[\\/]/g, '/')
    .split('/')
    .pop()
    ?.replace(/[\u0000-\u001f]/g, '')
    .trim()
    .slice(0, 255);
  return fileName || 'application-document';
}

export async function submitApplication(
  userId: string,
  input: ProfessionalApplicationInput,
  files: ApplicationFiles,
): Promise<PublicProfessionalApplication> {
  if (!files.gov_id || !files.role_proof) {
    throw AppError.validation('Upload your government ID and proof of role before submitting.');
  }
  if (Object.values(files).some((file) => file?.size === 0)) {
    throw AppError.validation('Application documents cannot be empty files.');
  }

  if (await ProfessionalApplication.exists({ userId })) {
    throw AppError.conflict('You already have an application under review.');
  }

  const documents = await Promise.all(
    (Object.keys(DOCUMENTS) as ApplicationDocumentId[])
      .filter((id) => files[id])
      .map(async (id): Promise<IApplicationDocument> => {
        const file = files[id]!;
        const fileName = safeFileName(file.originalname);
        const uploaded = await uploadApplicationDocument(userId, id, {
          ...file,
          originalname: fileName,
        });
        return {
          id,
          label: DOCUMENTS[id].label,
          required: DOCUMENTS[id].required,
          fileName,
          fileSize: readableFileSize(file.size),
          cloudinaryUrl: uploaded.url,
          cloudinaryPublicId: uploaded.publicId,
          cloudinaryResourceType: uploaded.resourceType,
          // Format from sniffed content, never the declared MIME type.
          // Sniffed 'jpeg'/'heic' both persist as 'jpg' (the stored enum;
          // Cloudinary converts HEIC to a web-friendly format on delivery).
          fileFormat: detectPdf(file.buffer)
            ? 'pdf'
            : detectImageType(file.buffer) === 'png'
              ? 'png'
              : detectImageType(file.buffer) === 'webp'
                ? 'webp'
                : 'jpg',
        };
      }),
  );

  const company = input.company.trim();
  const perMinuteRatePaise =
    input.perMinuteRatePaise ??
    perMinuteFromHourly(input.hourlyRate ?? 0);
  if (perMinuteRatePaise < 100) {
    throw AppError.validation('Set a per-minute charge of at least Rs 1.');
  }
  const application = await ProfessionalApplication.create({
    userId,
    ...input,
    company,
    perMinuteRatePaise,
    hourlyRate: hourlyFromPerMinute(perMinuteRatePaise),
    headlineRole: company ? `${input.roleTitle} · ${company}` : input.roleTitle,
    documents,
    status: 'Pending Approval',
    submittedAt: new Date(),
  });

  // Application-received email (fire-and-forget — never fail a submission
  // because mail is down).
  void (async () => {
    const user = await User.findById(userId).select('email').lean<{ email: string } | null>();
    if (user?.email) {
      await sendApplicationReceivedEmail(user.email, { roleTitle: input.roleTitle }).catch(
        (error) => logger.error({ err: error, userId }, 'Application received email delivery failed'),
      );
    }
  })();

  return toPublicProfessionalApplication(application);
}

export async function getOwnApplication(
  userId: string,
): Promise<PublicProfessionalApplication | null> {
  const application = await ProfessionalApplication.findOne({ userId });
  // "No application yet" is a normal state for most accounts — return null
  // with 200 instead of a 404 the browser logs as a failed request.
  if (!application) return null;
  return toPublicProfessionalApplication(application);
}

/** Lets an existing professional update their live per-minute charge. */
/**
 * Sets the mentor's online/offline availability. Effective online status is
 * this flag combined with a live presence socket (see socket layer).
 */
export async function setMentorAvailability(
  userId: string,
  online: boolean,
): Promise<{ mentorAvailable: boolean; isOnline: boolean }> {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { mentorAvailable: online } },
    { new: true },
  ).select('socketId mentorAvailable');
  if (!user) {
    throw AppError.notFound('Account not found.');
  }
  const isOnline = online && Boolean(user.socketId);
  await User.updateOne({ _id: userId }, { $set: { isOnline } });
  return { mentorAvailable: online, isOnline };
}

export async function updateOwnRate(
  userId: string,
  input: { perMinuteRatePaise: number; availabilitySlots?: string[] },
): Promise<PublicProfessionalApplication> {
  const application = await ProfessionalApplication.findOne({ userId });
  if (!application) {
    throw AppError.notFound('You have not submitted a professional application.');
  }

  application.perMinuteRatePaise = effectivePerMinutePaise({
    perMinuteRatePaise: input.perMinuteRatePaise,
    hourlyRate: application.hourlyRate,
  });
  application.hourlyRate = hourlyFromPerMinute(application.perMinuteRatePaise);
  if (input.availabilitySlots) {
    application.availabilitySlots = input.availabilitySlots;
  }
  await application.save();
  return toPublicProfessionalApplication(application);
}

export async function withdrawApplication(userId: string): Promise<void> {
  const application = await ProfessionalApplication.findOne({ userId }).select(
    '+documents.cloudinaryPublicId +documents.cloudinaryResourceType',
  );
  if (!application) {
    throw AppError.notFound('You have not submitted a professional application.');
  }

  await Promise.all(
    application.documents.map((document) =>
      deleteApplicationDocument(document.cloudinaryPublicId, document.cloudinaryResourceType),
    ),
  );
  await ProfessionalApplication.deleteOne({ _id: application._id });
}
