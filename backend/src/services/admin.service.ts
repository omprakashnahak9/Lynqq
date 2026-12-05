import type {
  ApplicationDocumentId,
  ApplicationStatus,
} from '../models/ProfessionalApplication.js';
import {
  ProfessionalApplication,
  toPublicProfessionalApplication,
} from '../models/ProfessionalApplication.js';
import { User, toPublicUser } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { getApplicationDocumentUrl } from './cloudinary.service.js';

export interface AdminPagination {
  page: number;
  limit: number;
}

export interface AdminApplicationsQuery extends AdminPagination {
  status?: ApplicationStatus;
}

export async function getOverview() {
  const [userCount, applicationCount, pendingApplications, approvedApplications, rejectedApplications] =
    await Promise.all([
      User.countDocuments(),
      ProfessionalApplication.countDocuments(),
      ProfessionalApplication.countDocuments({ status: 'Pending Approval' }),
      ProfessionalApplication.countDocuments({ status: 'Approved' }),
      ProfessionalApplication.countDocuments({ status: 'Rejected' }),
    ]);

  return {
    userCount,
    applicationCount,
    applicationsByStatus: {
      pending: pendingApplications,
      approved: approvedApplications,
      rejected: rejectedApplications,
    },
  };
}

export async function listUsers({ page, limit }: AdminPagination) {
  const [users, total] = await Promise.all([
    User.find()
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    User.countDocuments(),
  ]);

  return {
    items: users.map((user) => toPublicUser(user)),
    page,
    limit,
    total,
  };
}

export async function listApplications({ page, limit, status }: AdminApplicationsQuery) {
  const filter = status ? { status } : {};
  const [applications, total] = await Promise.all([
    ProfessionalApplication.find(filter)
      .sort({ submittedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    ProfessionalApplication.countDocuments(filter),
  ]);

  const applicantIds = applications.map((application) => application.userId);
  const applicants = await User.find({ _id: { $in: applicantIds } }).lean();
  const applicantById = new Map(applicants.map((user) => [String(user._id), toPublicUser(user)]));

  return {
    items: applications.map((application) => ({
      ...toPublicProfessionalApplication(application),
      applicant: applicantById.get(String(application.userId)) ?? null,
    })),
    page,
    limit,
    total,
  };
}

export async function reviewApplication(
  applicationId: string,
  reviewerId: string,
  status: 'Approved' | 'Rejected',
) {
  const application = await ProfessionalApplication.findOneAndUpdate(
    { _id: applicationId, status: 'Pending Approval' },
    { $set: { status, reviewedAt: new Date(), reviewedBy: reviewerId } },
    { new: true, runValidators: true },
  );

  if (!application) {
    const exists = await ProfessionalApplication.exists({ _id: applicationId });
    if (!exists) throw AppError.notFound('Professional application not found.');
    throw AppError.conflict('This application has already been reviewed.');
  }

  if (status === 'Approved') {
    try {
      const userUpdate = await User.updateOne(
        { _id: application.userId, role: { $ne: 'admin' } },
        { $set: { role: 'mentor' }, $inc: { tokenVersion: 1 } },
      );
      if (userUpdate.matchedCount === 0 && !(await User.exists({ _id: application.userId }))) {
        throw AppError.notFound('The applicant account no longer exists.');
      }
    } catch (error) {
      await ProfessionalApplication.updateOne(
        { _id: application._id, status: 'Approved' },
        { $set: { status: 'Pending Approval', reviewedAt: null, reviewedBy: null } },
      );
      throw error;
    }
  }

  return toPublicProfessionalApplication(application);
}

export async function getApplicationDocument(
  applicationId: string,
  documentId: ApplicationDocumentId,
  options: { attachment?: boolean } = {},
): Promise<{ url: string; expiresAt: Date }> {
  const application = await ProfessionalApplication.findById(applicationId).select(
    '+documents.cloudinaryPublicId +documents.cloudinaryResourceType +documents.fileFormat',
  );
  if (!application) throw AppError.notFound('Professional application not found.');

  const document = application.documents.find((item) => item.id === documentId);
  if (!document) throw AppError.notFound('Application document not found.');

  return getApplicationDocumentUrl(
    document.cloudinaryPublicId,
    document.fileFormat,
    document.cloudinaryResourceType,
    options,
  );
}

