import type {
  Expert,
  InsightPost,
  PortraitVariant,
  Sector,
} from '../data/lynqqCatalog';
import { api } from './api';

export type PostKind = 'insight' | 'video';

export interface PostAuthor {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  bio: string | null;
  avatarUrl: string | null;
  roleTitle: string;
  headlineRole: string;
  sector: Sector;
  experienceYears: string;
  hourlyRate: number;
  expertise: string[];
  availabilitySlots: string[];
  verified: boolean;
}

export interface PostComment {
  id: string;
  body: string;
  createdAt: string;
  editedAt: string | null;
  author: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
}

export interface Post {
  id: string;
  kind: PostKind;
  title: string;
  body: string;
  sector: Sector;
  // Legacy single-media fields
  imageUrl: string | null;
  videoPlacement: 'feed' | 'profile';
  videoUrl: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  // New multi-media carousel fields
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaDurations: string[];
  mediaThumbnails: string[];
  author: PostAuthor;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  shareCount: number;
  liked: boolean;
  bookmarked: boolean;
  isMine: boolean;
  comments: PostComment[];
  commentsTruncated: boolean;
  createdAt: string;
}

export interface PostListResult {
  items: Post[];
  nextCursor: string | null;
}

export interface FetchPostsOptions {
  limit?: number;
  before?: string;
  author?: 'me' | string;
  sector?: Sector;
  saved?: boolean;
}

const PORTRAIT_VARIANTS: PortraitVariant[] = ['elena', 'marcus', 'nadia', 'david', 'claire'];
const OBJECT_ID = /^[a-f\d]{24}$/i;

export function isRealId(value: string): boolean {
  return OBJECT_ID.test(value);
}

export function portraitFor(id: string): PortraitVariant {
  let hash = 0;
  for (const char of id) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return PORTRAIT_VARIANTS[hash % PORTRAIT_VARIANTS.length]!;
}

export function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'LM';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
}

export function formatRelativeTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  const timestamp = date.getTime();
  if (Number.isNaN(timestamp)) return 'Just now';

  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'Just now';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;

  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function estimateReadMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function formatVideoDuration(seconds: number): string {
  const totalSeconds = Math.max(1, Math.round(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

/** Turns the API resource into the shape the workspace cards already render. */
export function toInsightPost(post: Post): InsightPost {
  return {
    id: post.id,
    expertId: post.author.id,
    title: post.title,
    excerpt: post.body,
    sector: post.sector,
    publishedAt: post.createdAt,
    timeLabel: formatRelativeTime(post.createdAt),
    readTime: `${estimateReadMinutes(post.body)} min read`,
    likes: post.likeCount,
    liked: post.liked,
    bookmarked: post.bookmarked,
    shares: post.shareCount ?? 0,
    commentCount: post.commentCount,
    hasMoreComments: post.commentsTruncated,
    commentsCursor: post.comments[0]?.id ?? null,
    comments: post.comments.map((comment) => ({
      id: comment.id,
      author: comment.author.name,
      authorId: comment.author.id,
      timeAgo: formatRelativeTime(comment.createdAt),
      text: comment.body,
      edited: Boolean(comment.editedAt),
    })),
    // Legacy fields for backward compatibility
    imageUrl: post.imageUrl,
    kind: post.kind,
    videoDuration: post.videoDuration,
    videoUrl: post.videoUrl,
    videoThumbnailUrl: post.videoThumbnailUrl,
    videoPlacement: post.videoPlacement,
    // New carousel fields
    mediaUrls: post.mediaUrls ?? [],
    mediaTypes: post.mediaTypes ?? [],
    mediaDurations: post.mediaDurations ?? [],
    mediaThumbnails: post.mediaThumbnails ?? [],
    authorName: post.author.name,
    authorRole: post.author.roleTitle || post.author.headlineRole,
    authorCompany: post.author.company,
    authorAvatarUrl: post.author.avatarUrl,
    authorVerified: post.author.verified,
    authorPortraitVariant: portraitFor(post.author.id),
  };
}

export function postAuthorToExpert(author: PostAuthor): Expert {
  const name = author.name.trim() || 'LYNQQ Mentor';
  const role = author.roleTitle || author.headlineRole || author.title || 'Mentor';
  const company = author.company?.trim() || 'Independent';

  return {
    id: author.id,
    name,
    firstName: name.split(/\s+/)[0] || 'Mentor',
    initials: initialsFor(name),
    accentBg: 'bg-[#0070FF]/12 text-[#0070FF]',
    portraitVariant: portraitFor(author.id),
    role,
    company,
    roleTitle: role,
    sector: author.sector,
    verified: author.verified,
    availableNow: true,
    ratePerHour: author.hourlyRate || 0,
    sessionsCompleted: 0,
    rating: '5.0',
    bio: author.bio?.trim() || author.headlineRole || 'Mentor on LYNQQ.',
    expertise: author.expertise.length > 0 ? author.expertise : [author.sector],
    availableSlots:
      author.availabilitySlots.length > 0
        ? author.availabilitySlots
        : ['Message to arrange a time'],
    avatarUrl: author.avatarUrl,
  };
}

/** Rebuilds an author card from a mapped post, so cards survive a cold map. */
export function insightPostAuthor(post: InsightPost): Expert {
  const name = post.authorName?.trim() || 'LYNQQ Mentor';
  const role = post.authorRole || 'Mentor';
  const company = post.authorCompany || 'Independent';

  return {
    id: post.expertId,
    name,
    firstName: name.split(/\s+/)[0] || 'Mentor',
    initials: initialsFor(name),
    accentBg: 'bg-[#0070FF]/12 text-[#0070FF]',
    portraitVariant: post.authorPortraitVariant ?? portraitFor(post.expertId),
    role,
    company,
    roleTitle: role,
    sector: post.sector,
    verified: post.authorVerified ?? true,
    availableNow: true,
    ratePerHour: 0,
    sessionsCompleted: 0,
    rating: '5.0',
    bio: 'Mentor on LYNQQ.',
    expertise: [post.sector],
    availableSlots: ['Message to arrange a time'],
    avatarUrl: post.authorAvatarUrl ?? null,
  };
}

export async function fetchPosts(options: FetchPostsOptions = {}): Promise<PostListResult> {
  const query = new URLSearchParams();
  if (options.limit) query.set('limit', String(options.limit));
  if (options.before) query.set('before', options.before);
  if (options.author) query.set('author', options.author);
  if (options.sector) query.set('sector', options.sector);
  if (options.saved) query.set('saved', '1');

  const suffix = query.toString();
  return api.get<PostListResult>(`/posts${suffix ? `?${suffix}` : ''}`);
}

export interface CreatePostInput {
  title: string;
  body: string;
  sector: Sector;
  kind?: PostKind;
  videoPlacement?: 'feed' | 'profile';
  images?: File[];
  videos?: File[];
}

export async function createPost(input: CreatePostInput): Promise<Post> {
  const form = new FormData();
  form.append('title', input.title);
  form.append('body', input.body);
  form.append('sector', input.sector);
  form.append('kind', input.kind ?? 'insight');
  if (input.kind === 'video') {
    form.append('videoPlacement', input.videoPlacement ?? 'feed');
  }

  // Append multiple images
  if (input.images && input.images.length > 0) {
    input.images.forEach((image) => {
      form.append('images', image);
    });
  }

  // Append multiple videos
  if (input.videos && input.videos.length > 0) {
    input.videos.forEach((video) => {
      form.append('videos', video);
    });
  }

  const result = await api.post<{ post: Post }>('/posts', form);
  return result.post;
}

export function togglePostLike(postId: string): Promise<{ liked: boolean; likeCount: number }> {
  return api.post<{ liked: boolean; likeCount: number }>(`/posts/${postId}/like`);
}

export function togglePostBookmark(
  postId: string,
): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  return api.post<{ bookmarked: boolean; bookmarkCount: number }>(`/posts/${postId}/bookmark`);
}

export function addPostComment(
  postId: string,
  body: string,
): Promise<{ comment: PostComment }> {
  return api.post<{ comment: PostComment }>(`/posts/${postId}/comments`, { body });
}

export function deletePostComment(postId: string, commentId: string): Promise<void> {
  return api.delete<void>(`/posts/${postId}/comments/${commentId}`);
}

export function editPostComment(
  postId: string,
  commentId: string,
  body: string,
): Promise<{ comment: PostComment }> {
  return api.patch<{ comment: PostComment }>(`/posts/${postId}/comments/${commentId}`, { body });
}

export interface PostCommentsPage {
  items: PostComment[];
  nextCursor: string | null;
}

/** Older comments page (chronological), for "load earlier comments". */
export function fetchPostComments(
  postId: string,
  options: { before?: string; limit?: number } = {},
): Promise<PostCommentsPage> {
  const query = new URLSearchParams();
  if (options.before) query.set('before', options.before);
  if (options.limit) query.set('limit', String(options.limit));
  const suffix = query.toString();
  return api.get<PostCommentsPage>(`/posts/${postId}/comments${suffix ? `?${suffix}` : ''}`);
}

/** Records a share server-side and returns the new count + canonical URL. */
export function sharePost(
  postId: string,
  channel?: 'native' | 'copy' | 'link',
): Promise<{ shareCount: number; url: string }> {
  return api.post<{ shareCount: number; url: string }>(`/posts/${postId}/share`, { channel });
}

export function deletePost(postId: string): Promise<void> {
  return api.delete<void>(`/posts/${postId}`);
}
