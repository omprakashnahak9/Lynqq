import type { Expert, Sector } from '../data/lynqqCatalog';
import { api } from './api';
import { initialsFor, portraitFor } from './posts';

/** A mentor account served by the public directory API. */
export interface Mentor {
  id: string;
  name: string;
  roleTitle: string;
  headlineRole: string;
  sector: Sector;
  company: string;
  bio: string | null;
  avatarUrl: string | null;
  hourlyRate: number;
  perMinuteRatePaise: number;
  perMinuteRate: number;
  expertise: string[];
  availabilitySlots: string[];
  experienceYears: string | null;
  verified: boolean;
  postCount: number;
  followersCount: number;
  sessionsCompleted: number;
  averageRating: number;
  ratingsCount: number;
  joinedAt: string | null;
  isOnline: boolean;
  isInMeeting: boolean;
}

/** Registers interest in being notified when a busy mentor is free again. */
export function subscribeMentorNotify(mentorId: string): Promise<{ subscribed: boolean }> {
  return api.post<{ subscribed: boolean }>(`/mentors/${mentorId}/notify`, {});
}

export function unsubscribeMentorNotify(mentorId: string): Promise<void> {
  return api.delete<void>(`/mentors/${mentorId}/notify`);
}

export function followMentor(mentorId: string): Promise<{ following: boolean }> {
  return api.post<{ following: boolean }>(`/mentors/${mentorId}/follow`, {});
}

export function unfollowMentor(mentorId: string): Promise<void> {
  return api.delete<void>(`/mentors/${mentorId}/follow`);
}

export function fetchFollowingMentors(): Promise<{ mentorIds: string[] }> {
  return api.get<{ mentorIds: string[] }>('/mentors/following');
}

export interface MentorReview {
  id: string;
  memberName: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  /** Session/meeting date-time the review refers to. */
  sessionAt: string | null;
}

export interface MentorReviewsResult {
  averageRating: number;
  ratingsCount: number;
  reviews: MentorReview[];
}

/** Public reviews + average star rating for a mentor profile. */
export async function fetchMentorReviews(mentorId: string): Promise<MentorReviewsResult> {
  const result = await api.get<MentorReviewsResult>(`/mentors/${mentorId}/reviews`);
  return {
    averageRating: result.averageRating,
    ratingsCount: result.ratingsCount,
    reviews: result.reviews.map((review) => ({
      id: review.id,
      memberName: review.memberName,
      rating: review.rating,
      comment: review.comment,
      createdAt: review.createdAt,
      sessionAt: review.sessionAt ?? null,
    })),
  };
}

export function fetchMyNotifyMentors(): Promise<{ mentorIds: string[] }> {
  return api.get<{ mentorIds: string[] }>('/mentors/notify-me');
}

export async function fetchMentors(): Promise<Mentor[]> {
  const result = await api.get<{ items: Mentor[] }>('/mentors');
  return result.items;
}

/** Maps a real mentor account onto the card shape the workspace already renders. */
export function mentorToExpert(mentor: Mentor): Expert {
  const name = mentor.name.trim() || 'LYNQQ Mentor';
  const role = mentor.roleTitle || mentor.headlineRole || 'Mentor';
  const company = mentor.company?.trim() || 'Independent';

  return {
    id: mentor.id,
    name,
    firstName: name.split(/\s+/)[0] || 'Mentor',
    initials: initialsFor(name),
    accentBg: 'bg-[#0070FF]/12 text-[#0070FF]',
    portraitVariant: portraitFor(mentor.id),
    role,
    roleTitle: role,
    company,
    sector: mentor.sector,
    verified: mentor.verified,
    availableNow: mentor.isOnline && !mentor.isInMeeting,
    isInMeeting: mentor.isInMeeting,
    ratePerHour: mentor.hourlyRate,
    ratePerMinute: mentor.perMinuteRate || (mentor.hourlyRate > 0 ? Number((mentor.hourlyRate / 60).toFixed(2)) : 0),
    sessionsCompleted: mentor.sessionsCompleted ?? 0,
    followersCount: mentor.followersCount ?? 0,
    rating: mentor.averageRating > 0 ? mentor.averageRating.toFixed(1) : '',
    bio: mentor.bio?.trim() || mentor.headlineRole || 'Mentor on LYNQQ.',
    expertise: mentor.expertise.length > 0 ? mentor.expertise : [mentor.sector],
    availableSlots:
      mentor.availabilitySlots.length > 0
        ? mentor.availabilitySlots
        : ['Message to arrange a time'],
    avatarUrl: mentor.avatarUrl,
    experienceYears: mentor.experienceYears,
    postCount: mentor.postCount,
    isOnline: mentor.isOnline,
  };
}
