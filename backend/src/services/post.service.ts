import { Types } from 'mongoose';
import {
  Post,
  type IPost,
  type PostKind,
  type PostSector,
  type VideoPlacement,
} from '../models/Post.js';
import { ProfessionalApplication } from '../models/ProfessionalApplication.js';
import { User, type UserRole } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import {
  MAX_POST_IMAGE_BYTES,
  MAX_POST_VIDEO_BYTES,
  MAX_TOTAL_UPLOAD_BYTES,
  deletePostImage,
  deletePostMedia,
  deletePostVideo,
  uploadPostMedia,
  type UploadedMediaItem,
} from './cloudinary.service.js';
import type { CreatePostInput, PostListQuery } from '../validators/post.validators.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/* ------------------------- engagement notifications ------------------------ */

export type PostEngagementType =
  | 'like'
  | 'unlike'
  | 'comment'
  | 'comment-deleted'
  | 'share'
  | 'bookmark';

export interface PostEngagement {
  type: PostEngagementType;
  postId: string;
  postAuthorId: string;
  actorId: string;
  /** Full updated counters so every viewer can render realtime counts. */
  counts?: {
    likeCount: number;
    commentCount: number;
    shareCount: number;
    bookmarkCount: number;
  };
  /** New comment body for live insertion into open comment panels. */
  comment?: PublicPostComment;
  /** Deleted comment id (type 'comment-deleted'). */
  commentId?: string;
}

type PostEngagementListener = (event: PostEngagement) => void;
const engagementListeners = new Set<PostEngagementListener>();

/** Socket layer subscribes to notify post authors about new engagement. */
export function onPostEngagement(listener: PostEngagementListener): () => void {
  engagementListeners.add(listener);
  return () => engagementListeners.delete(listener);
}

function emitEngagement(event: PostEngagement): void {
  if (event.actorId === event.postAuthorId) return;
  for (const listener of engagementListeners) {
    try {
      listener(event);
    } catch (error) {
      logger.warn({ err: error }, 'Post engagement listener failed');
    }
  }
}

type EngagementCounts = NonNullable<PostEngagement['counts']>;

/** Atomically adjusts a denormalized counter, never below zero, and returns all counters. */
async function bumpCounter(
  postId: string,
  field: 'likeCount' | 'bookmarkCount' | 'commentCount' | 'shareCount',
  delta: 1 | -1,
): Promise<EngagementCounts> {
  if (delta === 1) {
    await Post.updateOne({ _id: postId }, { $inc: { [field]: 1 } });
  } else {
    await Post.updateOne({ _id: postId }, [
      { $set: { [field]: { $max: [{ $subtract: [`$${field}`, 1] }, 0] } } },
    ]);
  }
  return currentCounts(postId);
}

async function currentCounts(postId: string): Promise<EngagementCounts> {
  const doc = await Post.findById(postId)
    .select('likeCount commentCount shareCount bookmarkCount')
    .lean<EngagementCounts | null>();
  return doc ?? { likeCount: 0, commentCount: 0, shareCount: 0, bookmarkCount: 0 };
}

export interface PostImageFile {
  buffer: Buffer;
  size: number;
  mimetype: string;
}

export type PostVideoFile = PostImageFile;

export interface PostUploadFiles {
  images?: PostImageFile[];
  videos?: PostVideoFile[];
}

interface PostCommentRecord {
  _id: Types.ObjectId;
  author: Types.ObjectId;
  body: string;
  editedAt?: Date | null;
  createdAt: Date;
}

type PostRecord = Omit<IPost, 'comments'> & {
  _id: Types.ObjectId;
  comments: PostCommentRecord[];
};

interface AuthorSource {
  _id: unknown;
  name: string;
  title?: string | null;
  company?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
}

interface ApplicationSource {
  userId: Types.ObjectId;
  roleTitle: string;
  headlineRole: string;
  sector: PostSector;
  experienceYears: string;
  hourlyRate: number;
  expertise: string[];
  availabilitySlots: string[];
}

export interface PublicPostAuthor {
  id: string;
  name: string;
  title: string | null;
  company: string | null;
  bio: string | null;
  avatarUrl: string | null;
  roleTitle: string;
  headlineRole: string;
  sector: PostSector;
  experienceYears: string;
  hourlyRate: number;
  expertise: string[];
  availabilitySlots: string[];
  verified: boolean;
}

export interface PublicPostComment {
  id: string;
  body: string;
  createdAt: Date;
  editedAt: Date | null;
  author: {
    id: string;
    name: string;
    avatarUrl: string | null;
  };
}

export interface PublicPost {
  id: string;
  kind: PostKind;
  title: string;
  body: string;
  sector: PostSector;
  // Legacy single-media fields
  imageUrl: string | null;
  videoPlacement: VideoPlacement;
  videoUrl: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  // New multi-media carousel fields
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaDurations: string[];
  mediaThumbnails: string[];
  author: PublicPostAuthor;
  likeCount: number;
  commentCount: number;
  bookmarkCount: number;
  shareCount: number;
  liked: boolean;
  bookmarked: boolean;
  isMine: boolean;
  comments: PublicPostComment[];
  /** True when the feed payload caps comments and older ones load on demand. */
  commentsTruncated: boolean;
  createdAt: Date;
}

/** Comments embedded in feed payloads; the rest paginate via the comments endpoint. */
const FEED_COMMENT_LIMIT = 5;

function toPublicAuthor(
  user: AuthorSource | undefined,
  application: ApplicationSource | undefined,
  fallbackSector: PostSector,
): PublicPostAuthor {
  return {
    id: String(user?._id ?? ''),
    name: user?.name ?? 'LYNQQ member',
    title: user?.title ?? null,
    company: user?.company ?? null,
    bio: user?.bio ?? null,
    avatarUrl: user?.avatarUrl ?? null,
    roleTitle: application?.roleTitle ?? user?.title ?? 'Mentor',
    headlineRole: application?.headlineRole ?? user?.title ?? 'Mentor on LYNQQ',
    sector: application?.sector ?? fallbackSector,
    experienceYears: application?.experienceYears ?? '',
    hourlyRate: application?.hourlyRate ?? 0,
    expertise: application?.expertise ?? [],
    availabilitySlots: application?.availabilitySlots ?? [],
    verified: Boolean(application),
  };
}

async function hydratePosts(posts: PostRecord[], viewerId: string): Promise<PublicPost[]> {
  if (posts.length === 0) return [];

  const authorIds = Array.from(new Set(posts.map((post) => String(post.author))));
  const commentAuthorIds = Array.from(
    new Set(posts.flatMap((post) => post.comments.map((comment) => String(comment.author)))),
  );
  const userIds = Array.from(new Set([...authorIds, ...commentAuthorIds]));

  const [users, applications] = await Promise.all([
    User.find({ _id: { $in: userIds } })
      .select('name title company bio avatarUrl')
      .lean<AuthorSource[]>(),
    ProfessionalApplication.find({ userId: { $in: authorIds }, status: 'Approved' })
      .select(
        'userId roleTitle headlineRole sector experienceYears hourlyRate expertise availabilitySlots',
      )
      .lean<ApplicationSource[]>(),
  ]);

  const userMap = new Map(users.map((user) => [String(user._id), user]));
  const applicationMap = new Map(
    applications.map((application) => [String(application.userId), application]),
  );

  return posts.map((post) => {
    const author = toPublicAuthor(
      userMap.get(String(post.author)),
      applicationMap.get(String(post.author)),
      post.sector,
    );

    // For backward compatibility, populate legacy fields from carousel data if available
    const hasCarouselData = post.mediaUrls && post.mediaUrls.length > 0;
    const firstImageIndex = hasCarouselData
      ? post.mediaTypes.findIndex((type) => type === 'image')
      : -1;
    const firstVideoIndex = hasCarouselData
      ? post.mediaTypes.findIndex((type) => type === 'video')
      : -1;

    return {
      id: String(post._id),
      kind: post.kind,
      title: post.title,
      body: post.body,
      sector: post.sector,
      // Legacy fields - populate from carousel or use legacy fields
      imageUrl: hasCarouselData
        ? (firstImageIndex >= 0 ? (post.mediaUrls[firstImageIndex] ?? null) : null)
        : (post.imageUrl ?? null),
      videoPlacement: post.videoPlacement ?? 'feed',
      videoUrl: hasCarouselData
        ? (firstVideoIndex >= 0 ? (post.mediaUrls[firstVideoIndex] ?? null) : null)
        : (post.videoUrl ?? null),
      videoThumbnailUrl: hasCarouselData
        ? (firstVideoIndex >= 0 ? (post.mediaThumbnails[firstVideoIndex] ?? null) : null)
        : (post.videoThumbnailUrl ?? null),
      videoDuration: hasCarouselData
        ? (firstVideoIndex >= 0 ? (post.mediaDurations[firstVideoIndex] ?? null) : null)
        : (post.videoDuration ?? null),
      // New carousel fields
      mediaUrls: post.mediaUrls ?? [],
      mediaTypes: post.mediaTypes ?? [],
      mediaDurations: post.mediaDurations ?? [],
      mediaThumbnails: post.mediaThumbnails ?? [],
      author,
      // Counters are maintained on every transition; fall back to array
      // lengths for legacy posts written before counters existed.
      likeCount: post.likeCount > 0 ? post.likeCount : post.likes.length,
      commentCount: post.commentCount > 0 ? post.commentCount : post.comments.length,
      bookmarkCount: post.bookmarkCount > 0 ? post.bookmarkCount : post.bookmarks.length,
      shareCount: post.shareCount ?? 0,
      liked: post.likes.some((id) => String(id) === viewerId),
      bookmarked: post.bookmarks.some((id) => String(id) === viewerId),
      isMine: String(post.author) === viewerId,
      // Feed payloads carry only the most recent comments; older pages load
      // via GET /posts/:id/comments so a viral post stays cheap to render.
      commentsTruncated: post.comments.length > FEED_COMMENT_LIMIT,
      comments: post.comments.slice(-FEED_COMMENT_LIMIT).map((comment) => {
        const commentAuthor = userMap.get(String(comment.author));
        return {
          id: String(comment._id),
          body: comment.body,
          createdAt: comment.createdAt,
          editedAt: comment.editedAt ?? null,
          author: {
            id: String(comment.author),
            name: commentAuthor?.name ?? 'LYNQQ member',
            avatarUrl: commentAuthor?.avatarUrl ?? null,
          },
        };
      }),
      createdAt: post.createdAt,
    };
  });
}

function formatVideoDuration(seconds: number): string {
  const totalSeconds = Math.max(1, Math.round(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remainder = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

export async function createPost(
  authorId: string,
  input: CreatePostInput,
  files: PostUploadFiles = {},
): Promise<PublicPost> {
  const { images = [], videos = [] } = files;

  // SECURITY: publishing requires an admin-approved mentor application —
  // a mentor role obtained any other way (legacy self-selected signup)
  // cannot publish until approved. Admins are exempt.
  const author = await User.findById(authorId).select('role').lean<{ role: UserRole } | null>();
  if (!author) throw AppError.notFound('Author not found.');
  if (author.role !== 'admin') {
    const approved = await ProfessionalApplication.exists({
      userId: authorId,
      status: 'Approved',
    });
    if (!approved) {
      throw AppError.forbidden(
        'Only approved mentors can publish. Complete your mentor application and wait for admin approval.',
      );
    }
  }

  // Validation
  const totalFiles = images.length + videos.length;

  if (totalFiles === 0 && input.kind === 'video') {
    throw AppError.validation('Video posts require at least one media file.', {
      files: 'Upload at least one image or video.',
    });
  }

  if (totalFiles > 10) {
    throw AppError.validation('Posts can include up to 10 media items.', {
      files: 'Remove some files. Maximum 10 media items per post.',
    });
  }

  // Validate individual file sizes
  for (const image of images) {
    if (image.size === 0) {
      throw AppError.validation('One of the images is empty. Choose another file.');
    }
    if (image.size > MAX_POST_IMAGE_BYTES) {
      throw AppError.validation('All images must be 6 MB or smaller.');
    }
  }

  for (const video of videos) {
    if (video.size === 0) {
      throw AppError.validation('One of the videos is empty. Choose another file.');
    }
    if (video.size > MAX_POST_VIDEO_BYTES) {
      throw AppError.validation('All videos must be 60 MB or smaller.');
    }
  }

  // Validate total upload size
  const totalSize = [...images, ...videos].reduce((sum, file) => sum + file.size, 0);
  if (totalSize > MAX_TOTAL_UPLOAD_BYTES) {
    throw AppError.validation(
      'Total upload size must be 100 MB or smaller. Remove some files or compress them.',
    );
  }

  // Prepare files for batch upload
  const filesToUpload = [
    ...images.map((img) => ({ buffer: img.buffer, mimetype: img.mimetype, type: 'image' as const })),
    ...videos.map((vid) => ({ buffer: vid.buffer, mimetype: vid.mimetype, type: 'video' as const })),
  ];

  let uploadedMedia: UploadedMediaItem[] = [];

  try {
    // Upload all media in parallel with automatic rollback on failure
    if (filesToUpload.length > 0) {
      uploadedMedia = await uploadPostMedia(authorId, filesToUpload);
    }

    // Extract data for database storage
    const mediaUrls = uploadedMedia.map((item) => item.url);
    const mediaPublicIds = uploadedMedia.map((item) => item.publicId);
    const mediaTypes = uploadedMedia.map((item) => item.type);
    const mediaDurations = uploadedMedia.map((item) =>
      item.durationSeconds !== null ? formatVideoDuration(item.durationSeconds) : '',
    );
    const mediaThumbnails = uploadedMedia.map((item) => item.thumbnailUrl);

    // Legacy field population for backward compatibility
    const firstImage = uploadedMedia.find((item) => item.type === 'image');
    const firstVideo = uploadedMedia.find((item) => item.type === 'video');

    const created = await Post.create({
      author: new Types.ObjectId(authorId),
      kind: input.kind,
      title: input.title,
      body: input.body,
      sector: input.sector,

      // Legacy single-media fields
      imageUrl: firstImage?.url ?? null,
      imagePublicId: firstImage?.publicId ?? null,
      videoUrl: firstVideo?.url ?? null,
      videoPublicId: firstVideo?.publicId ?? null,
      videoThumbnailUrl: firstVideo?.thumbnailUrl ?? null,
      videoDuration: firstVideo?.durationSeconds
        ? formatVideoDuration(firstVideo.durationSeconds)
        : null,
      videoPlacement: input.kind === 'video' ? input.videoPlacement ?? 'feed' : 'feed',

      // New carousel fields
      mediaUrls,
      mediaPublicIds,
      mediaTypes,
      mediaDurations,
      mediaThumbnails,

      likes: [],
      bookmarks: [],
      comments: [],
    });

    const [post] = await hydratePosts(
      [created.toObject() as unknown as PostRecord],
      authorId,
    );
    return post!;
  } catch (error) {
    // Clean up Cloudinary assets if database operation fails
    if (uploadedMedia.length > 0) {
      await deletePostMedia(
        uploadedMedia.map((item) => ({
          publicId: item.publicId,
          type: item.type,
        })),
      );
    }
    throw error;
  }
}

export async function listPosts(
  query: PostListQuery,
  viewerId: string,
): Promise<{ items: PublicPost[]; nextCursor: string | null }> {
  const filter: Record<string, unknown> = {};

  if (query.author === 'me') {
    filter.author = new Types.ObjectId(viewerId);
  } else if (query.author) {
    filter.author = new Types.ObjectId(query.author);
  }
  if (query.sector) filter.sector = query.sector;
  if (query.saved === '1') filter.bookmarks = new Types.ObjectId(viewerId);
  // Profile-only demos live on the mentor profile, never in the home feed or saved list.
  if (!query.author || query.saved === '1') {
    filter.videoPlacement = { $ne: 'profile' };
  }
  if (query.before && query.sort !== 'top') {
    filter._id = { $lt: new Types.ObjectId(query.before) };
  }

  // "top" ranks by the denormalized like counter (indexed); it is a single
  // ranked page without cursor pagination.
  const documents = await Post.find(filter)
    .sort(query.sort === 'top' ? { likeCount: -1, _id: -1 } : { _id: -1 })
    .limit(query.sort === 'top' ? query.limit : query.limit + 1)
    .lean();

  const hasMore = query.sort !== 'top' && documents.length > query.limit;
  const page = hasMore ? documents.slice(0, query.limit) : documents;
  const items = await hydratePosts(page as unknown as PostRecord[], viewerId);

  return {
    items,
    nextCursor: hasMore ? (items[items.length - 1]?.id ?? null) : null,
  };
}

export async function getPost(postId: string, viewerId: string): Promise<PublicPost> {
  const post = await Post.findById(postId).lean();
  if (!post) throw AppError.notFound('Post not found.');

  const [result] = await hydratePosts([post as unknown as PostRecord], viewerId);
  return result!;
}

export async function toggleLike(
  postId: string,
  userId: string,
): Promise<{ liked: boolean; likeCount: number }> {
  const userIdValue = new Types.ObjectId(userId);

  // Atomic pull keeps concurrent taps consistent instead of read-modify-write races.
  const unliked = await Post.findOneAndUpdate(
    { _id: postId, likes: userIdValue },
    { $pull: { likes: userIdValue } },
    { new: true },
  )
    .select('likes author')
    .lean<{ likes: Types.ObjectId[]; author: Types.ObjectId }>();

  if (unliked) {
    const counts = await bumpCounter(postId, 'likeCount', -1);
    emitEngagement({
      type: 'unlike',
      postId,
      postAuthorId: String(unliked.author),
      actorId: userId,
      counts,
    });
    return { liked: false, likeCount: unliked.likes.length };
  }

  const liked = await Post.findOneAndUpdate(
    { _id: postId },
    { $addToSet: { likes: userIdValue } },
    { new: true },
  )
    .select('likes author')
    .lean<{ likes: Types.ObjectId[]; author: Types.ObjectId }>();

  if (!liked) throw AppError.notFound('Post not found.');
  const counts = await bumpCounter(postId, 'likeCount', 1);
  emitEngagement({
    type: 'like',
    postId,
    postAuthorId: String(liked.author),
    actorId: userId,
    counts,
  });
  return { liked: true, likeCount: liked.likes.length };
}

export async function toggleBookmark(
  postId: string,
  userId: string,
): Promise<{ bookmarked: boolean; bookmarkCount: number }> {
  const userIdValue = new Types.ObjectId(userId);

  const removed = await Post.findOneAndUpdate(
    { _id: postId, bookmarks: userIdValue },
    { $pull: { bookmarks: userIdValue } },
    { new: true },
  )
    .select('bookmarks')
    .lean<{ bookmarks: Types.ObjectId[] }>();

  if (removed) {
    await bumpCounter(postId, 'bookmarkCount', -1);
    return { bookmarked: false, bookmarkCount: removed.bookmarks.length };
  }

  const added = await Post.findOneAndUpdate(
    { _id: postId },
    { $addToSet: { bookmarks: userIdValue } },
    { new: true },
  )
    .select('bookmarks author')
    .lean<{ bookmarks: Types.ObjectId[]; author: Types.ObjectId }>();

  if (!added) throw AppError.notFound('Post not found.');
  const counts = await bumpCounter(postId, 'bookmarkCount', 1);
  emitEngagement({
    type: 'bookmark',
    postId,
    postAuthorId: String(added.author),
    actorId: userId,
    counts,
  });
  return { bookmarked: true, bookmarkCount: added.bookmarks.length };
}

export async function addComment(
  postId: string,
  userId: string,
  body: string,
): Promise<PublicPostComment> {
  const commentId = new Types.ObjectId();
  const createdAt = new Date();

  // $push keeps concurrent comments from overwriting each other via a document save.
  const updated = await Post.findOneAndUpdate(
    { _id: postId },
    {
      $push: {
        comments: {
          _id: commentId,
          author: new Types.ObjectId(userId),
          body,
          editedAt: null,
          createdAt,
        },
      },
    },
    { new: false },
  )
    .select('author')
    .lean<{ author: Types.ObjectId }>();

  if (!updated) throw AppError.notFound('Post not found.');
  const counts = await bumpCounter(postId, 'commentCount', 1);

  const author = await User.findById(userId).select('name avatarUrl').lean();
  const newComment: PublicPostComment = {
    id: String(commentId),
    body,
    createdAt,
    editedAt: null,
    author: {
      id: userId,
      name: author?.name ?? 'LYNQQ member',
      avatarUrl: author?.avatarUrl ?? null,
    },
  };
  emitEngagement({
    type: 'comment',
    postId,
    postAuthorId: String(updated.author),
    actorId: userId,
    counts,
    comment: newComment,
  });

  return newComment;
}

export async function deleteComment(
  postId: string,
  commentId: string,
  userId: string,
  role: UserRole,
): Promise<void> {
  const post = await Post.findById(postId).select('author comments._id comments.author').lean();
  if (!post) throw AppError.notFound('Post not found.');

  const comment = post.comments.find((item) => String(item._id) === commentId);
  if (!comment) throw AppError.notFound('Comment not found.');

  const canDelete =
    String(comment.author) === userId || String(post.author) === userId || role === 'admin';
  if (!canDelete) throw AppError.forbidden('You can only delete your own comments.');

  const result = await Post.updateOne(
    { _id: postId },
    { $pull: { comments: { _id: new Types.ObjectId(commentId) } } },
  );
  if (result.modifiedCount === 0) {
    throw AppError.notFound('Comment not found.');
  }
  const counts = await bumpCounter(postId, 'commentCount', -1);
  emitEngagement({
    type: 'comment-deleted',
    postId,
    postAuthorId: String(post.author),
    actorId: userId,
    counts,
    commentId,
  });
}

/** Records a share, bumps the counter and returns the canonical deep link. */
export async function sharePost(
  postId: string,
  userId: string,
): Promise<{ shareCount: number; url: string }> {
  const updated = await Post.findOneAndUpdate(
    { _id: postId },
    { $inc: { shareCount: 1 } },
    { new: true },
  )
    .select('shareCount author')
    .lean<{ shareCount: number; author: Types.ObjectId }>();

  if (!updated) throw AppError.notFound('Post not found.');
  emitEngagement({
    type: 'share',
    postId,
    postAuthorId: String(updated.author),
    actorId: userId,
    counts: await currentCounts(postId),
  });
  const base = env.FRONTEND_URL.replace(/\/+$/, '');
  return { shareCount: updated.shareCount, url: `${base}/?post=${postId}` };
}

/**
 * Paginated comments for one post, oldest first. With `before`, returns the
 * page immediately older than that comment (for "load earlier" in the UI).
 */
export async function listComments(
  postId: string,
  query: { before?: string; limit: number },
): Promise<{ items: PublicPostComment[]; nextCursor: string | null }> {
  const post = await Post.findById(postId).select('comments').lean<PostRecord | null>();
  if (!post) throw AppError.notFound('Post not found.');

  const sorted = [...post.comments].sort((a, b) =>
    a._id.toString() < b._id.toString() ? -1 : a._id.toString() > b._id.toString() ? 1 : 0,
  );
  const older = query.before
    ? sorted.filter((comment) => comment._id.toString() < query.before!)
    : sorted;
  const page = older.slice(-query.limit);
  const nextCursor =
    page.length > 0 && older.length > page.length ? String(page[0]!._id) : null;

  const authorIds = Array.from(new Set(page.map((comment) => String(comment.author))));
  const authors = await User.find({ _id: { $in: authorIds } })
    .select('name avatarUrl')
    .lean<AuthorSource[]>();
  const authorMap = new Map(authors.map((author) => [String(author._id), author]));

  return {
    items: page.map((comment) => ({
      id: String(comment._id),
      body: comment.body,
      createdAt: comment.createdAt,
      editedAt: comment.editedAt ?? null,
      author: {
        id: String(comment.author),
        name: authorMap.get(String(comment.author))?.name ?? 'LYNQQ member',
        avatarUrl: authorMap.get(String(comment.author))?.avatarUrl ?? null,
      },
    })),
    nextCursor,
  };
}

/** Edits one of the caller's own comments (author only, within the edit window). */
export async function editComment(
  postId: string,
  commentId: string,
  userId: string,
  body: string,
): Promise<PublicPostComment> {
  const post = await Post.findById(postId).select('comments').lean<PostRecord | null>();
  if (!post) throw AppError.notFound('Post not found.');

  const comment = post.comments.find((item) => String(item._id) === commentId);
  if (!comment) throw AppError.notFound('Comment not found.');
  if (String(comment.author) !== userId) {
    throw AppError.forbidden('You can only edit your own comments.');
  }

  const editedAt = new Date();
  const result = await Post.updateOne(
    { _id: postId, 'comments._id': new Types.ObjectId(commentId) },
    { $set: { 'comments.$.body': body, 'comments.$.editedAt': editedAt } },
  );
  if (result.modifiedCount === 0) {
    throw AppError.notFound('Comment not found.');
  }

  const author = await User.findById(userId).select('name avatarUrl').lean();
  return {
    id: commentId,
    body,
    createdAt: comment.createdAt,
    editedAt,
    author: {
      id: userId,
      name: author?.name ?? 'LYNQQ member',
      avatarUrl: author?.avatarUrl ?? null,
    },
  };
}

export async function deletePost(
  postId: string,
  userId: string,
  role: UserRole,
): Promise<void> {
  const post = await Post.findById(postId).select('+imagePublicId +videoPublicId +mediaPublicIds mediaTypes');
  if (!post) throw AppError.notFound('Post not found.');

  if (String(post.author) !== userId && role !== 'admin') {
    throw AppError.forbidden('You can only delete your own posts.');
  }

  await post.deleteOne();

  // Best-effort cleanup for both legacy and new media fields
  if (post.mediaPublicIds && post.mediaPublicIds.length > 0) {
    // New carousel posts
    const mediaItems = post.mediaPublicIds.map((publicId, i) => ({
      publicId,
      type: post.mediaTypes[i] as 'image' | 'video',
    }));
    await deletePostMedia(mediaItems);
  } else {
    // Legacy single-media posts
    if (post.imagePublicId) {
      await deletePostImage(post.imagePublicId);
    }
    if (post.videoPublicId) {
      await deletePostVideo(post.videoPublicId);
    }
  }
}
