import mongoose, { Schema, type Model, type Types } from 'mongoose';

export type PostKind = 'insight' | 'video';
export type PostSector = 'Product & AI' | 'Venture' | 'Design' | 'Growth';
/** A feed video is published to the home feed; a profile video lives on the mentor profile only. */
export type VideoPlacement = 'feed' | 'profile';

export interface IPostComment {
  _id: Types.ObjectId;
  author: Types.ObjectId;
  body: string;
  editedAt: Date | null;
  createdAt: Date;
}

export interface IPost {
  author: Types.ObjectId;
  kind: PostKind;
  title: string;
  body: string;
  sector: PostSector;
  // Legacy single-media fields (kept for backward compatibility)
  imageUrl: string | null;
  imagePublicId: string | null;
  videoPlacement: VideoPlacement;
  videoUrl: string | null;
  videoPublicId: string | null;
  videoThumbnailUrl: string | null;
  videoDuration: string | null;
  // New multi-media carousel fields
  mediaUrls: string[];
  mediaPublicIds: string[];
  mediaTypes: ('image' | 'video')[];
  mediaDurations: string[];
  mediaThumbnails: string[];
  likes: Types.ObjectId[];
  bookmarks: Types.ObjectId[];
  comments: Types.DocumentArray<IPostComment>;
  // Denormalized engagement counters (maintained atomically with each
  // transition; arrays above remain the source of truth for membership).
  likeCount: number;
  bookmarkCount: number;
  commentCount: number;
  shareCount: number;
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000,
    },
    editedAt: {
      type: Date,
      default: null,
    },
  },
  {
    _id: true,
    timestamps: { createdAt: true, updatedAt: false },
    versionKey: false,
  },
);

const postSchema = new Schema<IPost>(
  {
    author: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    kind: {
      type: String,
      enum: ['insight', 'video'],
      default: 'insight',
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 160,
    },
    body: {
      type: String,
      required: true,
      trim: true,
      minlength: 10,
      maxlength: 4000,
    },
    sector: {
      type: String,
      enum: ['Product & AI', 'Venture', 'Design', 'Growth'],
      required: true,
    },
    imageUrl: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2048,
    },
    imagePublicId: {
      type: String,
      default: null,
      select: false,
    },
    videoPlacement: {
      type: String,
      enum: ['feed', 'profile'],
      default: 'feed',
      required: true,
    },
    videoUrl: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2048,
    },
    videoPublicId: {
      type: String,
      default: null,
      select: false,
    },
    videoThumbnailUrl: {
      type: String,
      default: null,
      trim: true,
      maxlength: 2048,
    },
    videoDuration: {
      type: String,
      default: null,
      trim: true,
      maxlength: 12,
    },
    // New multi-media carousel fields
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
    likes: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    bookmarks: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    comments: {
      type: [commentSchema],
      default: [],
    },
    likeCount: { type: Number, default: 0, min: 0 },
    bookmarkCount: { type: Number, default: 0, min: 0 },
    commentCount: { type: Number, default: 0, min: 0 },
    shareCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

postSchema.index({ author: 1, _id: -1 });
postSchema.index({ sector: 1, _id: -1 });
postSchema.index({ videoPlacement: 1, _id: -1 });
postSchema.index({ bookmarks: 1 });
postSchema.index({ likeCount: -1, _id: -1 });
postSchema.index({ shareCount: -1, _id: -1 });

// Validate that all media array lengths match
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

export const Post: Model<IPost> =
  mongoose.models.Post ?? mongoose.model<IPost>('Post', postSchema);
