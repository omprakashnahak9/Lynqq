import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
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
              console.warn('Autoplay blocked:', err);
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
