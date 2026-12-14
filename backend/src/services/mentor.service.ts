import { Follow } from '../models/Follow.js';
import { Post } from '../models/Post.js';
import {
  ProfessionalApplication,
  type ApplicationSector,
} from '../models/ProfessionalApplication.js';
import { User } from '../models/User.js';
import { Consultation } from '../models/Consultation.js';
import { effectivePerMinutePaise, paiseToRupees } from '../utils/pricing.js';

const SECTORS: ApplicationSector[] = ['Product & AI', 'Venture', 'Design', 'Growth'];

interface MentorUserSource {
  _id: unknown;
  name: string;
  title: string | null;
  company: string | null;
  bio: string | null;
  avatarUrl: string | null;
  industries?: string[];
  isOnline?: boolean;
  mentorAvailable?: boolean;
  createdAt?: Date;
}

interface MentorApplicationSource {
  userId: unknown;
  status?: string;
  roleTitle: string;
  company: string;
  headlineRole: string;
  sector: ApplicationSector;
  experienceYears: string;
  hourlyRate: number;
  perMinuteRatePaise?: number;
  expertise: string[];
  availabilitySlots: string[];
}

export interface PublicMentor {
  id: string;
  name: string;
  roleTitle: string;
  headlineRole: string;
  sector: ApplicationSector;
  company: string;
  bio: string | null;
  avatarUrl: string | null;
  hourlyRate: number;
  perMinuteRatePaise: number;
  /** Rupees charged per started minute. */
  perMinuteRate: number;
  expertise: string[];
  availabilitySlots: string[];
  experienceYears: string | null;
  verified: boolean;
  postCount: number;
  /** Real followers count (Follow rows). */
  followersCount: number;
  /** Completed consultations with this mentor. */
  sessionsCompleted: number;
  /** Average star rating from compulsory post-session feedback (0 when none). */
  averageRating: number;
  ratingsCount: number;
  joinedAt: Date | null;
  isOnline: boolean;
  /** True while the mentor has a live (in_progress) meeting. */
  isInMeeting: boolean;
}

function resolveSector(user: MentorUserSource, application: MentorApplicationSource | undefined) {
  if (application) return application.sector;
  const industry = user.industries?.find((value) =>
    SECTORS.includes(value as ApplicationSector),
  );
  return (industry as ApplicationSector | undefined) ?? 'Product & AI';
}

/**
 * Directory of real mentor accounts. Approved professional applications hold the
 * public mentor profile fields; users promoted to the mentor role are always
 * included even if their application record was removed.
 */
export async function listMentors(): Promise<PublicMentor[]> {
  const [users, applications] = await Promise.all([
    User.find({ role: 'mentor' })
      .select('name title company bio avatarUrl industries isOnline mentorAvailable createdAt')
      .sort({ createdAt: -1 })
      .lean<MentorUserSource[]>(),
    ProfessionalApplication.find({ status: 'Approved' })
      .select(
        'userId status roleTitle company headlineRole sector experienceYears hourlyRate perMinuteRatePaise expertise availabilitySlots',
      )
      .lean<MentorApplicationSource[]>(),
  ]);

  if (users.length === 0) return [];

  const userIds = users.map((user) => user._id);
  const applicationsByUser = new Map(
    applications.map((application) => [String(application.userId), application]),
  );

  const busyRows = await Consultation.find({
    mentorId: { $in: userIds },
    status: 'in_progress',
  })
    .select('mentorId')
    .lean<{ mentorId: unknown }[]>();
  const busyMentorIds = new Set(busyRows.map((row) => String(row.mentorId)));

  const postCounts = await Post.aggregate<{ _id: unknown; count: number }>([
    { $match: { author: { $in: userIds }, videoPlacement: { $ne: 'profile' } } },
    { $group: { _id: '$author', count: { $sum: 1 } } },
  ]);
  const postCountByUser = new Map(
    postCounts.map((entry) => [String(entry._id), entry.count]),
  );

  const [sessionCounts, followerCounts] = await Promise.all([
    Consultation.aggregate<{ _id: unknown; count: number }>([
      { $match: { mentorId: { $in: userIds }, status: 'completed' } },
      { $group: { _id: '$mentorId', count: { $sum: 1 } } },
    ]),
    Follow.aggregate<{ _id: unknown; count: number }>([
      { $match: { mentorId: { $in: userIds } } },
      { $group: { _id: '$mentorId', count: { $sum: 1 } } },
    ]),
  ]);
  const sessionsByUser = new Map(sessionCounts.map((e) => [String(e._id), e.count]));
  const followersByUser = new Map(followerCounts.map((e) => [String(e._id), e.count]));

  const { mentorRatingStats } = await import('./feedback.service.js');
  const ratingStats = await mentorRatingStats(userIds);

  return users
    .map((user): PublicMentor | null => {
      const application = applicationsByUser.get(String(user._id));
      // SECURITY: only admin-approved applicants appear in the public
      // directory. Accounts that obtained role=mentor any other way (legacy
      // self-selected signup) are excluded until an application is approved.
      if (!application) return null;
      const name = user.name.trim() || 'LYNQQ Mentor';
      const perMinuteRatePaise = application
        ? effectivePerMinutePaise(application)
        : 0;
      return {
        id: String(user._id),
        name,
        roleTitle: application?.roleTitle || user.title || 'Mentor',
        headlineRole:
          application?.headlineRole || application?.roleTitle || user.title || 'Mentor on LYNQQ',
        sector: resolveSector(user, application),
        company: application?.company || user.company || 'Independent',
        bio: user.bio ?? null,
        avatarUrl: user.avatarUrl ?? null,
        hourlyRate: application?.hourlyRate ?? 0,
        perMinuteRatePaise,
        perMinuteRate: paiseToRupees(perMinuteRatePaise),
        expertise: application?.expertise ?? [],
        availabilitySlots: application?.availabilitySlots ?? [],
        experienceYears: application?.experienceYears ?? null,
        verified: application.status === 'Approved',
        postCount: postCountByUser.get(String(user._id)) ?? 0,
        followersCount: followersByUser.get(String(user._id)) ?? 0,
        sessionsCompleted: sessionsByUser.get(String(user._id)) ?? 0,
        averageRating: ratingStats.get(String(user._id))?.averageRating ?? 0,
        ratingsCount: ratingStats.get(String(user._id))?.ratingsCount ?? 0,
        joinedAt: user.createdAt ?? null,
        isOnline: (user.isOnline ?? false) && user.mentorAvailable !== false,
        isInMeeting: busyMentorIds.has(String(user._id)),
      };
    })
    .filter((mentor): mentor is PublicMentor => mentor !== null)
    .sort((a, b) => b.postCount - a.postCount || a.name.localeCompare(b.name));
}

/** Follow a mentor (idempotent). Mentors can be followed by any signed-in user. */
export async function followMentor(followerId: string, mentorId: string): Promise<void> {
  if (followerId === mentorId) return;
  const mentor = await User.exists({ _id: mentorId, role: 'mentor' });
  if (!mentor) return;
  await Follow.updateOne(
    { followerId, mentorId },
    { $setOnInsert: { followerId, mentorId } },
    { upsert: true },
  );
}

export async function unfollowMentor(followerId: string, mentorId: string): Promise<void> {
  await Follow.deleteOne({ followerId, mentorId });
}

/** Mentor ids the given user currently follows. */
export async function listFollowingIds(userId: string): Promise<string[]> {
  const rows = await Follow.find({ followerId: userId }).select('mentorId').lean<{
    mentorId: unknown;
  }[]>();
  return rows.map((row) => String(row.mentorId));
}
