import { useState } from 'react';
import {
  BadgeCheck,
  BarChart3,
  Bookmark,
  Globe,
  MessageSquare,
  MoreHorizontal,
  Play,
  Repeat2,
  Send,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { Expert, InsightPost } from '../data/lynqqCatalog';
import { ExpertAvatar } from './ExpertPortrait';
import { PostMediaCarousel } from './PostMediaCarousel';
import { isRealId, sharePost } from '../lib/posts';

interface ProfilePostCardProps {
  post: InsightPost;
  author: Expert;
  /** Override the author name (e.g. the signed-in mentor's live profile name). */
  authorName?: string;
  /** Override the author headline (e.g. live role/company from the profile). */
  authorRole?: string;
  /** Show the "You" chip when the card belongs to the signed-in user. */
  isOwner?: boolean;
  onLike: () => void;
  onOpen: () => void;
  onDelete?: () => void;
  onBookmark?: () => void;
  /** Override the derived impression count when real analytics exist. */
  impressions?: number;
  className?: string;
}

const MAX_COPY_LENGTH = 200;

/**
 * LinkedIn-style activity card used by the mentor dashboard profile and the
 * member-facing mentor profile. Keeps the author header, copy, media preview,
 * engagement bar and analytics footer consistent everywhere posts are shown.
 */
export const ProfilePostCard: React.FC<ProfilePostCardProps> = ({
  post,
  author,
  authorName,
  authorRole,
  isOwner = false,
  onLike,
  onOpen,
  onDelete,
  onBookmark,
  impressions,
  className = '',
}) => {
  const [expanded, setExpanded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shares, setShares] = useState(post.shares ?? 0);

  const displayName = authorName ?? author.name;
  const displayRole =
    authorRole ??
    `${author.role}${author.company && author.company !== 'Independent' ? ` · ${author.company}` : ''}`;
  const verified = post.authorVerified ?? author.verified;

  const text = post.excerpt;
  const needsTruncation = text.length > MAX_COPY_LENGTH;
  const truncated = needsTruncation
    ? (() => {
        const cut = text.lastIndexOf(' ', MAX_COPY_LENGTH);
        return `${text.slice(0, cut > 0 ? cut : MAX_COPY_LENGTH)}...`;
      })()
    : text;

  const cover =
    post.videoThumbnailUrl ||
    post.mediaThumbnails?.find((thumbnail) => Boolean(thumbnail)) ||
    post.imageUrl ||
    post.mediaUrls?.[0] ||
    null;
  const mediaCount = post.mediaUrls?.length ?? (cover ? 1 : 0);
  const mediaUrls = post.mediaUrls?.length
    ? post.mediaUrls
    : post.videoUrl
      ? [post.videoUrl]
      : post.imageUrl
        ? [post.imageUrl]
        : [];
  const mediaTypes: ('image' | 'video')[] =
    post.mediaUrls?.length && post.mediaTypes?.length
      ? post.mediaTypes
      : post.kind === 'video'
        ? ['video']
        : ['image'];
  const mediaThumbnails = post.mediaThumbnails?.length
    ? post.mediaThumbnails
    : post.videoThumbnailUrl
      ? [post.videoThumbnailUrl]
      : [];
  const mediaDurations = post.mediaDurations?.length
    ? post.mediaDurations
    : post.videoDuration
      ? [post.videoDuration]
      : [];
  const hasMultiMedia = mediaUrls.length > 1;
  const impressionCount =
    impressions ?? Math.max(60 + post.likes * 17 + post.comments.length * 9, 60);
  const hasMenu = Boolean(onDelete || onBookmark);

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/?post=${post.id}`;
    let channel: 'native' | 'copy' | undefined;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: post.title, text: post.excerpt, url: shareUrl });
        channel = 'native';
      } catch {
        return; // Sharing was dismissed.
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareUrl);
        channel = 'copy';
      } catch {
        return; // Clipboard unavailable.
      }
    }
    if (!isRealId(post.id)) return;
    setShares((prev) => prev + 1);
    try {
      const result = await sharePost(post.id, channel);
      setShares(result.shareCount);
    } catch {
      setShares((prev) => Math.max(0, prev - 1));
    }
  };

  return (
    <article
      className={`relative rounded-2xl border border-[#0A131A]/20 bg-white p-4 shadow-sm transition-shadow hover:shadow-[0_8px_24px_rgba(10,19,26,0.08)] dark:border-white/10 dark:bg-[#0B1020] dark:hover:shadow-none sm:p-5 ${className}`}
    >
      {/* Author header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-[#0A131A]/15 dark:border-white/10">
            <ExpertAvatar
              variant={author.portraitVariant}
              avatarUrl={author.avatarUrl}
              alt={displayName}
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate font-display text-sm font-bold text-[#0A131A] dark:text-white">
                {displayName}
              </span>
              {verified && (
                <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-[#0070FF]" aria-hidden="true" />
              )}
              {isOwner && (
                <span className="shrink-0 rounded-full border border-[#0A131A]/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:border-white/15 dark:text-slate-400">
                  You
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
              {displayRole}
            </p>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
              <span>{post.timeLabel}</span>
              <span aria-hidden="true">·</span>
              <Globe className="h-3 w-3" aria-hidden="true" />
            </p>
          </div>
        </div>

        {hasMenu && (
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="Post options"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        )}
      </div>

      {menuOpen && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute right-3 top-12 z-30 w-48 rounded-xl border border-[#0A131A]/15 bg-white p-1.5 shadow-xl dark:border-white/15 dark:bg-[#0D1426]">
            {onBookmark && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onBookmark();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-[#0A131A] hover:bg-slate-100 dark:text-white dark:hover:bg-white/10"
              >
                <Bookmark className={`h-3.5 w-3.5 ${post.bookmarked ? 'fill-current' : ''}`} aria-hidden="true" />
                {post.bookmarked ? 'Remove from saved' : 'Save post'}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDelete();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-500/10 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Delete post
              </button>
            )}
          </div>
        </>
      )}

      {/* Post copy */}
      <div className="mt-3">
        <h3 className="font-display text-sm font-bold leading-snug text-[#0A131A] dark:text-white">
          {post.title}
        </h3>
        <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#0A131A]/90 dark:text-slate-200">
          {expanded || !needsTruncation ? text : truncated}
        </p>
        {needsTruncation && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="mt-1 text-sm font-medium text-slate-500 hover:text-[#0070FF] dark:text-slate-400 dark:hover:text-[#73EBFF]"
          >
            {expanded ? 'Show less' : '… more'}
          </button>
        )}
      </div>

      {/* Media */}
      {hasMultiMedia ? (
        <PostMediaCarousel
          mediaUrls={mediaUrls}
          mediaTypes={mediaTypes}
          mediaThumbnails={mediaThumbnails}
          mediaDurations={mediaDurations}
          altText={post.title}
          className="mt-3 border border-[#0A131A]/15 dark:border-white/10"
        />
      ) : (cover || post.kind === 'video') && (
        <button
          type="button"
          onClick={onOpen}
          className="relative mt-3 block w-full overflow-hidden rounded-xl border border-[#0A131A]/15 bg-black dark:border-white/10"
        >
          {cover ? (
            <img
              src={cover}
              alt=""
              loading="lazy"
              decoding="async"
              className="aspect-[4/3] w-full object-cover"
            />
          ) : post.kind === 'video' && post.videoUrl ? (
            <video
              src={post.videoUrl}
              muted
              playsInline
              loop
              preload="metadata"
              className="aspect-[4/3] w-full object-cover"
            />
          ) : (
            <div className="flex aspect-[4/3] w-full items-center justify-center bg-[#0B1020]">
              <Play className="h-10 w-10 text-white/80" aria-hidden="true" />
            </div>
          )}

          {post.kind === 'video' && (
            <>
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
                  <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
                </span>
              </span>
              {post.videoDuration && (
                <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
                  {post.videoDuration}
                </span>
              )}
            </>
          )}

          {mediaCount > 1 && (
            <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-white">
              1/{mediaCount}
            </span>
          )}
        </button>
      )}

      {/* Action bar */}
      <div className="mt-3 flex items-center justify-between border-t border-[#0A131A]/10 pt-2 dark:border-white/10">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onLike}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs font-medium tabular-nums transition-colors ${post.liked
              ? 'text-[#0070FF] dark:text-[#66B2FF]'
              : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5'
              }`}
          >
            <ThumbsUp className={`h-4 w-4 ${post.liked ? 'fill-current' : ''}`} aria-hidden="true" />
            <span>{post.likes}</span>
          </button>
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"
          >
            <MessageSquare className="h-4 w-4" aria-hidden="true" />
            <span>{post.commentCount ?? post.comments.length}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share post"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            <span>{shares}</span>
          </button>
        </div>
      </div>

      {/* Analytics footer */}
      <div className="mt-2 flex items-center justify-between border-t border-[#0A131A]/10 pt-2 text-[11px] dark:border-white/10">
        <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
          <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="tabular-nums">{impressionCount.toLocaleString()}</span> impressions
        </span>
        <button
          type="button"
          onClick={onOpen}
          className="font-semibold text-[#0070FF] hover:underline dark:text-[#66B2FF]"
        >
          View analytics
        </button>
      </div>
    </article>
  );
};
