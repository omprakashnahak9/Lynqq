import { api, apiUrl } from './api';

export type ConsultationStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'in_progress'
  | 'completed'
  | 'cancelled';

export type RecordingStatus = 'none' | 'recording' | 'processing' | 'ready' | 'failed';
export type SummaryStatus = 'pending' | 'ready' | 'failed' | 'unavailable';

export interface ConsultationParticipant {
  id: string;
  name: string;
  avatarUrl: string | null;
}

export interface Consultation {
  id: string;
  viewerRole: 'member' | 'mentor' | 'admin';
  topic: string;
  scheduledAt: string;
  /** Rupees charged for every started minute. */
  ratePerMinute: number;
  /** Minutes billed so far (final value for a completed session). */
  billedMinutes: number;
  /** Amount actually debited for this session. */
  charge: number;
  /** Platform commission (30% of charge) retained by LYNQQ, rupees. */
  commission?: number;
  /** Net amount credited to the mentor (charge − commission), rupees. */
  mentorEarning?: number;
  /** Commission percentage applied at settlement. */
  commissionPercent?: number;
  /** Backwards-compatible alias for `charge`. */
  price: number;
  currency: 'INR';
  status: ConsultationStatus;
  member: ConsultationParticipant;
  mentor: ConsultationParticipant;
  roomId: string | null;
  canJoin: boolean;
  joinOpensAt: string;
  joinClosesAt: string;
  recording: {
    status: RecordingStatus;
    url: string | null;
    durationSeconds: number;
    startedAt: string | null;
    endedAt: string | null;
    error: string | null;
    /** Auto demo-clip pipeline state for the mentor progress UI. */
    demoClipStatus?: 'none' | 'processing' | 'ready' | 'failed' | 'skipped';
    demoClipError?: string | null;
    /** Live notes the agent captured during the call (both participants see these). */
    notes: Array<{ at: string; text: string }>;
  };
  summary: {
    status: SummaryStatus;
    text: string | null;
    transcript: string | null;
    highlights: string[];
    actionItems: string[];
    generatedAt: string | null;
  };
  /** True once the member submitted the compulsory post-session feedback. */
  feedbackSubmitted?: boolean;
  /** When the live meeting actually started (in-room timer anchor). */
  startedAt?: string | null;
  /** Member opted in at booking to a public highlight clip. */
  demoClipConsent?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SessionFeedback {
  id: string;
  consultationId: string;
  memberId: string;
  memberName: string;
  mentorId: string;
  mentorName: string;
  rating: number;
  comment: string | null;
  reviewed: boolean;
  createdAt: string;
}

export async function submitSessionFeedback(
  consultationId: string,
  rating: number,
  comment?: string,
): Promise<SessionFeedback> {
  const result = await api.post<{ feedback: SessionFeedback }>(
    `/consultations/${consultationId}/feedback`,
    { rating, comment: comment?.trim() || undefined },
  );
  return result.feedback;
}

export async function fetchSessionFeedback(
  consultationId: string,
): Promise<SessionFeedback | null> {
  const result = await api.get<{ feedback: SessionFeedback | null }>(
    `/consultations/${consultationId}/feedback`,
  );
  return result.feedback;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface JoinResult {
  consultation: Consultation;
  roomId: string;
  iceServers: IceServerConfig[];
  recorder: boolean;
}

export interface BookConsultationInput {
  mentorId: string;
  topic: string;
  scheduledAt: Date;
  /** Instant Connect: bypasses the scheduled-booking 5-minute lead rule. */
  instant?: boolean;
  /** Member opt-in: allow a short highlight clip on the mentor's profile. */
  demoClipConsent?: boolean;
}

export async function listConsultations(options: {
  scope?: 'member' | 'mentor';
  status?: ConsultationStatus;
} = {}): Promise<Consultation[]> {
  const params = new URLSearchParams();
  if (options.scope) params.set('scope', options.scope);
  if (options.status) params.set('status', options.status);
  const query = params.toString();
  const result = await api.get<{ consultations: Consultation[] }>(
    `/consultations${query ? `?${query}` : ''}`,
  );
  return result.consultations;
}

export async function getConsultation(id: string): Promise<Consultation> {
  const result = await api.get<{ consultation: Consultation }>(`/consultations/${id}`);
  return result.consultation;
}

export async function bookConsultation(input: BookConsultationInput): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>('/consultations', {
    mentorId: input.mentorId,
    topic: input.topic,
    scheduledAt: input.scheduledAt.toISOString(),
    ...(input.instant ? { instant: true } : {}),
    ...(input.demoClipConsent ? { demoClipConsent: true } : {}),
  });
  return result.consultation;
}

export async function acceptConsultation(id: string): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>(
    `/consultations/${id}/accept`,
  );
  return result.consultation;
}

export async function declineConsultation(id: string): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>(
    `/consultations/${id}/decline`,
  );
  return result.consultation;
}

export async function cancelConsultation(id: string, reason?: string): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>(`/consultations/${id}/cancel`, {
    reason,
  });
  return result.consultation;
}

export async function completeConsultation(id: string): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>(
    `/consultations/${id}/complete`,
  );
  return result.consultation;
}

/** Moves an upcoming (pending/accepted) session to a new start time. */
export async function rescheduleConsultation(id: string, scheduledAt: Date): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>(`/consultations/${id}/reschedule`, {
    scheduledAt: scheduledAt.toISOString(),
  });
  return result.consultation;
}

/** Ends a live session for both participants and settles the metered charge. */
export async function endConsultation(id: string, reason?: string): Promise<Consultation> {
  const result = await api.post<{ consultation: Consultation }>(`/consultations/${id}/end`, {
    reason,
  });
  return result.consultation;
}

export async function joinConsultation(id: string): Promise<JoinResult> {
  return api.post<JoinResult>(`/consultations/${id}/join`);
}

/**
 * Downloads an authorised recording as a blob. The short-lived media token is
 * already embedded in `url` by the API, so the long-lived access token never
 * appears in a media URL.
 */
export async function fetchRecordingBlob(url: string): Promise<Blob> {
  // No credentials: the URL itself is authorised (signed Cloudinary URL or a
  // media-token path). Sending credentials cross-origin breaks playback —
  // Cloudinary answers with `access-control-allow-origin: *`, which browsers
  // reject for credentialed fetches ("Failed to fetch").
  const response = await fetch(apiUrl(url), {
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Could not load the recording. Please try again.');
  }
  return response.blob();
}

export function formatSessionTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Time to be confirmed';
  return date.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Client-side mirror of the server join window, so a button appears as soon as
 * the room opens without reloading. The server remains the source of truth.
 */
export function isJoinWindowOpen(
  consultation: Pick<Consultation, 'status' | 'canJoin' | 'joinOpensAt' | 'joinClosesAt'>,
  now: number = Date.now(),
): boolean {
  if (consultation.status !== 'accepted' && consultation.status !== 'in_progress') {
    return false;
  }
  const opens = Date.parse(consultation.joinOpensAt);
  const closes = Date.parse(consultation.joinClosesAt);
  if (Number.isNaN(opens) || Number.isNaN(closes)) return consultation.canJoin;
  return now >= opens && now <= closes;
}

export function consultationStatusLabel(status: ConsultationStatus): string {
  switch (status) {
    case 'pending':
      return 'Awaiting mentor';
    case 'accepted':
      return 'Confirmed';
    case 'in_progress':
      return 'In progress';
    case 'completed':
      return 'Completed';
    case 'declined':
      return 'Declined';
    case 'cancelled':
      return 'Cancelled';
    default:
      return status;
  }
}
