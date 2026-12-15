import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import type {
  ApplicationDocumentId,
  ApplicationStatus,
} from '../models/ProfessionalApplication.js';
import {
  ProfessionalApplication,
  toPublicProfessionalApplication,
} from '../models/ProfessionalApplication.js';
import { User, toPublicUser } from '../models/User.js';
import { Consultation } from '../models/Consultation.js';
import { WithdrawalRequest } from '../models/WithdrawalRequest.js';
import { SessionFeedback } from '../models/SessionFeedback.js';
import { AppError } from '../utils/AppError.js';
import { getApplicationDocumentUrl } from './cloudinary.service.js';

export interface AdminPagination {
  page: number;
  limit: number;
}

export interface AdminApplicationsQuery extends AdminPagination {
  status?: ApplicationStatus;
}

interface MonthlyRow {
  month: number;
  signups: number;
  applications: number;
  payoutAmount: number;
  payoutCount: number;
  feedbackCount: number;
  sessionsCompleted: number;
}

async function monthlySeries(year: number): Promise<MonthlyRow[]> {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const inYear = (field: string) => ({ [field]: { $gte: start, $lt: end } });

  const [signups, applications, payouts, feedback, sessions] = await Promise.all([
    User.aggregate([
      { $match: inYear('createdAt') },
      { $group: { _id: { $month: '$createdAt' }, count: { $sum: 1 } } },
    ]),
    ProfessionalApplication.aggregate([
      { $match: inYear('submittedAt') },
      { $group: { _id: { $month: '$submittedAt' }, count: { $sum: 1 } } },
    ]),
    WithdrawalRequest.aggregate([
      { $match: inYear('createdAt') },
      {
        $group: {
          _id: { $month: '$createdAt' },
          count: { $sum: 1 },
          amountPaise: { $sum: '$amountPaise' },
        },
      },
    ]),
    SessionFeedback.aggregate([
      { $match: inYear('createdAt') },
      { $group: { _id: { $month: '$createdAt' }, count: { $sum: 1 } } },
    ]),
    Consultation.aggregate([
      { $match: { status: 'completed', ...inYear('updatedAt') } },
      {
        $group: {
          _id: { $month: '$updatedAt' },
          count: { $sum: 1 },
          revenuePaise: { $sum: '$chargePaise' },
          // Stored split when settled after commission existed; derived
          // 30% for legacy sessions that predate the stored fields.
          commissionPaise: {
            $sum: {
              $ifNull: [
                '$commissionPaise',
                { $round: [{ $multiply: ['$chargePaise', 0.3] }, 0] },
              ],
            },
          },
          mentorEarningPaise: {
            $sum: {
              $ifNull: [
                '$mentorEarningPaise',
                {
                  $subtract: [
                    '$chargePaise',
                    { $round: [{ $multiply: ['$chargePaise', 0.3] }, 0] },
                  ],
                },
              ],
            },
          },
        },
      },
    ]),
  ]);

  const byMonth = (rows: Array<{ _id: number; count: number }>) =>
    new Map(rows.map((r) => [r._id, r.count]));
  const signupMap = byMonth(signups as Array<{ _id: number; count: number }>);
  const appMap = byMonth(applications as Array<{ _id: number; count: number }>);
  const feedbackMap = byMonth(feedback as Array<{ _id: number; count: number }>);
  const sessionMap = byMonth(sessions as Array<{ _id: number; count: number }>);
  const sessionRevenueMap = new Map(
    (
      sessions as Array<{
        _id: number;
        count: number;
        revenuePaise?: number;
        commissionPaise?: number;
        mentorEarningPaise?: number;
      }>
    ).map((r) => [
      r._id,
      {
        revenue: Math.round(r.revenuePaise ?? 0) / 100,
        commission: Math.round(r.commissionPaise ?? 0) / 100,
        mentorEarnings: Math.round(r.mentorEarningPaise ?? 0) / 100,
      },
    ]),
  );
  const payoutMap = new Map(
    (payouts as Array<{ _id: number; count: number; amountPaise: number }>).map((r) => [
      r._id,
      { count: r.count, amount: Math.round(r.amountPaise) / 100 },
    ]),
  );

  return Array.from({ length: 12 }, (_, idx) => {
    const month = idx + 1;
    const payout = payoutMap.get(month) ?? { count: 0, amount: 0 };
    return {
      month,
      signups: signupMap.get(month) ?? 0,
      applications: appMap.get(month) ?? 0,
      payoutAmount: payout.amount,
      payoutCount: payout.count,
      feedbackCount: feedbackMap.get(month) ?? 0,
      sessionsCompleted: sessionMap.get(month) ?? 0,
      revenue: sessionRevenueMap.get(month)?.revenue ?? 0,
      commission: sessionRevenueMap.get(month)?.commission ?? 0,
      mentorEarnings: sessionRevenueMap.get(month)?.mentorEarnings ?? 0,
    };
  });
}

/**
 * Full platform overview from real collections (never page slices):
 * role counts, sessions + revenue, withdrawal totals, feedback health and
 * a per-month series for the requested year (charts/heatmap inputs).
 */
export async function getOverview(year: number = new Date().getFullYear()) {
  const [
    userCount,
    mentorCount,
    memberCount,
    adminCount,
    emailVerifiedCount,
    applicationCount,
    pendingApplications,
    approvedApplications,
    rejectedApplications,
    sessionRows,
    revenueRow,
    withdrawalRows,
    feedbackTotal,
    feedbackUnreviewed,
    feedbackFlagged,
    feedbackAvgRow,
    monthly,
  ] = await Promise.all([
    User.countDocuments(),
    User.countDocuments({ role: 'mentor' }),
    User.countDocuments({ role: 'user' }),
    User.countDocuments({ role: 'admin' }),
    User.countDocuments({ emailVerified: true }),
    ProfessionalApplication.countDocuments(),
    ProfessionalApplication.countDocuments({ status: 'Pending Approval' }),
    ProfessionalApplication.countDocuments({ status: 'Approved' }),
    ProfessionalApplication.countDocuments({ status: 'Rejected' }),
    Consultation.aggregate<{ _id: string; count: number }>([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Consultation.aggregate<{
      _id: null;
      totalPaise: number;
      commissionPaise: number;
      mentorEarningPaise: number;
    }>([
      { $match: { status: 'completed' } },
      {
        $group: {
          _id: null,
          totalPaise: { $sum: '$chargePaise' },
          // Stored split when settled after commission existed; derived
          // 30% for legacy sessions that predate the stored fields.
          commissionPaise: {
            $sum: {
              $ifNull: [
                '$commissionPaise',
                { $round: [{ $multiply: ['$chargePaise', 0.3] }, 0] },
              ],
            },
          },
          mentorEarningPaise: {
            $sum: {
              $ifNull: [
                '$mentorEarningPaise',
                {
                  $subtract: [
                    '$chargePaise',
                    { $round: [{ $multiply: ['$chargePaise', 0.3] }, 0] },
                  ],
                },
              ],
            },
          },
        },
      },
    ]),
    WithdrawalRequest.aggregate<{
      _id: string;
      count: number;
      amountPaise: number;
    }>([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          amountPaise: { $sum: '$amountPaise' },
        },
      },
    ]),
    SessionFeedback.countDocuments(),
    SessionFeedback.countDocuments({ reviewed: false }),
    SessionFeedback.countDocuments({ reviewed: false, rating: { $lte: 2 } }),
    SessionFeedback.aggregate<{ _id: null; avg: number }>([
      { $group: { _id: null, avg: { $avg: '$rating' } } },
    ]),
    monthlySeries(year),
  ]);

  const sessionsByStatus = Object.fromEntries(sessionRows.map((r) => [r._id, r.count]));
  const withdrawalsByStatus: Record<string, { count: number; amount: number }> = {};
  for (const row of withdrawalRows) {
    withdrawalsByStatus[row._id] = {
      count: row.count,
      amount: Math.round(row.amountPaise) / 100,
    };
  }

  return {
    userCount,
    mentorCount,
    memberCount,
    adminCount,
    emailVerifiedCount,
    applicationCount,
    applicationsByStatus: {
      pending: pendingApplications,
      approved: approvedApplications,
      rejected: rejectedApplications,
    },
    sessions: {
      total: Object.values(sessionsByStatus).reduce((s, n) => s + n, 0),
      completed: sessionsByStatus['completed'] ?? 0,
      inProgress: sessionsByStatus['in_progress'] ?? 0,
      pending: sessionsByStatus['pending'] ?? 0,
      accepted: sessionsByStatus['accepted'] ?? 0,
      cancelled: sessionsByStatus['cancelled'] ?? 0,
      declined: sessionsByStatus['declined'] ?? 0,
      revenue: Math.round(revenueRow[0]?.totalPaise ?? 0) / 100,
      commission:
        Math.round(revenueRow[0]?.commissionPaise ?? 0) / 100,
      mentorEarnings:
        Math.round(revenueRow[0]?.mentorEarningPaise ?? 0) / 100,
      commissionPercent: 30,
    },
    withdrawals: {
      pending: withdrawalsByStatus['pending'] ?? { count: 0, amount: 0 },
      approved: withdrawalsByStatus['approved'] ?? { count: 0, amount: 0 },
      rejected: withdrawalsByStatus['rejected'] ?? { count: 0, amount: 0 },
    },
    feedback: {
      total: feedbackTotal,
      unreviewed: feedbackUnreviewed,
      flagged: feedbackFlagged,
      averageRating: Math.round((feedbackAvgRow[0]?.avg ?? 0) * 10) / 10,
    },
    monthly,
    year,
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

  // Notify the applicant everywhere: web push (browser closed OK) + email.
  void (async () => {
    const { sendPushToUser } = await import('./push.service.js');
    const { sendMentorApplicationStatusEmail } = await import('./mail.service.js');
    const applicantId = String(application.userId);
    await sendPushToUser(applicantId, {
      title:
        status === 'Approved'
          ? 'You are now a LYNQQ mentor'
          : 'Mentor application update',
      body:
        status === 'Approved'
          ? `Your ${application.roleTitle} application was approved. Set your rate and go online!`
          : `Your ${application.roleTitle} application was not approved this time.`,
      url: '/',
    }).catch(() => undefined);
    const applicant = await User.findById(applicantId)
      .select('email')
      .lean<{ email: string } | null>();
    if (applicant?.email) {
      await sendMentorApplicationStatusEmail(applicant.email, {
        status,
        roleTitle: application.roleTitle,
      }).catch(() => undefined);
    }
  })();

  return toPublicProfessionalApplication(application);
}

const ADMIN_EMAIL_DOMAIN = 'lynqq.com';
const ADMIN_PREFIX_PATTERN = /^[a-z0-9][a-z0-9._-]{1,30}$/;

/**
 * Adds a new admin from an email prefix: account becomes
 * `<prefix>@lynqq.com` with a freshly generated password (returned ONCE to
 * the caller, shown by the dashboard for hand-off). If a non-admin account
 * already owns that email it is promoted instead (no password generated).
 */
export async function createAdminAccount(
  prefixRaw: string,
  createdByAdminId: string,
): Promise<{
  admin: ReturnType<typeof toPublicUser>;
  email: string;
  generatedPassword: string | null;
  promoted: boolean;
}> {
  const prefix = prefixRaw.trim().toLowerCase();
  if (!ADMIN_PREFIX_PATTERN.test(prefix)) {
    throw AppError.validation(
      'Use 2–31 characters: letters, numbers, dots, underscores or hyphens (no spaces).',
    );
  }
  const email = `${prefix}@${ADMIN_EMAIL_DOMAIN}`;

  const existing = await User.findOne({ email }).select('+passwordHash').lean();
  if (existing) {
    if (existing.role === 'admin') {
      throw AppError.conflict(`@${ADMIN_EMAIL_DOMAIN} account "${email}" is already an admin.`);
    }
    await User.updateOne(
      { _id: existing._id },
      { $set: { role: 'admin' }, $inc: { tokenVersion: 1 } },
    );
    logger.info(
      { email, promotedUserId: String(existing._id), createdByAdminId },
      'Existing account promoted to admin',
    );
    const promoted = await User.findById(existing._id).lean();
    return {
      admin: toPublicUser(promoted!),
      email,
      generatedPassword: null,
      promoted: true,
    };
  }

  const generatedPassword = randomBytes(18).toString('base64url').slice(0, 20);
  const passwordHash = await bcrypt.hash(generatedPassword, env.BCRYPT_COST);
  const displayName = prefix
    .replace(/[._-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const created = await User.create({
    name: displayName || 'LYNQQ Admin',
    email,
    passwordHash,
    provider: 'email',
    role: 'admin',
    emailVerified: true,
  });
  logger.info(
    { email, adminId: String(created._id), createdByAdminId },
    'Admin account created',
  );
  return {
    admin: toPublicUser(created),
    email,
    generatedPassword,
    promoted: false,
  };
}

/** All admin accounts for the dashboard list. */
export async function listAdmins() {
  const admins = await User.find({ role: 'admin' }).sort({ createdAt: 1 }).lean();
  return admins.map((admin) => toPublicUser(admin));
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

