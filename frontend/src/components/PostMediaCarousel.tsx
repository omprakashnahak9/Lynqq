import { ChevronLeft, ChevronRight, Play, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

interface PostMediaCarouselProps {
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaThumbnails: string[];
  mediaDurations: string[];
  className?: string;
  autoplayVideos?: boolean;
  altText?: string;
}

type PostMediaProps = PostMediaCarouselProps;

/**
 * Entry point.
 * - 1 attachment  → inline player (no grid needed)
 * - 2–5           → dedicated LinkedIn-style grid per count
 * - 6+            → hero image + row of three with a "+N" overlay
 */
export const PostMediaCarousel: React.FC<PostMediaCarouselProps> = (props) => {
  const total = props.mediaUrls.length;

  if (total === 0) return null;
  if (total === 1) return <MediaCarousel {...props} />;
  return <LinkedInMediaGrid {...props} />;
};

/* -------------------------------------------------------------------------- */
/*                               Carousel view                                */
/* -------------------------------------------------------------------------- */

const MediaCarousel: React.FC<PostMediaCarouselProps> = ({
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
    touchStartX.current = e.touches[0]!.clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0]!.clientX;
  };

  const handleTouchEnd = () => {
    const diff = touchStartX.current - touchEndX.current;
    const SWIPE_THRESHOLD_PX = 50;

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

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!containerRef.current?.contains(document.activeElement)) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPrevious();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToNext();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [goToNext, goToPrevious]);

  // Video autoplay with Intersection Observer
  useEffect(() => {
    if (!autoplayVideos || currentType !== 'video' || !videoRef.current) return;

    const video = videoRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            video.play().catch((err) => {
              console.warn('Autoplay blocked:', err instanceof Error ? err.message : String(err));
              setAutoplayBlocked(true);
            });
          } else {
            video.pause();
            setIsPlaying(false);
          }
        });
      },
      { threshold: 0.5 },
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [autoplayVideos, currentType, currentIndex]);

  // Reset autoplay blocked state when video changes
  useEffect(() => {
    setAutoplayBlocked(false);
    setIsPlaying(false);
  }, [currentIndex]);

  const handleVideoPlay = () => {
    setIsPlaying(true);
    setAutoplayBlocked(false);
  };

  const handleVideoPause = () => {
    setIsPlaying(false);
  };

  if (totalItems === 0) return null;

  const showNavigation = totalItems > 1;

  return (
    <div
      ref={containerRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={`${altText} carousel`}
      tabIndex={0}
      className={`relative focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 rounded-lg ${className}`}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
    >
      {/* Screen reader live region */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        Item {currentIndex + 1} of {totalItems}
        {currentType === 'video' && currentDuration ? `, video ${currentDuration}` : ', image'}
      </div>

      {/* Main media display */}
      <div className="relative aspect-video bg-gray-100 rounded-lg overflow-hidden">
        {currentType === 'image' ? (
          <img
            src={currentUrl}
            alt={`${altText} ${currentIndex + 1} of ${totalItems}`}
            className="w-full h-full object-contain"
          />
        ) : (
          <video
            ref={videoRef}
            src={currentUrl}
            poster={currentThumbnail || undefined}
            controls
            playsInline
            onPlay={handleVideoPlay}
            onPause={handleVideoPause}
            className="w-full h-full object-contain"
            aria-label={`Video ${currentIndex + 1} of ${totalItems}${currentDuration ? `, duration ${currentDuration}` : ''}`}
          >
            <track kind="captions" />
          </video>
        )}

        {/* Autoplay blocked overlay */}
        {currentType === 'video' && autoplayBlocked && !isPlaying && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 pointer-events-none">
            <div className="bg-white/90 rounded-full p-4">
              <Play className="w-8 h-8 text-gray-800" />
            </div>
          </div>
        )}

        {/* Navigation arrows */}
        {showNavigation && (
          <>
            <button
              onClick={goToPrevious}
              aria-label="Previous media item"
              className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-white"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              onClick={goToNext}
              aria-label="Next media item"
              className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/70 text-white rounded-full p-2 transition-colors focus:outline-none focus:ring-2 focus:ring-white"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </>
        )}

        {/* Media counter badge */}
        {showNavigation && (
          <div className="absolute top-2 right-2 bg-black/70 text-white text-xs px-2 py-1 rounded-full">
            {currentIndex + 1}/{totalItems}
          </div>
        )}
      </div>

      {/* Dot indicators */}
      {showNavigation && (
        <div className="flex justify-center gap-2 mt-3" role="tablist" aria-label="Media items">
          {mediaUrls.map((_, index) => (
            <button
              key={index}
              onClick={() => goToIndex(index)}
              role="tab"
              aria-selected={index === currentIndex}
              aria-label={`Go to ${mediaTypes[index]} ${index + 1}`}
              className={`w-2 h-2 rounded-full transition-all focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-1 ${
                index === currentIndex
                  ? 'bg-blue-600 w-6'
                  : 'bg-gray-300 hover:bg-gray-400'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                      LinkedIn-style grids (2–5 and 6+)                     */
/* -------------------------------------------------------------------------- */

const VISIBLE_TILES = 4; // 1 hero on top + 3 in the bottom row (for 6+)

const LinkedInMediaGrid: React.FC<PostMediaProps> = ({
  mediaUrls,
  mediaTypes,
  mediaThumbnails,
  mediaDurations,
  className = '',
  altText = 'Post media',
}) => {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const total = mediaUrls.length;
  const hiddenCount = Math.max(0, total - VISIBLE_TILES);

  const tile = (index: number, aspectClass = 'aspect-square', overlayCount = 0) => (
    <MediaGridTile
      key={index}
      index={index}
      mediaUrls={mediaUrls}
      mediaTypes={mediaTypes}
      mediaThumbnails={mediaThumbnails}
      mediaDurations={mediaDurations}
      altText={altText}
      aspectClass={aspectClass}
      overlayCount={overlayCount}
      onOpen={setLightboxIndex}
    />
  );

  return (
    <>
      <div className={`overflow-hidden rounded-2xl ${className}`}>
        {/* 2 → two equal halves */}
        {total === 2 && (
          <div className="grid grid-cols-2 gap-0.5">
            {tile(0, 'aspect-square')}
            {tile(1, 'aspect-square')}
          </div>
        )}

        {/* 3 → one tall tile on the left, two stacked on the right */}
        {total === 3 && (
          <div className="grid grid-cols-2 gap-0.5">
            <div className="row-span-2 h-full self-stretch">{tile(0, 'h-full')}</div>
            {tile(1, 'aspect-square')}
            {tile(2, 'aspect-square')}
          </div>
        )}

        {/* 4 → 2×2 grid */}
        {total === 4 && (
          <div className="grid grid-cols-2 gap-0.5">
            {tile(0, 'aspect-square')}
            {tile(1, 'aspect-square')}
            {tile(2, 'aspect-square')}
            {tile(3, 'aspect-square')}
          </div>
        )}

        {/* 5 → two on top, three on bottom */}
        {total === 5 && (
          <div>
            <div className="grid grid-cols-2 gap-0.5">
              {tile(0, 'aspect-[3/2]')}
              {tile(1, 'aspect-[3/2]')}
            </div>
            <div className="mt-0.5 grid grid-cols-3 gap-0.5">
              {tile(2, 'aspect-square')}
              {tile(3, 'aspect-square')}
              {tile(4, 'aspect-square')}
            </div>
          </div>
        )}

        {/* 6+ → hero image + row of three with a "+N" overlay */}
        {total > 5 && (
          <div>
            {tile(0, 'aspect-[2/1]')}
            <div className="mt-0.5 grid grid-cols-3 gap-0.5">
              {tile(1, 'aspect-[4/3]')}
              {tile(2, 'aspect-[4/3]')}
              {tile(3, 'aspect-[4/3]', hiddenCount)}
            </div>
          </div>
        )}
      </div>

      {lightboxIndex !== null && (
        <MediaLightbox
          index={lightboxIndex}
          mediaUrls={mediaUrls}
          mediaTypes={mediaTypes}
          mediaThumbnails={mediaThumbnails}
          mediaDurations={mediaDurations}
          altText={altText}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </>
  );
};

interface MediaGridTileProps {
  index: number;
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaThumbnails: string[];
  mediaDurations: string[];
  altText: string;
  aspectClass: string;
  overlayCount?: number;
  onOpen: (index: number) => void;
}

const MediaGridTile: React.FC<MediaGridTileProps> = ({
  index,
  mediaUrls,
  mediaTypes,
  mediaThumbnails,
  mediaDurations,
  altText,
  aspectClass,
  overlayCount = 0,
  onOpen,
}) => {
  const type = mediaTypes[index] ?? 'image';
  const url = mediaUrls[index];
  const thumbnail = mediaThumbnails[index];
  const duration = mediaDurations[index];

  return (
    <button
      type="button"
      onClick={() => onOpen(index)}
      className={`group relative block w-full overflow-hidden bg-gray-100 dark:bg-slate-900 ${aspectClass}`}
      aria-label={`Open ${type} ${index + 1} of ${mediaUrls.length}`}
    >
      {type === 'image' ? (
        <img
          src={url}
          alt={`${altText} ${index + 1}`}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      ) : thumbnail ? (
        <img
          src={thumbnail}
          alt={`${altText} video ${index + 1}`}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      ) : (
        <video
          src={url}
          muted
          playsInline
          preload="metadata"
          className="h-full w-full object-cover"
        />
      )}

      {/* Video affordances */}
      {type === 'video' && (
        <>
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm">
              <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
            </span>
          </span>
          {duration && (
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white">
              {duration}
            </span>
          )}
        </>
      )}

      {/* +N overlay on the last visible tile */}
      {overlayCount > 0 && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-white">
          <span className="text-2xl font-semibold tabular-nums sm:text-3xl">
            +{overlayCount}
          </span>
        </span>
      )}
    </button>
  );
};

/* -------------------------------------------------------------------------- */
/*                              Full-screen viewer                            */
/* -------------------------------------------------------------------------- */

interface MediaLightboxProps {
  index: number;
  mediaUrls: string[];
  mediaTypes: ('image' | 'video')[];
  mediaThumbnails: string[];
  mediaDurations: string[];
  altText: string;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

const MediaLightbox: React.FC<MediaLightboxProps> = ({
  index,
  mediaUrls,
  mediaTypes,
  mediaThumbnails,
  mediaDurations,
  altText,
  onIndexChange,
  onClose,
}) => {
  const total = mediaUrls.length;
  const type = mediaTypes[index] ?? 'image';
  const url = mediaUrls[index];
  const thumbnail = mediaThumbnails[index];
  const duration = mediaDurations[index];

  const goToPrevious = useCallback(() => {
    onIndexChange((index - 1 + total) % total);
  }, [index, total, onIndexChange]);

  const goToNext = useCallback(() => {
    onIndexChange((index + 1) % total);
  }, [index, total, onIndexChange]);

  // Keyboard controls + body scroll lock while the viewer is open
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goToPrevious();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        goToNext();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [goToNext, goToPrevious, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${altText} viewer`}
      className="fixed inset-0 z-[60] flex flex-col bg-black/92 backdrop-blur-sm"
      onClick={onClose}
    >
      {/* Top bar */}
      <div
        className="flex items-center justify-between px-4 py-3 text-white"
        onClick={(event) => event.stopPropagation()}
      >
        <span className="text-sm font-medium tabular-nums">
          {index + 1} / {total}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close viewer"
          className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Stage */}
      <div
        className="relative flex flex-1 items-center justify-center overflow-hidden px-2 pb-2"
        onClick={(event) => event.stopPropagation()}
      >
        {type === 'image' ? (
          <img
            src={url}
            alt={`${altText} ${index + 1}`}
            className="max-h-full max-w-full object-contain"
          />
        ) : (
          <video
            key={url}
            src={url}
            poster={thumbnail || undefined}
            controls
            autoPlay
            playsInline
            className="max-h-full max-w-full bg-black"
          >
            <track kind="captions" />
          </video>
        )}

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={goToPrevious}
              aria-label="Previous media"
              className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70 sm:left-4"
            >
              <ChevronLeft className="h-6 w-6" />
            </button>
            <button
              type="button"
              onClick={goToNext}
              aria-label="Next media"
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70 sm:right-4"
            >
              <ChevronRight className="h-6 w-6" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnail strip */}
      {total > 1 && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto px-3 py-3"
          onClick={(event) => event.stopPropagation()}
        >
          {mediaUrls.map((_, thumbIndex) => {
            const thumbType = mediaTypes[thumbIndex] ?? 'image';
            const thumbSrc = mediaThumbnails[thumbIndex] || mediaUrls[thumbIndex];
            const isActive = thumbIndex === index;
            return (
              <button
                key={thumbIndex}
                type="button"
                onClick={() => onIndexChange(thumbIndex)}
                aria-label={`View ${thumbType} ${thumbIndex + 1}`}
                aria-pressed={isActive}
                className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 transition-opacity ${
                  isActive ? 'border-white' : 'border-transparent opacity-60 hover:opacity-100'
                }`}
              >
                <img
                  src={thumbSrc}
                  alt=""
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                {thumbType === 'video' && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/35 text-white">
                    <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  </span>
                )}
                {mediaDurations[thumbIndex] && (
                  <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] font-semibold tabular-nums text-white">
                    {mediaDurations[thumbIndex]}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
