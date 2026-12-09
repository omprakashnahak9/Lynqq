import mongoose, { Types } from 'mongoose';
import {
  RANKING_BENCHMARKS,
  RANKING_ELIGIBILITY,
  RANKING_WEIGHTS,
  resolveRankingCategory,
  type RankingCategory,
  type RankingStatus,
} from '../config/ranking.js';
import { Consultation, registerConsultationRankingSync } from '../models/Consultation.js';
import { Expert, type IExpert } from '../models/Expert.js';
import { Review, registerReviewRankingSync } from '../models/Review.js';
import { AppError } from '../utils/AppError.js';

export interface MentorStatsSnapshot {
  verified: boolean;
  completedSessions: number;
  cancelledSessions: number;
  totalVerifiedReviews: number;
  averageRating: number;
  averageSatisfactionRating: number;
  positiveReviewsCount: number;
}

export interface ComputedRankingMetrics {
  rankingScore: number;
  averageRating: number;
  totalVerifiedReviews: number;
  completedSessions: number;
  bookingSuccessRate: number;
  studentSatisfactionScore: number;
  isRankingEligible: boolean;
  rankingStatus: RankingStatus;
  components: {
    ratingScore: number;
    sessionsScore: number;
    reviewsScore: number;
    bookingSuccessScore: number;
    satisfactionScore: number;
  };
}

export interface RankedMentorDTO {
  mentorId: string;
  userId: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  company: string | null;
  sector: RankingCategory;
  rankingCategory: RankingCategory;
  verified: boolean;
  availableNow: boolean;
  ratePerHour: number;
  bio: string | null;
  expertise: string[];
  overallRank: number | null;
  categoryRank: number | null;
  rankingScore: number;
  averageRating: number;
  totalVerifiedReviews: number;
  completedSessions: number;
  bookingSuccessRate: number;
  studentSatisfactionScore: number;
  isRankingEligible: boolean;
  rankingStatus: RankingStatus;
  rankingCalculatedAt: Date | null;
}

export interface MentorRankingDetailDTO extends RankedMentorDTO {
  eligibility: {
    isEligible: boolean;
    requireVerifiedMentor: boolean;
    minCompletedSessions: number;
    minVerifiedReviews: number;
    missingSessions: number;
    missingReviews: number;
  };
  weights: typeof RANKING_WEIGHTS;
  scoreBreakdown: ComputedRankingMetrics['components'];
}

export interface PaginatedResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  hasMore: boolean;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Computes normalized 0-100 ranking metrics from verified consultation and
 * student review aggregates. Guards against missing or zeroed inputs.
 */
export function computeMentorRankingMetrics(
  stats: MentorStatsSnapshot,
): ComputedRankingMetrics {
  const completedSessions = Math.max(0, Math.trunc(stats.completedSessions || 0));
  const cancelledSessions = Math.max(0, Math.trunc(stats.cancelledSessions || 0));
  const totalVerifiedReviews = Math.max(0, Math.trunc(stats.totalVerifiedReviews || 0));

  const averageRating =
    totalVerifiedReviews > 0 ? round2(clamp(stats.averageRating || 0, 0, 5)) : 0;

  const resolvedBookings = completedSessions + cancelledSessions;
  const bookingSuccessRate =
    resolvedBookings > 0
      ? round2(clamp((completedSessions / resolvedBookings) * 100, 0, 100))
      : 0;

  const avgSatisfaction =
    totalVerifiedReviews > 0
      ? clamp(stats.averageSatisfactionRating || averageRating, 0, 5)
      : 0;
  const positiveRatio =
    totalVerifiedReviews > 0
      ? clamp((stats.positiveReviewsCount || 0) / totalVerifiedReviews, 0, 1)
      : 0;

  const studentSatisfactionScore =
    totalVerifiedReviews > 0
      ? round2(0.5 * ((avgSatisfaction / 5) * 100) + 0.5 * (positiveRatio * 100))
      : 0;

  // Bayesian dampening keeps new 1-review mentors from leapfrogging seasoned mentors.
  const bayesianRating =
    totalVerifiedReviews > 0
      ? (totalVerifiedReviews * averageRating +
          RANKING_BENCHMARKS.bayesianPriorWeight * RANKING_BENCHMARKS.bayesianPriorMean) /
        (totalVerifiedReviews + RANKING_BENCHMARKS.bayesianPriorWeight)
      : 0;

  const ratingScore = round2(clamp((bayesianRating / 5) * 100, 0, 100));
  const sessionsScore = round2(
    clamp(
      (Math.log1p(completedSessions) / Math.log1p(RANKING_BENCHMARKS.sessionsCap)) * 100,
      0,
      100,
    ),
  );
  const reviewsScore = round2(
    clamp(
      (Math.log1p(totalVerifiedReviews) / Math.log1p(RANKING_BENCHMARKS.reviewsCap)) * 100,
      0,
      100,
    ),
  );
  const bookingSuccessScore = bookingSuccessRate;
  const satisfactionScore = studentSatisfactionScore;

  const rankingScore = round2(
    clamp(
      RANKING_WEIGHTS.averageRating * ratingScore +
        RANKING_WEIGHTS.completedSessions * sessionsScore +
        RANKING_WEIGHTS.verifiedReviews * reviewsScore +
        RANKING_WEIGHTS.bookingSuccessRate * bookingSuccessScore +
        RANKING_WEIGHTS.studentSatisfaction * satisfactionScore,
      0,
      100,
    ),
  );

  const meetsVerification = !RANKING_ELIGIBILITY.requireVerifiedMentor || Boolean(stats.verified);
  const isRankingEligible =
    meetsVerification &&
    completedSessions >= RANKING_ELIGIBILITY.minCompletedSessions &&
    totalVerifiedReviews >= RANKING_ELIGIBILITY.minVerifiedReviews;

  const rankingStatus: RankingStatus = isRankingEligible
    ? 'ranked'
    : completedSessions > 0 || totalVerifiedReviews > 0
      ? 'provisional'
      : 'unranked';

  return {
    rankingScore,
    averageRating,
    totalVerifiedReviews,
    completedSessions,
    bookingSuccessRate,
    studentSatisfactionScore,
    isRankingEligible,
    rankingStatus,
    components: {
      ratingScore,
      sessionsScore,
      reviewsScore,
      bookingSuccessScore,
      satisfactionScore,
    },
  };
}

/** Deterministic tie-breaking comparator used for rank assignment and in-memory sorting. */
const DETERMINISTIC_SORT: Record<string, 1 | -1> = {
  isRankingEligible: -1,
  rankingScore: -1,
  averageRating: -1,
  completedSessions: -1,
  totalVerifiedReviews: -1,
  bookingSuccessRate: -1,
  studentSatisfactionScore: -1,
  createdAt: 1,
  _id: 1,
};

interface ConsultationAggRow {
  _id: Types.ObjectId;
  completedSessions: number;
  cancelledSessions: number;
}

interface ReviewAggRow {
  _id: Types.ObjectId;
  totalVerifiedReviews: number;
  averageRating: number;
  averageSatisfactionRating: number;
  positiveReviewsCount: number;
}

async function aggregateConsultations(
  matchFilter: Record<string, unknown> = {},
): Promise<Map<string, ConsultationAggRow>> {
  const rows = await Consultation.aggregate<ConsultationAggRow>([
    ...(Object.keys(matchFilter).length > 0 ? [{ $match: matchFilter }] : []),
    {
      $group: {
        _id: '$expertId',
        completedSessions: {
          $sum: {
            $cond: [
              { $and: [{ $eq: ['$status', 'Completed'] }, { $eq: ['$isVerifiedSession', true] }] },
              1,
              0,
            ],
          },
        },
        cancelledSessions: {
          $sum: {
            $cond: [{ $eq: ['$status', 'Cancelled'] }, 1, 0],
          },
        },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row]));
}

async function aggregateVerifiedReviews(
  matchFilter: Record<string, unknown> = {},
): Promise<Map<string, ReviewAggRow>> {
  // Deduplicate by (expertId, userId) in aggregation as defense-in-depth alongside unique index.
  const rows = await Review.aggregate<ReviewAggRow>([
    { $match: { isVerified: true, ...matchFilter } },
    { $sort: { createdAt: -1 } },
    {
      $group: {
        _id: { expertId: '$expertId', userId: '$userId' },
        rating: { $first: '$rating' },
        satisfactionRating: { $first: { $ifNull: ['$satisfactionRating', '$rating'] } },
      },
    },
    {
      $group: {
        _id: '$_id.expertId',
        totalVerifiedReviews: { $sum: 1 },
        averageRating: { $avg: '$rating' },
        averageSatisfactionRating: { $avg: '$satisfactionRating' },
        positiveReviewsCount: {
          $sum: { $cond: [{ $gte: ['$rating', 4] }, 1, 0] },
        },
      },
    },
  ]);

  return new Map(rows.map((row) => [String(row._id), row]));
}

/**
 * Reassigns `overallRank` and `categoryRank` across all experts using deterministic
 * tie-breaking so rank numbers remain contiguous and gap-free.
 */
async function refreshRankPositions(): Promise<{
  totalMentors: number;
  rankedMentors: number;
  provisionalMentors: number;
  unrankedMentors: number;
}> {
  const experts = await Expert.find({})
    .select(
      '_id isRankingEligible rankingStatus rankingCategory rankingScore averageRating completedSessions totalVerifiedReviews bookingSuccessRate studentSatisfactionScore createdAt',
    )
    .sort(DETERMINISTIC_SORT)
    .lean();

  if (experts.length === 0) {
    return {
      totalMentors: 0,
      rankedMentors: 0,
      provisionalMentors: 0,
      unrankedMentors: 0,
    };
  }

  let overallCursor = 0;
  const categoryCursors = new Map<string, number>();
  let rankedMentors = 0;
  let provisionalMentors = 0;
  let unrankedMentors = 0;

  const ops = experts.map((expert) => {
    let overallRank: number | null = null;
    let categoryRank: number | null = null;

    if (expert.isRankingEligible) {
      rankedMentors += 1;
      overallCursor += 1;
      overallRank = overallCursor;

      const catKey = expert.rankingCategory;
      const nextCatRank = (categoryCursors.get(catKey) ?? 0) + 1;
      categoryCursors.set(catKey, nextCatRank);
      categoryRank = nextCatRank;
    } else if (expert.rankingStatus === 'provisional') {
      provisionalMentors += 1;
    } else {
      unrankedMentors += 1;
    }

    return {
      updateOne: {
        filter: { _id: expert._id },
        update: { $set: { overallRank, categoryRank } },
      },
    };
  });

  await Expert.bulkWrite(ops, { ordered: false });

  return {
    totalMentors: experts.length,
    rankedMentors,
    provisionalMentors,
    unrankedMentors,
  };
}

/**
 * Recalculates ranking metrics for a single mentor from verified DB records,
 * then updates global and category rank positions.
 */
export async function recalculateMentorRanking(expertId: string): Promise<void> {
  if (!mongoose.isValidObjectId(expertId)) return;

  const oid = new Types.ObjectId(expertId);
  const [expert, consultationMap, reviewMap] = await Promise.all([
    Expert.findById(oid).select('_id verified sector rankingCategory').lean(),
    aggregateConsultations({ expertId: oid }),
    aggregateVerifiedReviews({ expertId: oid }),
  ]);

  if (!expert) return;

  const cStats = consultationMap.get(expertId);
  const rStats = reviewMap.get(expertId);

  const computed = computeMentorRankingMetrics({
    verified: expert.verified,
    completedSessions: cStats?.completedSessions ?? 0,
    cancelledSessions: cStats?.cancelledSessions ?? 0,
    totalVerifiedReviews: rStats?.totalVerifiedReviews ?? 0,
    averageRating: rStats?.averageRating ?? 0,
    averageSatisfactionRating: rStats?.averageSatisfactionRating ?? 0,
    positiveReviewsCount: rStats?.positiveReviewsCount ?? 0,
  });

  await Expert.updateOne(
    { _id: oid },
    {
      $set: {
        rankingScore: computed.rankingScore,
        averageRating: computed.averageRating,
        totalVerifiedReviews: computed.totalVerifiedReviews,
        completedSessions: computed.completedSessions,
        bookingSuccessRate: computed.bookingSuccessRate,
        studentSatisfactionScore: computed.studentSatisfactionScore,
        rankingCategory: expert.rankingCategory ?? expert.sector,
        isRankingEligible: computed.isRankingEligible,
        rankingStatus: computed.rankingStatus,
        rankingCalculatedAt: new Date(),
      },
    },
  );

  await refreshRankPositions();
}

/**
 * Batch-recalculates every mentor's ranking metrics and rank positions in
 * constant query count (2 aggregations + 1 read + 1 bulkWrite).
 */
export async function recalculateAllRankings(): Promise<{
  totalMentors: number;
  rankedMentors: number;
  provisionalMentors: number;
  unrankedMentors: number;
  calculatedAt: Date;
}> {
  const calculatedAt = new Date();
  const [experts, consultationMap, reviewMap] = await Promise.all([
    Expert.find({}).select('_id verified sector rankingCategory createdAt').lean(),
    aggregateConsultations(),
    aggregateVerifiedReviews(),
  ]);

  if (experts.length === 0) {
    return {
      totalMentors: 0,
      rankedMentors: 0,
      provisionalMentors: 0,
      unrankedMentors: 0,
      calculatedAt,
    };
  }

  const enriched = experts.map((expert) => {
    const id = String(expert._id);
    const cStats = consultationMap.get(id);
    const rStats = reviewMap.get(id);
    const computed = computeMentorRankingMetrics({
      verified: expert.verified,
      completedSessions: cStats?.completedSessions ?? 0,
      cancelledSessions: cStats?.cancelledSessions ?? 0,
      totalVerifiedReviews: rStats?.totalVerifiedReviews ?? 0,
      averageRating: rStats?.averageRating ?? 0,
      averageSatisfactionRating: rStats?.averageSatisfactionRating ?? 0,
      positiveReviewsCount: rStats?.positiveReviewsCount ?? 0,
    });

    return {
      expert,
      computed,
    };
  });

  enriched.sort((a, b) => {
    if (a.computed.isRankingEligible !== b.computed.isRankingEligible) {
      return a.computed.isRankingEligible ? -1 : 1;
    }
    if (b.computed.rankingScore !== a.computed.rankingScore) {
      return b.computed.rankingScore - a.computed.rankingScore;
    }
    if (b.computed.averageRating !== a.computed.averageRating) {
      return b.computed.averageRating - a.computed.averageRating;
    }
    if (b.computed.completedSessions !== a.computed.completedSessions) {
      return b.computed.completedSessions - a.computed.completedSessions;
    }
    if (b.computed.totalVerifiedReviews !== a.computed.totalVerifiedReviews) {
      return b.computed.totalVerifiedReviews - a.computed.totalVerifiedReviews;
    }
    if (b.computed.bookingSuccessRate !== a.computed.bookingSuccessRate) {
      return b.computed.bookingSuccessRate - a.computed.bookingSuccessRate;
    }
    if (b.computed.studentSatisfactionScore !== a.computed.studentSatisfactionScore) {
      return b.computed.studentSatisfactionScore - a.computed.studentSatisfactionScore;
    }
    const timeDiff = a.expert.createdAt.getTime() - b.expert.createdAt.getTime();
    if (timeDiff !== 0) return timeDiff;
    return String(a.expert._id).localeCompare(String(b.expert._id));
  });

  let overallCursor = 0;
  const categoryCursors = new Map<string, number>();
  let rankedMentors = 0;
  let provisionalMentors = 0;
  let unrankedMentors = 0;

  const ops = enriched.map(({ expert, computed }) => {
    const rankingCategory = expert.rankingCategory ?? expert.sector;
    let overallRank: number | null = null;
    let categoryRank: number | null = null;

    if (computed.isRankingEligible) {
      rankedMentors += 1;
      overallCursor += 1;
      overallRank = overallCursor;

      const nextCatRank = (categoryCursors.get(rankingCategory) ?? 0) + 1;
      categoryCursors.set(rankingCategory, nextCatRank);
      categoryRank = nextCatRank;
    } else if (computed.rankingStatus === 'provisional') {
      provisionalMentors += 1;
    } else {
      unrankedMentors += 1;
    }

    return {
      updateOne: {
        filter: { _id: expert._id },
        update: {
          $set: {
            rankingScore: computed.rankingScore,
            overallRank,
            categoryRank,
            averageRating: computed.averageRating,
            totalVerifiedReviews: computed.totalVerifiedReviews,
            completedSessions: computed.completedSessions,
            bookingSuccessRate: computed.bookingSuccessRate,
            studentSatisfactionScore: computed.studentSatisfactionScore,
            rankingCategory,
            isRankingEligible: computed.isRankingEligible,
            rankingStatus: computed.rankingStatus,
            rankingCalculatedAt: calculatedAt,
          },
        },
      },
    };
  });

  await Expert.bulkWrite(ops, { ordered: false });

  return {
    totalMentors: experts.length,
    rankedMentors,
    provisionalMentors,
    unrankedMentors,
    calculatedAt,
  };
}

type PopulatedExpert = Omit<IExpert, 'userId'> & {
  _id: Types.ObjectId;
  userId: { _id: Types.ObjectId; name: string; avatarUrl?: string | null } | Types.ObjectId | null;
};

function toRankedMentorDTO(doc: PopulatedExpert): RankedMentorDTO {
  const populatedUser =
    doc.userId && typeof doc.userId === 'object' && 'name' in doc.userId ? doc.userId : null;

  return {
    mentorId: String(doc._id),
    userId: populatedUser ? String(populatedUser._id) : doc.userId ? String(doc.userId) : '',
    name: populatedUser?.name ?? 'Mentor',
    avatarUrl: populatedUser?.avatarUrl ?? null,
    role: doc.role,
    company: doc.company ?? null,
    sector: doc.sector,
    rankingCategory: doc.rankingCategory ?? doc.sector,
    verified: Boolean(doc.verified),
    availableNow: Boolean(doc.availableNow),
    ratePerHour: doc.ratePerHour,
    bio: doc.bio ?? null,
    expertise: doc.expertise ?? [],
    overallRank: doc.overallRank ?? null,
    categoryRank: doc.categoryRank ?? null,
    rankingScore: doc.rankingScore ?? 0,
    averageRating: doc.averageRating ?? 0,
    totalVerifiedReviews: doc.totalVerifiedReviews ?? 0,
    completedSessions: doc.completedSessions ?? 0,
    bookingSuccessRate: doc.bookingSuccessRate ?? 0,
    studentSatisfactionScore: doc.studentSatisfactionScore ?? 0,
    isRankingEligible: Boolean(doc.isRankingEligible),
    rankingStatus: doc.rankingStatus ?? 'unranked',
    rankingCalculatedAt: doc.rankingCalculatedAt ?? null,
  };
}

function buildSortSpec(sortBy?: string): Record<string, 1 | -1> {
  switch (sortBy) {
    case 'rating':
      return {
        isRankingEligible: -1,
        averageRating: -1,
        rankingScore: -1,
        completedSessions: -1,
        totalVerifiedReviews: -1,
        createdAt: 1,
        _id: 1,
      };
    case 'sessions':
      return {
        isRankingEligible: -1,
        completedSessions: -1,
        rankingScore: -1,
        averageRating: -1,
        totalVerifiedReviews: -1,
        createdAt: 1,
        _id: 1,
      };
    case 'reviews':
      return {
        isRankingEligible: -1,
        totalVerifiedReviews: -1,
        rankingScore: -1,
        averageRating: -1,
        completedSessions: -1,
        createdAt: 1,
        _id: 1,
      };
    default:
      return DETERMINISTIC_SORT;
  }
}

export async function listRankedMentors(options: {
  page: number;
  limit: number;
  category?: string;
  includeProvisional: boolean;
  sort?: string;
}): Promise<PaginatedResult<RankedMentorDTO>> {
  const filter: Record<string, unknown> = {};

  if (options.category) {
    const resolved = resolveRankingCategory(options.category);
    if (!resolved) {
      throw AppError.validation('Invalid ranking category.', { category: 'Unknown category.' });
    }
    filter.rankingCategory = resolved;
  }

  if (!options.includeProvisional) {
    filter.isRankingEligible = true;
  }

  const skip = (options.page - 1) * options.limit;
  const sortSpec = buildSortSpec(options.sort);

  const [docs, total] = await Promise.all([
    Expert.find(filter)
      .sort(sortSpec)
      .skip(skip)
      .limit(options.limit)
      .populate('userId', 'name avatarUrl')
      .lean<PopulatedExpert[]>(),
    Expert.countDocuments(filter),
  ]);

  return {
    items: docs.map(toRankedMentorDTO),
    page: options.page,
    limit: options.limit,
    total,
    hasMore: skip + docs.length < total,
  };
}

export async function getTopMentors(options: {
  limit: number;
  category?: string;
}): Promise<RankedMentorDTO[]> {
  const filter: Record<string, unknown> = { isRankingEligible: true };

  if (options.category) {
    const resolved = resolveRankingCategory(options.category);
    if (!resolved) {
      throw AppError.validation('Invalid ranking category.', { category: 'Unknown category.' });
    }
    filter.rankingCategory = resolved;
  }

  const docs = await Expert.find(filter)
    .sort(DETERMINISTIC_SORT)
    .limit(options.limit)
    .populate('userId', 'name avatarUrl')
    .lean<PopulatedExpert[]>();

  return docs.map(toRankedMentorDTO);
}

export async function getLeaderboard(options: {
  page: number;
  limit: number;
  category?: string;
}): Promise<
  PaginatedResult<RankedMentorDTO> & {
    lastCalculatedAt: Date | null;
  }
> {
  const filter: Record<string, unknown> = { isRankingEligible: true };

  if (options.category) {
    const resolved = resolveRankingCategory(options.category);
    if (!resolved) {
      throw AppError.validation('Invalid ranking category.', { category: 'Unknown category.' });
    }
    filter.rankingCategory = resolved;
  }

  const skip = (options.page - 1) * options.limit;

  const [docs, total, latest] = await Promise.all([
    Expert.find(filter)
      .sort(DETERMINISTIC_SORT)
      .skip(skip)
      .limit(options.limit)
      .populate('userId', 'name avatarUrl')
      .lean<PopulatedExpert[]>(),
    Expert.countDocuments(filter),
    Expert.findOne({ rankingCalculatedAt: { $ne: null } })
      .sort({ rankingCalculatedAt: -1 })
      .select('rankingCalculatedAt')
      .lean(),
  ]);

  return {
    items: docs.map(toRankedMentorDTO),
    page: options.page,
    limit: options.limit,
    total,
    hasMore: skip + docs.length < total,
    lastCalculatedAt: latest?.rankingCalculatedAt ?? null,
  };
}

export async function getCategoryRankings(options: {
  category: string;
  page: number;
  limit: number;
  includeProvisional: boolean;
}): Promise<
  PaginatedResult<RankedMentorDTO> & {
    category: RankingCategory;
  }
> {
  const resolved = resolveRankingCategory(options.category);
  if (!resolved) {
    throw AppError.validation('Invalid ranking category.', {
      category: 'Supported categories: Product & AI, Venture, Design, Growth.',
    });
  }

  const result = await listRankedMentors({
    page: options.page,
    limit: options.limit,
    category: resolved,
    includeProvisional: options.includeProvisional,
  });

  return {
    ...result,
    category: resolved,
  };
}

export async function getMentorRankingById(id: string): Promise<MentorRankingDetailDTO> {
  if (!mongoose.isValidObjectId(id)) {
    throw AppError.badRequest('Invalid mentor identifier format.');
  }

  const oid = new Types.ObjectId(id);
  const expert = await Expert.findOne({ $or: [{ _id: oid }, { userId: oid }] })
    .populate('userId', 'name avatarUrl')
    .lean<PopulatedExpert | null>();

  if (!expert) {
    throw AppError.notFound('Mentor ranking not found.');
  }

  const [consultationMap, reviewMap] = await Promise.all([
    aggregateConsultations({ expertId: expert._id }),
    aggregateVerifiedReviews({ expertId: expert._id }),
  ]);

  const cStats = consultationMap.get(String(expert._id));
  const rStats = reviewMap.get(String(expert._id));

  const computed = computeMentorRankingMetrics({
    verified: expert.verified,
    completedSessions: cStats?.completedSessions ?? expert.completedSessions ?? 0,
    cancelledSessions: cStats?.cancelledSessions ?? 0,
    totalVerifiedReviews: rStats?.totalVerifiedReviews ?? expert.totalVerifiedReviews ?? 0,
    averageRating: rStats?.averageRating ?? expert.averageRating ?? 0,
    averageSatisfactionRating: rStats?.averageSatisfactionRating ?? expert.averageRating ?? 0,
    positiveReviewsCount: rStats?.positiveReviewsCount ?? 0,
  });

  const base = toRankedMentorDTO(expert);

  return {
    ...base,
    eligibility: {
      isEligible: base.isRankingEligible,
      requireVerifiedMentor: RANKING_ELIGIBILITY.requireVerifiedMentor,
      minCompletedSessions: RANKING_ELIGIBILITY.minCompletedSessions,
      minVerifiedReviews: RANKING_ELIGIBILITY.minVerifiedReviews,
      missingSessions: Math.max(0, RANKING_ELIGIBILITY.minCompletedSessions - base.completedSessions),
      missingReviews: Math.max(
        0,
        RANKING_ELIGIBILITY.minVerifiedReviews - base.totalVerifiedReviews,
      ),
    },
    weights: RANKING_WEIGHTS,
    scoreBreakdown: computed.components,
  };
}

export function initRankingSync(): void {
  registerConsultationRankingSync(recalculateMentorRanking);
  registerReviewRankingSync(recalculateMentorRanking);
}

initRankingSync();
