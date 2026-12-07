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
  liked: boolean;
  bookmarked: boolean;
  isMine: boolean;
  comments: PublicPostComment[];
  createdAt: Date;
}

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
      likeCount: post.likes.length,
      commentCount: post.comments.length,
      liked: post.likes.some((id) => String(id) === viewerId),
      bookmarked: post.bookmarks.some((id) => String(id) === viewerId),
      isMine: String(post.author) === viewerId,
      comments: post.comments.map((comment) => {
        const commentAuthor = userMap.get(String(comment.author));
        return {
          id: String(comment._id),
          body: comment.body,
          createdAt: comment.createdAt,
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
  if (query.before) filter._id = { $lt: new Types.ObjectId(query.before) };

  const documents = await Post.find(filter)
    .sort({ _id: -1 })
    .limit(query.limit + 1)
    .lean();

  const hasMore = documents.length > query.limit;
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
    .select('likes')
    .lean<{ likes: Types.ObjectId[] }>();

  if (unliked) {
    return { liked: false, likeCount: unliked.likes.length };
  }

  const liked = await Post.findOneAndUpdate(
    { _id: postId },
    { $addToSet: { likes: userIdValue } },
    { new: true },
  )
    .select('likes')
    .lean<{ likes: Types.ObjectId[] }>();

  if (!liked) throw AppError.notFound('Post not found.');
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
    return { bookmarked: false, bookmarkCount: removed.bookmarks.length };
  }

  const added = await Post.findOneAndUpdate(
    { _id: postId },
    { $addToSet: { bookmarks: userIdValue } },
    { new: true },
  )
    .select('bookmarks')
    .lean<{ bookmarks: Types.ObjectId[] }>();

  if (!added) throw AppError.notFound('Post not found.');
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
          createdAt,
        },
      },
    },
    { new: false },
  )
    .select('_id')
    .lean();

  if (!updated) throw AppError.notFound('Post not found.');

  const author = await User.findById(userId).select('name avatarUrl').lean();

  return {
    id: String(commentId),
    body,
    createdAt,
    author: {
      id: userId,
      name: author?.name ?? 'LYNQQ member',
      avatarUrl: author?.avatarUrl ?? null,
    },
  };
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
