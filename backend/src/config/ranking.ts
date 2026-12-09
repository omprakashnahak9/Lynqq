export const RANKING_CATEGORIES = ['Product & AI', 'Venture', 'Design', 'Growth'] as const;

export type RankingCategory = (typeof RANKING_CATEGORIES)[number];

export type RankingStatus = 'unranked' | 'provisional' | 'ranked';

export const RANKING_WEIGHTS = {
  averageRating: 0.4,
  completedSessions: 0.25,
  verifiedReviews: 0.15,
  bookingSuccessRate: 0.1,
  studentSatisfaction: 0.1,
} as const;

export const RANKING_ELIGIBILITY = {
  minCompletedSessions: 3,
  minVerifiedReviews: 2,
  requireVerifiedMentor: true,
} as const;

export const RANKING_BENCHMARKS = {
  sessionsCap: 50,
  reviewsCap: 25,
  bayesianPriorWeight: 3,
  bayesianPriorMean: 4.0,
} as const;

const CATEGORY_ALIASES: Record<string, RankingCategory> = {
  'product & ai': 'Product & AI',
  'product and ai': 'Product & AI',
  'product-ai': 'Product & AI',
  product: 'Product & AI',
  ai: 'Product & AI',
  venture: 'Venture',
  design: 'Design',
  growth: 'Growth',
};

/**
 * Resolves a category path/query parameter (exact label or URL slug) to a
 * canonical `RankingCategory`, or returns `null` if unknown.
 */
export function resolveRankingCategory(raw: string): RankingCategory | null {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return null;

  const exact = RANKING_CATEGORIES.find((cat) => cat.toLowerCase() === normalized);
  if (exact) return exact;

  return CATEGORY_ALIASES[normalized] ?? null;
}
