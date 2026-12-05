import React, {useState} from 'react';
import {ArrowLeft, ArrowRight, Moon, Sun} from 'lucide-react';
import {SphereWireframe} from './SphereWireframe';
import {AvatarTrio} from './AvatarTrio';
import {LynqqLogo} from './LynqqLogo';
import {PWAInstallButton} from './PWAInstallButton';

interface WelcomeOnboardingProps {
  onContinue: () => void;
  /** Provided on the website so users can return to the landing page; omitted inside the installed PWA. */
  onBackToLanding?: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

interface SlideItem {
  key: string;
  headline: string;
  progress: number;
}

const SLIDES: SlideItem[] = [
  {
    key: 'mentors',
    headline: 'Discover verified mentors and industry leaders',
    progress: 0.5,
  },
  {
    key: 'advisors',
    headline: 'Validate ideas through direct 1-on-1 sessions',
    progress: 0.75,
  },
  {
    key: 'founders',
    headline: 'Learn directly from real-world experience',
    progress: 1,
  },
];

export const WelcomeOnboarding: React.FC<WelcomeOnboardingProps> = ({
  onContinue,
  onBackToLanding,
  theme,
  onToggleTheme,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const current = SLIDES[slideIndex];
  const isDark = theme === 'dark';

  const ringRadius = 35;
  const circumference = 2 * Math.PI * ringRadius;
  const dashOffset = circumference * (1 - current.progress);

  const handleNext = () => {
    if (slideIndex < SLIDES.length - 1) {
      setSlideIndex((prev) => prev + 1);
    } else {
      onContinue();
    }
  };

  return (
    <div
      className={`h-[100dvh] w-full flex flex-col justify-between overflow-hidden select-none transition-colors duration-200 ${
        isDark
          ? 'bg-lynqq-hero-dark text-white'
          : 'bg-lynqq-hero-light text-[#0A131A]'
      }`}
    >
      {/* Minimal Top Bar: Website-only Back button + PWA Install + Light/Dark Mode Toggle */}
      <header className="relative z-20 shrink-0 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 flex items-center justify-between gap-2 sm:gap-3">
        {onBackToLanding ? (
          <button
            type="button"
            onClick={onBackToLanding}
            aria-label="Back to landing page"
            className={`min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isDark
                ? 'bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white'
                : 'bg-white/90 border border-[#0A131A]/40 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/70 shadow-xs focus-visible:outline-[#0A131A]'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back</span>
          </button>
        ) : (
          <div aria-hidden="true" />
        )}

        <div className="flex items-center gap-2 sm:gap-3">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`min-h-[40px] px-3.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isDark
                ? 'bg-white/12 text-white hover:bg-white/20 focus-visible:outline-white'
                : 'bg-white/90 border border-[#0A131A]/40 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/70 shadow-xs focus-visible:outline-[#0A131A]'
            }`}
          >
            {isDark ? (
              <>
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Center Full-Width Waves + LYNQQ Wordmark */}
      <main className="flex-1 min-h-0 flex flex-col items-center justify-center">
        <div className="relative w-full flex items-center justify-center">
          {/* Edge-to-Edge Left-to-Right Waves */}
          <SphereWireframe
            isDark={isDark}
            className="w-full h-[min(36dvh,290px)] sm:h-[min(40dvh,340px)]"
          />

          {/* Centered Dot Matrix LYNQQ Logo */}
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none px-6">
            <LynqqLogo
              className={`h-[clamp(2.25rem,6vw,3.5rem)] w-auto ${
                isDark
                  ? 'text-white drop-shadow-[0_2px_18px_rgba(6,24,78,0.5)]'
                  : 'text-[#0A131A]'
              }`}
            />
          </div>
        </div>

        {/* Overlapping 3-Avatar Row */}
        <div className="mt-[clamp(1rem,2.6dvh,2rem)] shrink-0 px-4">
          <AvatarTrio />
        </div>

        {/* Centered Bold Headline */}
        <h1
          className={`mt-[clamp(0.75rem,2dvh,1.25rem)] px-4 font-display text-[clamp(1.3rem,2.9dvh,1.95rem)] font-bold text-center leading-[1.18] tracking-[-0.02em] max-w-[310px] sm:max-w-md [text-wrap:balance] ${
            isDark ? 'text-white' : 'text-[#0A131A]'
          }`}
        >
          {current.headline}
        </h1>

        {/* 3-Step Carousel Indicator */}
        <div
          className="mt-[clamp(0.5rem,1.6dvh,1.25rem)] flex items-center justify-center gap-2 shrink-0"
          role="tablist"
          aria-label="Onboarding slides"
        >
          {SLIDES.map((slide, idx) => {
            const active = idx === slideIndex;
            return (
              <button
                key={slide.key}
                type="button"
                role="tab"
                aria-selected={active}
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setSlideIndex(idx)}
                className="min-h-[28px] px-1 flex items-center justify-center cursor-pointer"
              >
                <span
                  className={`block h-1 rounded-full transition-all duration-200 ${
                    active
                      ? isDark
                        ? 'w-6 bg-white'
                        : 'w-6 bg-[#0A131A]'
                      : isDark
                        ? 'w-1.5 bg-white/40 hover:bg-white/70'
                        : 'w-1.5 bg-[#0A131A]/25 hover:bg-[#0A131A]/50'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </main>

      {/* Bottom Circular Progress Ring + Arrow CTA */}
      <footer className="shrink-0 pb-[calc(max(1.25rem,3dvh)+env(safe-area-inset-bottom,0px))] flex flex-col items-center justify-center">
        <div className="relative w-[68px] h-[68px] sm:w-[76px] sm:h-[76px] flex items-center justify-center">
          <svg
            viewBox="0 0 78 78"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="cta-ring-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#5B8CFF" />
                <stop offset="50%" stopColor={isDark ? '#EEF6FF' : '#2563EB'} />
                <stop offset="100%" stopColor="#73EBFF" />
              </linearGradient>
            </defs>
            {/* Base subtle ring track */}
            <circle
              cx="39"
              cy="39"
              r={ringRadius}
              fill="none"
              stroke={isDark ? '#FFFFFF' : '#0A131A'}
              strokeOpacity={isDark ? '0.22' : '0.25'}
              strokeWidth="2"
            />
            {/* Luminous periwinkle-to-cyan progress arc */}
            <circle
              cx="39"
              cy="39"
              r={ringRadius}
              fill="none"
              stroke="url(#cta-ring-grad)"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              className="transition-all duration-300 ease-out"
            />
          </svg>

          <button
            type="button"
            onClick={handleNext}
            aria-label={slideIndex < SLIDES.length - 1 ? 'Next slide' : 'Enter LYNQQ'}
            className={`relative z-10 w-[48px] h-[48px] sm:w-[54px] sm:h-[54px] rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${
              isDark
                ? 'shadow-[0_6px_26px_rgba(115,235,255,0.32)] focus-visible:outline-white'
                : 'border border-[#0A131A]/45 shadow-[0_6px_20px_rgba(10,19,26,0.14)] focus-visible:outline-[#0A131A]'
            }`}
          >
            <ArrowRight className="w-4 h-4 stroke-[2.25]" aria-hidden="true" />
          </button>
        </div>
      </footer>
    </div>
  );
};
