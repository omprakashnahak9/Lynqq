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
        'userId roleTitle company headlineRole sector experienceYears hourlyRate perMinuteRatePaise expertise availabilitySlots',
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

  return users
    .map((user): PublicMentor => {
      const application = applicationsByUser.get(String(user._id));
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
        verified: true,
        postCount: postCountByUser.get(String(user._id)) ?? 0,
        joinedAt: user.createdAt ?? null,
        isOnline: (user.isOnline ?? false) && user.mentorAvailable !== false,
        isInMeeting: busyMentorIds.has(String(user._id)),
      };
    })
    .sort((a, b) => b.postCount - a.postCount || a.name.localeCompare(b.name));
}
