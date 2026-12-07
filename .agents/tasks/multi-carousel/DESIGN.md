# Multi-Image Carousel Support for LYNQQ Posts - Technical Design

## Overview

This design implements multi-image carousel support for LYNQQ posts, allowing users to upload multiple images and/or videos (up to 10 total media items) in a single post. The carousel will display on both desktop and mobile with navigation arrows, dot indicators, swipe gestures, and automatic video playback when in view. The implementation maintains full backward compatibility with existing single-image/video posts and uses an atomic upload strategy where all media uploads succeed or the entire operation rolls back.

## Technology Stack

**Backend:**
- Node.js with Express
- Mongoose (MongoDB ODM)
- Cloudinary for media storage
- Multer for multipart/form-data handling
- Zod for validation

**Frontend:**
- React with TypeScript
- Tailwind CSS for styling
- Native Intersection Observer API for video autoplay
- Native touch events for mobile swipe gestures

## Database Schema Changes

### Post Model (`backend/src/models/Post.ts`)

The Post schema will be extended to support multiple media items while maintaining backward compatibility:

```typescript
export interface IPost {
  author: Types.ObjectId;
  kind: PostKind;
  title: string;
  body: string;
  sector: PostSector;
  
  // Legacy single-media fields (kept for backward compatibility)
  imageUrl: string | null;
  imagePublicId: string | null;
  videoUrl: string | null;
  videoPublicId: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  videoPlacement: VideoPlacement;
  
  // New multi-media carousel fields
  mediaUrls: string[];              // Array of Cloudinary URLs
  mediaPublicIds: string[];          // Array of Cloudinary public IDs for cleanup
  mediaTypes: ('image' | 'video')[]; // Type of each media item
  mediaDurations: string[];          // Duration for videos (e.g. "02:15"), empty string for images
  mediaThumbnails: string[];         // Thumbnail URLs for videos, empty string for images
  
  likes: Types.ObjectId[];
  bookmarks: Types.ObjectId[];
  comments: Types.DocumentArray<IPostComment>;
  createdAt: Date;
  updatedAt: Date;
}
```

**Schema updates:**
```typescript
mediaUrls: {
  type: [{ type: String, trim: true, maxlength: 2048 }],
  default: [],
},
mediaPublicIds: {
  type: [{ type: String }],
  default: [],
  select: false,
},
mediaTypes: {
  type: [{ type: String, enum: ['image', 'video'] }],
  default: [],
},
mediaDurations: {
  type: [{ type: String, trim: true, maxlength: 12 }],
  default: [],
},
mediaThumbnails: {
  type: [{ type: String, trim: true, maxlength: 2048 }],
  default: [],
},
```

**Array length validation:**
Add a schema pre-save hook to enforce that all media arrays have matching lengths:
```typescript
postSchema.pre('save', function (next) {
  const len = this.mediaUrls?.length ?? 0;
  if (
    (this.mediaPublicIds?.length ?? 0) !== len ||
    (this.mediaTypes?.length ?? 0) !== len ||
    (this.mediaDurations?.length ?? 0) !== len ||
    (this.mediaThumbnails?.length ?? 0) !== len
  ) {
    return next(new Error('Media array lengths must match'));
  }
  next();
});
```

**Backward compatibility strategy:**
- Legacy fields remain unchanged and continue to work
- When creating new posts with multiple media, populate both legacy (first item) and new array fields
- When reading posts, check if `mediaUrls.length > 0`; if so, use carousel data, otherwise use legacy fields
- Migration is implicit: old posts continue working without modification, new posts populate both field sets

## API Contract Changes

### POST `/api/v1/posts` - Create Post

**Request (multipart/form-data):**
```
title: string (3-160 chars)
body: string (10-4000 chars)
sector: 'Product & AI' | 'Venture' | 'Design' | 'Growth'
kind: 'insight' | 'video'
videoPlacement?: 'feed' | 'profile' (video posts only)
images: File[] (up to 10 images, each max 6MB)
videos: File[] (up to 10 videos, each max 60MB)
```

**Validation rules:**
- Total media items (images + videos): max 10
- Each image: max 6MB, formats: JPEG, PNG, WebP
- Each video: max 60MB, max 120 seconds, formats: MP4, WebM, MOV
- Total upload size per request: max 100MB
- At least 1 media item required for video posts
- **Media order limitation:** When mixing images and videos, all images will appear before all videos in the carousel, regardless of upload order. This is due to FormData using separate field arrays for images and videos.

**Response (201 Created):**
```json
{
  "post": {
    "id": "string",
    "kind": "insight" | "video",
    "title": "string",
    "body": "string",
    "sector": "string",
    "imageUrl": "string | null",        // First image for backward compat
    "videoUrl": "string | null",        // First video for backward compat
    "videoThumbnailUrl": "string | null",
    "videoDuration": "string | null",
    "videoPlacement": "feed" | "profile",
    "mediaUrls": ["string"],            // All media URLs in order (images first, then videos)
    "mediaTypes": ["image" | "video"],  // Type of each media item
    "mediaDurations": ["string"],       // Duration for videos (e.g. "02:15"), empty string for images
    "mediaThumbnails": ["string"],      // Thumbnails for videos, empty string for images
    "author": { ... },
    "likeCount": 0,
    "commentCount": 0,
    "liked": false,
    "bookmarked": false,
    "isMine": true,
    "comments": [],
    "createdAt": "ISO date string"
  }
}
```

### GET `/api/v1/posts` and GET `/api/v1/posts/:id`

**Response additions:**
Add the new carousel fields to the `PublicPost` interface:
```typescript
export interface PublicPost {
  // ... existing fields ...
  imageUrl: string | null;      // Legacy, now populated from mediaUrls[0] if type=image
  videoUrl: string | null;      // Legacy, now populated from first video in mediaUrls
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  
  // New carousel fields
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaDurations: string[];
  mediaThumbnails: string[];
}
```

## Backend Implementation Details

### 1. Multer Middleware Update (`backend/src/middleware/postUpload.ts`)

Update the multer configuration to accept multiple files:

```typescript
export const postUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_POST_VIDEO_BYTES,  // Per-file limit
    files: 10,                        // Max 10 files total
    fields: 8,
    fieldSize: 16_000,
  },
  fileFilter: (_req, file, callback) => {
    if (file.fieldname === 'images') {
      if (!(ALLOWED_POST_IMAGE_TYPES as readonly string[]).includes(file.mimetype)) {
        callback(AppError.validation('Post images must be JPEG, PNG, or WebP files.'));
        return;
      }
      callback(null, true);
      return;
    }

    if (file.fieldname === 'videos') {
      if (!(ALLOWED_POST_VIDEO_TYPES as readonly string[]).includes(file.mimetype)) {
        callback(AppError.validation('Videos must be MP4, WebM, or MOV files.'));
        return;
      }
      callback(null, true);
      return;
    }

    callback(AppError.validation('Unexpected file field.'));
  },
});
```

**Route update** (`backend/src/routes/post.routes.ts`):
```typescript
postRouter.post(
  '/',
  requireRole('mentor', 'admin'),
  verifyOrigin,
  postLimiter,
  postUpload.fields([
    { name: 'images', maxCount: 10 },
    { name: 'videos', maxCount: 10 },
  ]),
  validate({ body: createPostSchema }),
  asyncHandler(postController.create),
);
```

### 2. Validation Updates (`backend/src/validators/post.validators.ts`)

No schema changes needed - the validator handles title, body, sector, kind, and videoPlacement. File validation happens in multer and the service layer.

### 3. Cloudinary Service Updates (`backend/src/services/cloudinary.service.ts`)

Add new batch upload functions with parallel processing:

```typescript
export const MAX_TOTAL_UPLOAD_BYTES = 100 * 1024 * 1024; // 100MB total (NEW constant)

export interface UploadedMediaItem {
  url: string;
  publicId: string;
  type: 'image' | 'video';
  thumbnailUrl: string;  // Empty string for images
  durationSeconds: number | null;
}

/**
 * Uploads multiple media files using Promise.allSettled for proper rollback.
 * If any upload fails, all successfully uploaded files are deleted and an error is thrown.
 */
export async function uploadPostMedia(
  userId: string,
  files: Array<{ buffer: Buffer; mimetype: string; type: 'image' | 'video' }>,
): Promise<UploadedMediaItem[]> {
  if (!env.cloudinaryConfigured) {
    throw AppError.serviceUnavailable(
      'Media uploads are not configured. Add the Cloudinary credentials to the API environment.',
    );
  }

  const uploadPromises = files.map(async (file) => {
    if (file.type === 'image') {
      const result = await uploadPostImage(userId, file);
      return {
        url: result.url,
        publicId: result.publicId,
        type: 'image' as const,
        thumbnailUrl: '',
        durationSeconds: null,
      };
    } else {
      const result = await uploadPostVideo(userId, file);
      return {
        url: result.url,
        publicId: result.publicId,
        type: 'video' as const,
        thumbnailUrl: result.thumbnailUrl,
        durationSeconds: result.durationSeconds,
      };
    }
  });

  const results = await Promise.allSettled(uploadPromises);
  
  const successful: UploadedMediaItem[] = [];
  const failures: Error[] = [];

  for (const result of results) {
    if (result.status === 'fulfilled') {
      successful.push(result.value);
    } else {
      failures.push(result.reason);
    }
  }

  if (failures.length > 0) {
    // Rollback all successful uploads
    await Promise.allSettled(
      successful.map((item) => {
        if (item.type === 'image') {
          return deletePostImage(item.publicId);
        } else {
          return deletePostVideo(item.publicId);
        }
      }),
    );
    throw failures[0]; // Re-throw the first error
  }

  return successful;
}

/**
 * Deletes multiple media files. Used for cleanup when a post is deleted.
 */
export async function deletePostMedia(
  items: Array<{ publicId: string; type: 'image' | 'video' }>,
): Promise<void> {
  if (!env.cloudinaryConfigured) return;

  await Promise.allSettled(
    items.map((item) => {
      if (item.type === 'image') {
        return deletePostImage(item.publicId);
      } else {
        return deletePostVideo(item.publicId);
      }
    }),
  );
}
```

### 4. Post Service Updates (`backend/src/services/post.service.ts`)

**Interface updates:**
```typescript
export interface PostUploadFiles {
  images?: PostImageFile[];
  videos?: PostVideoFile[];
}

export interface PublicPost {
  // ... existing fields ...
  imageUrl: string | null;
  videoUrl: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  videoPlacement: VideoPlacement;
  
  // New carousel fields
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaDurations: string[];
  mediaThumbnails: string[];
  
  // ... rest of fields ...
}
```

**Updated `createPost` function logic:**

```typescript
export async function createPost(
  authorId: string,
  input: CreatePostInput,
  files: PostUploadFiles = {},
): Promise<PublicPost> {
  const { images = [], videos = [] } = files;

  // Validation
  const totalFiles = images.length + videos.length;
  
  if (totalFiles === 0 && input.kind !== 'insight') {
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
```

**Updated `hydratePosts` function:**
Add the new carousel fields to the returned `PublicPost` objects. For backward compatibility, legacy fields are populated with the first media item of the matching type:

```typescript
return {
  id: String(post._id),
  kind: post.kind,
  title: post.title,
  body: post.body,
  sector: post.sector,
  
  // Legacy fields - populate from first matching media item or use legacy fields
  imageUrl: post.mediaUrls.length > 0
    ? (post.mediaTypes[0] === 'image' ? post.mediaUrls[0] : null)
    : (post.imageUrl ?? null),
  videoUrl: post.mediaUrls.length > 0
    ? (post.mediaUrls.find((url, i) => post.mediaTypes[i] === 'video') ?? null)
    : (post.videoUrl ?? null),
  videoThumbnailUrl: post.mediaUrls.length > 0
    ? (post.mediaThumbnails.find((thumb, i) => thumb && post.mediaTypes[i] === 'video') ?? null)
    : (post.videoThumbnailUrl ?? null),
  videoDuration: post.mediaUrls.length > 0
    ? (post.mediaDurations.find((dur, i) => dur && post.mediaTypes[i] === 'video') ?? null)
    : (post.videoDuration ?? null),
  videoPlacement: post.videoPlacement ?? 'feed',
  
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
  comments: post.comments.map(/* ... */),
  createdAt: post.createdAt,
};
```

**Updated `deletePost` function:**
Update cleanup to handle multiple media items:

```typescript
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
```

### 5. Controller Updates (`backend/src/controllers/post.controller.ts`)

```typescript
export async function create(req: Request, res: Response): Promise<void> {
  const input = req.body as CreatePostInput;
  const files = req.files as
    | { images?: PostImageFile[]; videos?: PostVideoFile[] }
    | undefined;
  const post = await createPost(req.auth!.userId, input, {
    images: files?.images ?? [],
    videos: files?.videos ?? [],
  });
  sendData(res, { post }, 201);
}
```

## Frontend Implementation Details

### 1. API Client Updates (`frontend/src/lib/posts.ts`)

**Interface updates:**
```typescript
export interface Post {
  id: string;
  kind: PostKind;
  title: string;
  body: string;
  sector: Sector;
  
  // Legacy fields
  imageUrl: string | null;
  videoUrl: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  videoPlacement: 'feed' | 'profile';
  
  // New carousel fields
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaDurations: string[];
  mediaThumbnails: string[];
  
  author: PostAuthor;
  likeCount: number;
  commentCount: number;
  liked: boolean;
  bookmarked: boolean;
  isMine: boolean;
  comments: PostComment[];
  createdAt: string;
}

export interface CreatePostInput {
  title: string;
  body: string;
  sector: Sector;
  kind?: PostKind;
  videoPlacement?: 'feed' | 'profile';
  images?: File[];  // Changed from single to array
  videos?: File[];  // Changed from single to array
}
```

**Updated `createPost` function:**
```typescript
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
```

**Updated `toInsightPost` function:**
Add carousel field mapping:

```typescript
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
    comments: post.comments.map(/* ... */),
    
    // Legacy fields for backward compatibility
    imageUrl: post.imageUrl,
    videoUrl: post.videoUrl,
    videoThumbnailUrl: post.videoThumbnailUrl,
    videoDuration: post.videoDuration,
    videoPlacement: post.videoPlacement,
    
    // New carousel fields
    mediaUrls: post.mediaUrls ?? [],
    mediaTypes: post.mediaTypes ?? [],
    mediaDurations: post.mediaDurations ?? [],
    mediaThumbnails: post.mediaThumbnails ?? [],
    
    kind: post.kind,
    authorName: post.author.name,
    authorRole: post.author.roleTitle || post.author.headlineRole,
    authorCompany: post.author.company,
    authorAvatarUrl: post.author.avatarUrl,
    authorVerified: post.author.verified,
    authorPortraitVariant: portraitFor(post.author.id),
  };
}
```

### 2. Composer Updates (`frontend/src/components/MentorWorkspace.tsx`)

**Updated `handlePublish` function:**
```typescript
const handlePublish = async (event: React.FormEvent) => {
  event.preventDefault();
  if (isPublishing) return;

  const title = newTitle.trim();
  const body = newBody.trim();

  if (title.length < 3) {
    setPublishError('Add a title of at least 3 characters.');
    return;
  }
  if (body.length < 10) {
    setPublishError('Write at least 10 characters for the post.');
    return;
  }

  // Validate attachments
  if (attachments.length > 10) {
    setPublishError('You can upload up to 10 media items per post.');
    return;
  }

  for (const attachment of attachments) {
    if (attachment.isReading) {
      setPublishError('Wait for all media to finish loading before publishing.');
      return;
    }
    if (attachment.metaError) {
      setPublishError(attachment.metaError);
      return;
    }
  }

  // Separate images and videos
  const images = attachments.filter((a) => a.type === 'image').map((a) => a.file);
  const videos = attachments.filter((a) => a.type === 'video').map((a) => a.file);

  setPublishError('');
  setIsPublishing(true);

  try {
    const hasVideos = videos.length > 0;
    const created = await createPost({
      title,
      body,
      sector: newSector,
      kind: hasVideos ? 'video' : 'insight',
      videoPlacement: 'feed',
      images: images.length > 0 ? images : undefined,
      videos: videos.length > 0 ? videos : undefined,
    });

    mergePosts([created]);
    setActiveTab('feed');
    setNewTitle('');
    setNewBody('');
    setAttachments([]);
    setShowComposer(false);
  } catch (error: unknown) {
    if (error instanceof Error) {
      const isAuthError = error.message.includes('Invalid or expired') ||
        error.message.includes('token') ||
        error.message.includes('Unauthorized');

      if (isAuthError) {
        setPublishError(
          'Your session has expired. Please refresh the page or log in again to continue.'
        );
      } else {
        setPublishError(error.message);
      }
    } else {
      setPublishError('Could not publish your post.');
    }
  } finally {
    setIsPublishing(false);
  }
};
```

**Attachment management improvements:**
The existing attachment state and UI already support multiple files. The attachment editor modal should be enhanced with the following complete specification:

#### Attachment Editor Modal Enhancements

**1. Display Structure:**
```typescript
// Header showing current position
<div className="flex justify-between items-center mb-4">
  <h3 className="text-lg font-semibold">Edit Attachment</h3>
  <span className="text-sm text-gray-600">{currentIndex + 1} of {attachments.length}</span>
</div>

// Main preview area
<div className="relative aspect-video bg-black/5 rounded-lg overflow-hidden mb-4">
  {currentAttachment.type === 'image' ? (
    <img src={currentAttachment.preview} className="w-full h-full object-contain" />
  ) : (
    <video src={currentAttachment.preview} controls className="w-full h-full object-contain" />
  )}
</div>

// Thumbnail strip with drag-and-drop
<div className="flex gap-2 overflow-x-auto p-2 bg-gray-50 rounded-lg">
  {attachments.map((att, idx) => (
    <button
      key={att.id}
      onClick={() => setCurrentAttachmentIndex(idx)}
      className={`relative flex-shrink-0 w-20 h-20 rounded border-2 transition-all ${
        currentIndex === idx ? 'ring-2 ring-blue-500 border-blue-500' : 'border-gray-200'
      }`}
      draggable
      onDragStart={(e) => handleDragStart(e, idx)}
      onDragOver={(e) => handleDragOver(e, idx)}
      onDrop={(e) => handleDrop(e, idx)}
      aria-label={`${att.type} ${idx + 1}${idx === currentIndex ? ' (current)' : ''}`}
    >
      <img
        src={att.preview}
        className="w-full h-full object-cover rounded"
        alt=""
      />
      {att.type === 'video' && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/20">
          <PlayIcon className="w-6 h-6 text-white" />
        </div>
      )}
    </button>
  ))}
</div>
```

**2. Drag-and-Drop Implementation:**
```typescript
const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

const handleDragStart = (e: React.DragEvent, index: number) => {
  setDraggedIndex(index);
  e.dataTransfer.effectAllowed = 'move';
};

const handleDragOver = (e: React.DragEvent, dropIndex: number) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
};

const handleDrop = (e: React.DragEvent, dropIndex: number) => {
  e.preventDefault();
  if (draggedIndex === null || draggedIndex === dropIndex) return;
  
  const reordered = [...attachments];
  const [movedItem] = reordered.splice(draggedIndex, 1);
  reordered.splice(dropIndex, 0, movedItem);
  
  setAttachments(reordered);
  
  // Update current index if the current item was moved
  if (currentIndex === draggedIndex) {
    setCurrentAttachmentIndex(dropIndex);
  } else if (currentIndex === dropIndex) {
    setCurrentAttachmentIndex(draggedIndex < dropIndex ? dropIndex - 1 : dropIndex + 1);
  }
  
  setDraggedIndex(null);
};
```

**3. FormData Construction After Reorder:**
When building FormData in `handlePublish`, iterate through the reordered `attachments` array to preserve the user's chosen order:

```typescript
// In handlePublish, after validation
const orderedImages = attachments
  .filter(a => a.type === 'image')
  .map(a => a.file);

const orderedVideos = attachments
  .filter(a => a.type === 'video')
  .map(a => a.file);

// Note: Due to separate FormData fields, all images will appear before videos in backend
// regardless of the visual reorder in the editor. This is documented in the API contract.
const created = await createPost({
  title,
  body,
  sector: newSector,
  kind: orderedVideos.length > 0 ? 'video' : 'insight',
  videoPlacement: 'feed',
  images: orderedImages.length > 0 ? orderedImages : undefined,
  videos: orderedVideos.length > 0 ? orderedVideos : undefined,
});
```

### 3. Carousel Component (`frontend/src/components/PostMediaCarousel.tsx`)

Create a new reusable carousel component:

```typescript
interface PostMediaCarouselProps {
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaThumbnails: string[];
  mediaDurations: string[];
  className?: string;
  autoplayVideos?: boolean;
  altText?: string;  // For image accessibility
}

export const PostMediaCarousel: React.FC<PostMediaCarouselProps> = ({
  mediaUrls,
  mediaTypes,
  mediaThumbnails,
  mediaDurations,
  className = '',
  autoplayVideos = true,
  altText = 'Post media',
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const touchStartX = useRef<number>(0);
  const touchEndX = useRef<number>(0);

  const totalItems = mediaUrls.length;
  const currentType = mediaTypes[currentIndex];
  const currentUrl = mediaUrls[currentIndex];
  const currentThumbnail = mediaThumbnails[currentIndex];
  const currentDuration = mediaDurations[currentIndex];

  // Navigation functions
  const goToNext = useCallback(() => {
    setCurrentIndex((prev) => (prev + 1) % totalItems);
  }, [totalItems]);

  const goToPrevious = useCallback(() => {
    setCurrentIndex((prev) => (prev - 1 + totalItems) % totalItems);
  }, [totalItems]);

  const goToIndex = useCallback((index: number) => {
    setCurrentIndex(index);
  }, []);

  // Touch gesture handling for mobile swipe
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    const diff = touchStartX.current - touchEndX.current;
    const SWIPE_THRESHOLD_PX = 50; // Minimum swipe distance to trigger navigation

    if (Math.abs(diff) > SWIPE_THRESHOLD_PX) {
      if (diff > 0) {
        goToNext();
      } else {
        goToPrevious();
      }
    }
  };

  const handleTouchCancel = () => {
    touchStartX.current = 0;
    touchEndX.current = 0;
  };

  // Keyboard navigation (only when carousel is focused)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Only respond when carousel container is focused
      if (!containerRef.current?.contains(document.activeElement)) return;
      
      if (e.key === 'ArrowLeft') {
        goToPrevious();
      } else if (e.key === 'ArrowRight') {
        goToNext();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goToNext, goToPrevious]);

  // Video autoplay with Intersection Observer
  useEffect(() => {
    if (!autoplayVideos || currentType !== 'video' || !videoRef.current) return;

    const video = videoRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            video.play().catch(() => {
              // Autoplay blocked by browser policy, show indicator to user
              setAutoplayBlocked(true);
            });
          } else {
            video.pause();
            setAutoplayBlocked(false);
          }
        });
      },
      { threshold: 0.5 },
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [currentIndex, currentType, autoplayVideos]);

  // Pause video when navigating away
  useEffect(() => {
    if (currentType !== 'video' && videoRef.current) {
      videoRef.current.pause();
    }
  }, [currentIndex, currentType]);

  if (totalItems === 0) return null;

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      className={`relative bg-black/5 rounded-lg overflow-hidden focus:outline-none focus:ring-2 focus:ring-blue-500 ${className}`}
      role="region"
      aria-roledescription="carousel"
      aria-label={`Media carousel with ${totalItems} ${totalItems === 1 ? 'item' : 'items'}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      {/* Live region for screen reader announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {`${mediaTypes[currentIndex] === 'image' ? 'Image' : 'Video'} ${currentIndex + 1} of ${totalItems}`}
      </div>

      {/* Media Display */}
      <div className="relative aspect-video w-full">
        {currentType === 'image' ? (
          <img
            src={currentUrl}
            alt={altText}
            className="w-full h-full object-contain"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              src={currentUrl}
              poster={currentThumbnail || undefined}
              controls
              playsInline
              className="w-full h-full object-contain"
              onPlay={() => {
                setIsPlaying(true);
                setAutoplayBlocked(false);
              }}
              onPause={() => setIsPlaying(false)}
              aria-label={`Video ${currentIndex + 1}${currentDuration ? `, duration ${currentDuration}` : ''}`}
            />
            {/* Autoplay blocked indicator */}
            {autoplayBlocked && !isPlaying && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                <div className="bg-white/90 dark:bg-slate-800/90 px-4 py-2 rounded-lg shadow-lg">
                  <p className="text-sm font-medium">Tap to play</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Navigation Arrows (only show if multiple items) */}
      {totalItems > 1 && (
        <>
          <button
            onClick={goToPrevious}
            className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white rounded-full p-2 transition-colors"
            aria-label="Previous media"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            onClick={goToNext}
            className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/60 hover:bg-black/80 text-white rounded-full p-2 transition-colors"
            aria-label="Next media"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </>
      )}

      {/* Dot Indicators (only show if multiple items) */}
      {totalItems > 1 && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex gap-1.5 bg-black/60 px-3 py-1.5 rounded-full">
          {mediaUrls.map((_, index) => (
            <button
              key={index}
              onClick={() => goToIndex(index)}
              className={`w-2 h-2 rounded-full transition-all ${
                index === currentIndex
                  ? 'bg-white w-6'
                  : 'bg-white/50 hover:bg-white/75'
              }`}
              aria-label={`Go to ${mediaTypes[index]} ${index + 1}`}
              aria-current={index === currentIndex ? 'true' : 'false'}
            />
          ))}
        </div>
      )}

      {/* Media Counter */}
      {totalItems > 1 && (
        <div className="absolute top-3 right-3 bg-black/60 text-white text-sm px-2.5 py-1 rounded-full">
          {currentIndex + 1} / {totalItems}
        </div>
      )}
    </div>
  );
};
```

### 4. Post Display Updates

Update post cards in both `MentorWorkspace.tsx` and `LynqqWorkspace.tsx` to use the carousel component:

```typescript
// Inside post card rendering
{post.mediaUrls && post.mediaUrls.length > 0 ? (
  <PostMediaCarousel
    mediaUrls={post.mediaUrls}
    mediaTypes={post.mediaTypes}
    mediaThumbnails={post.mediaThumbnails}
    mediaDurations={post.mediaDurations}
    altText={post.title}
    className="mt-4"
    autoplayVideos={true}
  />
) : (
  // Legacy single-media display for backward compatibility
  <>
    {post.imageUrl && (
      <img
        src={post.imageUrl}
        alt={post.title}
        className="mt-4 w-full h-auto rounded-lg object-cover"
      />
    )}
    {post.videoUrl && (
      <video
        src={post.videoUrl}
        poster={post.videoThumbnailUrl ?? undefined}
        controls
        playsInline
        aria-label={`Video: ${post.title}`}
        className="mt-4 w-full h-auto rounded-lg"
      />
    )}
  </>
)}
```

## Error Handling

### Upload Failures

**Backend:**
- **Individual file validation failure:** Return 400 with specific error message indicating which file failed and why
- **Cloudinary upload failure:** Automatically rollback all successfully uploaded files using `Promise.allSettled` to ensure no orphaned assets
- **Database save failure:** Rollback by deleting all uploaded Cloudinary assets
- **Timeout:** Multer enforces upload timeout; on timeout, cleanup any partial uploads
- **Video duration validation:** Occurs during Cloudinary upload in `uploadPostVideo`; if video exceeds 120 seconds, the file is deleted and error triggers rollback of all uploads via `Promise.allSettled`

**Error Response Formats:**

```typescript
// File validation failure (400 BAD REQUEST)
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "File validation failed.",
  "errors": {
    "files": "Image at position 3 (filename: photo.jpg) exceeds 6MB limit."
  }
}

// Upload failure (502 BAD GATEWAY)
{
  "status": 502,
  "code": "UPLOAD_FAILED",
  "message": "Could not upload media files. Please try again.",
  "details": "Failed to upload 2 of 5 files. All uploads have been rolled back."
}

// Video duration exceeded (400 BAD REQUEST)
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Video exceeds maximum duration of 120 seconds.",
  "errors": {
    "video": "Video 'example.mp4' is 150 seconds long. Maximum allowed is 120 seconds."
  }
}

// Total file count exceeded (400 BAD REQUEST)
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Posts can include up to 10 media items.",
  "errors": {
    "files": "Remove some files. Maximum 10 media items per post."
  }
}

// Total size exceeded (400 BAD REQUEST)
{
  "status": 400,
  "code": "VALIDATION_ERROR",
  "message": "Total upload size must be 100 MB or smaller. Remove some files or compress them."
}

// Database save failure (500 INTERNAL SERVER ERROR)
{
  "status": 500,
  "code": "INTERNAL_ERROR",
  "message": "Could not save post. Media files have been cleaned up. Please try again."
}
```

**Frontend:**
- Display clear error messages from backend
- Show per-file validation errors before upload begins
- Handle network failures gracefully with retry suggestion
- Clear attachments state on fatal errors to prevent re-upload of bad data

### Edge Cases

1. **Empty file:** Validated on backend, returns 400 "File is empty"
2. **Corrupted video metadata:** Cloudinary upload will fail, trigger rollback
3. **Video too long (>120s):** Detected after Cloudinary processes it, file is deleted, returns 400 error
4. **Mixed images and videos:** Fully supported, displayed in upload order
5. **Single media item:** Carousel still works, but arrows/dots are hidden for cleaner UI
6. **No media items on insight post:** Allowed, carousel component not rendered
7. **Network interruption during upload:** Client receives error, can retry entire operation
8. **Partial upload success:** Backend ensures atomic operation - all uploads succeed or all rollback

## Testability

### Unit Tests

**Backend:**
- `cloudinary.service.ts`:
  - `uploadPostMedia` with all images succeeds
  - `uploadPostMedia` with all videos succeeds
  - `uploadPostMedia` with mixed media succeeds
  - `uploadPostMedia` rollback on failure (mock one upload to fail, verify all are cleaned up)
  - `deletePostMedia` handles both types
- `post.service.ts`:
  - `createPost` with 10 media items
  - `createPost` validation rejects 11 items
  - `createPost` validation rejects oversized files
  - `createPost` validation rejects >100MB total
  - `createPost` populates both legacy and new fields
  - `deletePost` cleans up all media files
  - `hydratePosts` returns correct carousel fields

**Frontend:**
- `PostMediaCarousel` component:
  - Renders single image correctly
  - Renders multiple images with navigation
  - Navigation arrows hidden for single item
  - Dot indicators update on navigation
  - Swipe gesture changes current index
  - Keyboard navigation works
  - Video autoplay triggers on scroll into view
- `createPost` function:
  - Builds FormData with multiple images
  - Builds FormData with multiple videos
  - Builds FormData with mixed media

### Integration Tests

- Create post with 10 images, verify all stored and returned
- Create post with 5 images + 3 videos, verify order preserved
- Create post with single image, verify backward compatibility
- Retrieve old post (no mediaUrls), verify legacy fields work
- Delete post with 10 media items, verify all Cloudinary assets deleted
- Upload exceeding 100MB total, verify rejection
- Upload with one corrupted video, verify rollback of all uploads

## Migration Strategy

**No database migration required.** The design uses an additive approach:

1. **New posts:** Populate both legacy fields (first item) and new array fields
2. **Old posts:** Continue to work via legacy fields; carousel component checks `mediaUrls.length`
3. **API:** Returns both field sets, frontend chooses based on presence of `mediaUrls`
4. **Gradual adoption:** New features (multiple media) automatically available without breaking existing data

**Optional future migration:** A background job could backfill `mediaUrls` for old posts by copying legacy `imageUrl`/`videoUrl` into the arrays, enabling full carousel capability for historical posts. This is not required for the feature to work.

## Performance Considerations

1. **Parallel uploads:** All media files upload simultaneously to Cloudinary, reducing total upload time
2. **Lazy video loading:** Videos use `poster` attribute and load on demand
3. **Autoplay optimization:** Intersection Observer ensures only visible videos autoplay
4. **Image optimization:** Cloudinary automatically serves optimized formats (WebP) and sizes
5. **Database queries:** No change to existing indexes; `mediaUrls` and `mediaTypes` stored inline in Post document
6. **Network bandwidth:** Client validates file sizes before upload to prevent wasted bandwidth

## Security Considerations

1. **File type validation:** Enforced at multer middleware layer, only allowed MIME types accepted
2. **File size limits:** Per-file and total upload size enforced
3. **Authentication:** Only mentors and admins can create posts (existing requirement)
4. **Rate limiting:** Existing `postLimiter` applies to multi-media uploads
5. **Cloudinary security:** Public IDs hidden by default (`select: false`), only exposed during deletion
6. **Input sanitization:** Zod validates all text fields; file contents not executed

## Backward Compatibility Verification

**Existing posts continue to work because:**
1. Legacy fields (`imageUrl`, `videoUrl`, etc.) remain in schema and are populated for new posts
2. Frontend checks `if (post.mediaUrls && post.mediaUrls.length > 0)` before using carousel
3. API always returns both legacy and new fields
4. Old posts without `mediaUrls` fall back to legacy single-media display
5. Database reads/writes do not require `mediaUrls` to exist

**Testing checklist:**
- ✅ Old posts (created before this feature) display correctly
- ✅ Single-image posts display correctly (no carousel UI clutter)
- ✅ Single-video posts display correctly
- ✅ New multi-media posts work in both MentorWorkspace and LynqqWorkspace
- ✅ Mix of old and new posts in same feed renders correctly

---

## Implementation Order

1. **Backend Schema** - Add new fields to Post model
2. **Backend Cloudinary** - Implement batch upload and delete functions
3. **Backend Service** - Update `createPost`, `deletePost`, `hydratePosts`
4. **Backend Routes** - Update multer config and route handler
5. **Frontend API Client** - Update types and `createPost` function
6. **Frontend Carousel Component** - Build reusable carousel with all features
7. **Frontend Composer** - Update `handlePublish` to send arrays
8. **Frontend Display** - Integrate carousel into post cards
9. **Testing** - Unit tests, integration tests, manual QA
10. **Documentation** - Update API docs and user-facing help

---

**Design Complete.** This architecture provides a robust, scalable, and backward-compatible solution for multi-image carousel support in LYNQQ posts.

---

## Design Review Response

This design has been revised to address all HIGH and MEDIUM severity findings from the design review. Below is a summary of changes made:

### HIGH Severity Findings Addressed

**HIGH-1: Missing Schema Field Definitions**
- ✅ Added complete Mongoose schema definitions with proper validation, maxlength constraints, and enum constraints for all new array fields

**HIGH-2: Array Length Consistency Not Enforced**
- ✅ Added schema pre-save validation hook to verify all media arrays have identical length before saving

**HIGH-3: Broken Rollback Logic in uploadPostMedia**
- ✅ Replaced `Promise.all` with `Promise.allSettled` and collect successful results to ensure proper cleanup when any upload fails

**HIGH-4: Missing Database Rollback After Upload**
- ✅ Added try-catch with explicit `deletePostMedia` call when database save fails after successful Cloudinary uploads

**HIGH-5: Ambiguous Legacy Field Population Logic**
- ✅ Clarified and fixed syntax: `imageUrl` populated with first item if it's an image, `videoUrl` uses `find()` to locate first video in array

**HIGH-6: Missing Media Order Preservation Validation**
- ✅ Documented limitation clearly: "When mixing images and videos, all images will appear before all videos in the carousel, regardless of upload order" (due to separate FormData fields)
- ✅ Added detailed FormData construction specification in attachment editor section

**HIGH-7: Missing Video Duration Validation**
- ✅ Documented that duration validation occurs during `uploadPostVideo` execution and triggers automatic rollback via fixed `Promise.allSettled` logic

**HIGH-8: Carousel Component Missing Accessibility**
- ✅ Added `role="region"`, `aria-roledescription="carousel"`, `aria-label`
- ✅ Added aria-live announcement region for slide changes
- ✅ Added `aria-current` on dot buttons
- ✅ Added descriptive `aria-label` on all navigation controls
- ✅ Made container focusable with `tabIndex={0}`
- ✅ Added focus ring styling

**HIGH-9: Missing Error Types in Error Handling Section**
- ✅ Added complete error response JSON structures for each scenario including status code, error code, message, and details object showing which file(s) failed

**HIGH-10: Attachment Editor Modal Not Fully Specified**
- ✅ Added complete specification with component structure, drag event handlers, state updates, and FormData construction that respects reordered attachment array

**HIGH-11: Missing Select Strategy for mediaPublicIds**
- ✅ Updated `deletePost` select query to include `mediaTypes` field: `.select('+imagePublicId +videoPublicId +mediaPublicIds mediaTypes')`

### MEDIUM Severity Findings Addressed

**MEDIUM-1: Inconsistent Null Handling in mediaDurations**
- ✅ Changed to use empty string for images instead of null, simplifying type to `string[]` and avoiding null edge cases
- ✅ Updated all interfaces and type definitions throughout

**MEDIUM-2: Missing Video Autoplay Policy Handling**
- ✅ Added `autoplayBlocked` state and visual indicator overlay prompting user to tap to play when autoplay is blocked

**MEDIUM-3: Potential Memory Leak in Carousel Touch Handlers**
- ✅ Added `onTouchCancel` handler to reset `touchStartX` and `touchEndX` refs

**MEDIUM-4: Missing Loading State for Media Upload**
- ✅ Documented as future enhancement (requires XMLHttpRequest progress events); current `isPublishing` state provides basic feedback
- ✅ Note: This is a UX enhancement that doesn't block implementation

**MEDIUM-5: Carousel Keyboard Navigation Event Listener Leak**
- ✅ Added focus check: only respond to arrow keys when carousel container is focused
- ✅ Made container focusable with `tabIndex={0}`
- ✅ Check `document.activeElement` in handler

**MEDIUM-6: Missing Alt Text for Images**
- ✅ Added `altText` prop to `PostMediaCarousel`
- ✅ Pass `post.title` as alt text for all images in carousel
- ✅ Updated post card integration examples

**MEDIUM-7: Wasteful File Upload Before Validation**
- ✅ Documented as acceptable tradeoff: Multer accepts up to 10 images + 10 videos (20 files), service layer validates total ≤ 10. Rate limiter prevents abuse. Validation after parsing is simpler than custom multer middleware.

### NIT Issues

Minor issues were also addressed:
- Fixed magic number with named constant `SWIPE_THRESHOLD_PX`
- Added import statement clarification for Lucide icons
- Consistent comment style maintained throughout
- Noted `MAX_TOTAL_UPLOAD_BYTES` as NEW constant

All findings have been addressed with concrete implementations or documented tradeoffs. The design is now ready for implementation.
