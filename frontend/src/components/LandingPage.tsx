import React, {useEffect, useRef, useState} from 'react';
import {ArrowDown, ArrowUp, LogIn, Moon, Sun} from 'lucide-react';
import type {ThemeMode} from '../App';
import {LynqqLogo} from './LynqqLogo';
import {PWAInstallButton} from './PWAInstallButton';
import {
  PUBLIC_INFO_PATHS,
  SITE_SOCIALS,
  type PublicInfoPageId,
} from '../data/siteInfo';

interface LandingPageProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogin: () => void;
  /** Fired after a successful PWA install so we can skip marketing screens. */
  onInstalled?: () => void;
  /** Opens one of the public info or legal pages (about, community, contact, terms, privacy). */
  onOpenInfoPage?: (page: PublicInfoPageId) => void;
  /** When true, jumps directly down to the footer section on mount. */
  scrollToFooter?: boolean;
  /** Called after scrolling to the footer so parent state can reset. */
  onDidScrollToFooter?: () => void;
}

/**
 * The display cut-out in `/public/Hand-img.png` is transparent, so the video is
 * rendered *behind* the photo and shows through the glass. These percentages are
 * the cut-out plus a ~6px bleed on every side, which tucks the video under the
 * phone's bezel (no gaps) without spilling past the frame.
 */
const SCREEN_VIDEO_BOX = {
  left: '37.293%',
  top: '10.428%',
  width: '41.989%',
  height: '70.304%',
};

/** Recorded app walkthrough played inside the hand-held phone. */
const SCREEN_VIDEO = {
  mp4: 'https://res.cloudinary.com/tll7u8ie/video/upload/v1797325730/lynqq_landing_page_video.mp4',
  poster: 'https://res.cloudinary.com/tll7u8ie/video/upload/so_0,w_720/v1797325730/lynqq_landing_page_video.jpg',
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): string {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Marketing landing page supporting LYNQQ's full dark and light themes.
 * Section 1 (Hero): Wordmark top-left, theme switch + Install App + Log in
 * top-right, rounded canvas with LYNQQ blue atmospheric halo, headline, and the
 * hand-held phone playing the walkthrough video.
 * Sections 2, 3, and 4: The same hand-held phone with video stays fixed in
 * front while the giant display text scrolls behind the hand and the background
 * blends smoothly through LYNQQ's light or dark blue gradient stages.
 */
export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  onToggleTheme,
  onLogin,
  onInstalled,
  onOpenInfoPage,
  scrollToFooter = false,
  onDidScrollToFooter,
}) => {
  const isDark = theme === 'dark';
  const trackRef = useRef<HTMLDivElement | null>(null);
  const footerWrapRef = useRef<HTMLDivElement | null>(null);
  const marqueeRef = useRef<HTMLDivElement | null>(null);
  const firstPhraseRef = useRef<HTMLSpanElement | null>(null);
  const lastPhraseRef = useRef<HTMLSpanElement | null>(null);
  const reduceMotion = usePrefersReducedMotion();
  const [progress, setProgress] = useState(0);
  const [atFooter, setAtFooter] = useState(false);
  const [textOffsets, setTextOffsets] = useState<{startX: number; endX: number}>({
    startX: 520,
    endX: -940,
  });

  useEffect(() => {
    const measureMarquee = () => {
      const strip = marqueeRef.current;
      const firstEl = firstPhraseRef.current;
      const lastEl = lastPhraseRef.current;
      if (!strip || !firstEl || !lastEl || strip.offsetWidth === 0) return;

      const stripCenter = strip.offsetWidth / 2;
      const firstCenter = firstEl.offsetLeft + firstEl.offsetWidth / 2;
      const lastCenter = lastEl.offsetLeft + lastEl.offsetWidth / 2;

      // Start with "Ask experts" entering clearly on the right so it glides
      // calmly across behind the hand through Section 2, and end with "on LYNQQ"
      // centered symmetrically behind the hand in Section 4.
      const startX = stripCenter - firstCenter + window.innerWidth * 0.24;
      const endX = stripCenter - lastCenter;
      setTextOffsets({startX, endX});
    };

    const updateProgress = () => {
      const footerEl = footerWrapRef.current;
      if (footerEl) {
        setAtFooter(footerEl.getBoundingClientRect().top <= window.innerHeight - 24);
      }
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      setProgress(clamp01(-rect.top / scrollable));
    };

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateProgress();
      });
    };

    const onResize = () => {
      measureMarquee();
      updateProgress();
    };

    measureMarquee();
    updateProgress();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && marqueeRef.current) {
      resizeObserver = new ResizeObserver(() => measureMarquee());
      resizeObserver.observe(marqueeRef.current);
    }

    let cancelled = false;
    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready.then(() => {
        if (!cancelled) measureMarquee();
      });
    }

    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', onResize, {passive: true});
    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  useEffect(() => {
    if (!scrollToFooter) return;
    let frame2 = 0;
    const frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(() => {
        const footerEl = footerWrapRef.current;
        if (footerEl) {
          footerEl.scrollIntoView({behavior: 'instant' as ScrollBehavior, block: 'start'});
        } else {
          window.scrollTo({
            top: document.documentElement.scrollHeight,
            behavior: 'instant' as ScrollBehavior,
          });
        }
        onDidScrollToFooter?.();
      });
    });
    return () => {
      window.cancelAnimationFrame(frame1);
      if (frame2) window.cancelAnimationFrame(frame2);
    };
  }, [scrollToFooter, onDidScrollToFooter]);

  // Scroll choreography across Sections 2, 3, and 4 (progress p in [0, 1])
  const heroHaloOpacity = 1 - smoothstep(0.0, 0.2, progress);
  const textOpacity = reduceMotion ? 1 : smoothstep(0.005, 0.05, progress);
  const bloomOpacity = smoothstep(0.24, 0.56, progress);
  const fullGradientOpacity = smoothstep(0.56, 0.84, progress);

  const horizontalPhase = clamp01(progress / 0.84);
  const verticalExitPhase = smoothstep(0.86, 0.99, progress);

  const textTranslateXPx = reduceMotion
    ? textOffsets.endX
    : lerp(textOffsets.startX, textOffsets.endX, horizontalPhase);
  const textTranslateY = reduceMotion ? 0 : lerp(0, -155, verticalExitPhase);
  const mobileTextTranslateYDvh = reduceMotion
    ? 0
    : lerp(78, -58, horizontalPhase) + lerp(0, -65, verticalExitPhase);

  // Harmonize giant scrolling display typography with LYNQQ's active theme
  const textColor = isDark
    ? progress < 0.52
      ? lerpRgb([30, 58, 114], [48, 95, 184], smoothstep(0.22, 0.52, progress))
      : lerpRgb([48, 95, 184], [108, 168, 255], smoothstep(0.54, 0.8, progress))
    : progress < 0.52
      ? lerpRgb([184, 214, 248], [156, 198, 246], smoothstep(0.22, 0.52, progress))
      : lerpRgb([156, 198, 246], [82, 142, 232], smoothstep(0.54, 0.8, progress));

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#F4F7FC] text-[#0A131A] antialiased transition-colors duration-200 dark:bg-[#030408] dark:text-white">
      {/* Top bar — matches LYNQQ's light/dark palette and stays cleanly aligned from 320px mobile to desktop */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex w-full items-center justify-between gap-2 px-3 pb-2.5 pt-[calc(env(safe-area-inset-top,0px)+0.65rem)] sm:px-7 sm:pb-3.5 sm:pt-4 lg:px-11">
        <a
          href="#hero"
          aria-label="LYNQQ home"
          className="pointer-events-auto inline-flex shrink-0 items-center rounded-full bg-[#F4F7FC]/85 px-2 py-1.5 backdrop-blur-md transition-all hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] dark:bg-[#070B14]/80 dark:ring-1 dark:ring-white/10 sm:px-2.5"
        >
          <LynqqLogo className="h-[15px] w-auto text-[#0A131A] dark:text-white sm:h-[22px]" />
        </a>

        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#0A131A] shadow-[0_2px_10px_rgba(10,19,26,0.08)] ring-1 ring-black/[0.05] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(10,19,26,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] active:translate-y-0 dark:bg-[#0D1526]/90 dark:text-white dark:shadow-[0_4px_18px_rgba(0,0,0,0.45)] dark:ring-white/12 dark:hover:bg-[#142038] sm:h-11 sm:w-11"
          >
            {isDark ? (
              <Sun className="h-3.5 w-3.5 stroke-[2] sm:h-4 sm:w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5 stroke-[2] sm:h-4 sm:w-4" aria-hidden="true" />
            )}
          </button>

          <PWAInstallButton variant="landing" onInstalled={onInstalled} />

          <button
            type="button"
            onClick={onLogin}
            className="group inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3 text-[12px] font-semibold tracking-[-0.01em] text-[#0A131A] shadow-[0_2px_10px_rgba(10,19,26,0.08)] ring-1 ring-black/[0.05] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(10,19,26,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] active:translate-y-0 dark:bg-[#0D1526]/90 dark:text-white dark:shadow-[0_4px_18px_rgba(0,0,0,0.45)] dark:ring-white/12 dark:hover:bg-[#142038] sm:h-11 sm:gap-2.5 sm:px-5 sm:text-sm"
          >
            <LogIn className="h-3.5 w-3.5 stroke-[2] text-current sm:h-4 sm:w-4" aria-hidden="true" />
            <span>Log in</span>
          </button>
        </div>
      </header>

      {/* Main rounded canvas containing Hero (Section 1) + Fixed-Hand Scroll Sections (2, 3, 4) */}
      <main className="relative flex w-full flex-1 flex-col px-2 pb-5 pt-[calc(env(safe-area-inset-top,0px)+58px)] sm:px-5 sm:pb-8 sm:pt-[76px] lg:px-9 lg:pb-10">
        <div className="relative flex w-full flex-col rounded-[26px] bg-white ring-1 ring-[#0070FF]/[0.06] transition-colors duration-200 dark:bg-[#07090E] dark:ring-white/[0.08] sm:rounded-[36px] lg:rounded-[44px]">
          {/* Soft hero ambient wash tailored to LYNQQ's blue light/dark theme, feathered cleanly to transparent */}
          <div
            className="pointer-events-none absolute inset-x-0 top-0 h-[135dvh] rounded-t-[26px] will-change-[opacity] sm:rounded-t-[36px] lg:rounded-t-[44px]"
            style={{
              opacity: heroHaloOpacity,
              backgroundImage: isDark
                ? 'radial-gradient(95% 58% at 50% 24%, rgba(22, 72, 216, 0.42) 0%, rgba(7, 25, 82, 0.24) 48%, rgba(7, 9, 14, 0) 82%)'
                : 'radial-gradient(95% 55% at 50% 34%, rgba(142, 192, 255, 0.36) 0%, rgba(200, 225, 255, 0.22) 48%, rgba(255, 255, 255, 0) 82%)',
            }}
            aria-hidden="true"
          />

          {/* SECTION 1: Hero headline (scrolls naturally up as the fixed hand enters Section 2) */}
          <section
            id="hero"
            className="relative z-20 flex flex-col items-center px-5 pt-[clamp(4.5rem,11.5vh,9rem)] text-center sm:px-8"
          >
            <h1 className="font-display text-[clamp(2.85rem,9.4vw,9.5rem)] leading-[0.95] font-semibold tracking-[-0.045em] [text-wrap:balance]">
              <span className="block pb-[0.04em] bg-gradient-to-b from-[#3B8BFF] to-[#0070FF] bg-clip-text text-transparent dark:from-white dark:to-[#B8D8FF]">
                Real experts.
              </span>
              <span className="block pb-[0.04em] bg-gradient-to-b from-[#0070FF] to-[#1648D8] bg-clip-text text-transparent dark:from-[#9CC7FF] dark:to-[#3B82F6]">
                Real momentum.
              </span>
            </h1>
            <p className="mt-[clamp(1rem,2.4vh,1.75rem)] max-w-[36ch] text-[clamp(0.85rem,1.4vw,1.1rem)] leading-relaxed font-medium text-[#0A131A]/55 dark:text-white/65">
              Book 1-on-1 sessions with founders, operators and specialists — on your schedule.
            </p>
          </section>

          {/* Persistent transparent glass scroll/swipe cue across the entire page until the footer enters view */}
          <div
            className={`pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+1.15rem)] z-30 flex justify-center px-4 transition-all duration-300 ease-out sm:bottom-6 ${
              atFooter ? 'translate-y-3 opacity-0' : 'translate-y-0 opacity-100'
            }`}
            aria-hidden={atFooter}
          >
            <button
              type="button"
              tabIndex={atFooter ? -1 : 0}
              onClick={() => {
                window.scrollBy({
                  top: Math.round(window.innerHeight * 0.85),
                  behavior: reduceMotion ? 'auto' : 'smooth',
                });
              }}
              aria-label="Scroll down to explore more"
              className={`group inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#0A131A]/12 bg-white/25 px-4 py-2 text-[11px] font-medium tracking-[0.14em] uppercase text-[#0A131A]/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_8px_24px_rgba(10,19,26,0.08)] backdrop-blur-md backdrop-saturate-150 transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] active:translate-y-0 dark:border-white/20 dark:bg-[#081022]/24 dark:text-white/90 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_10px_28px_rgba(0,0,0,0.28)] dark:hover:bg-[#081022]/38 sm:px-4.5 sm:py-2 sm:text-[11.5px] ${
                atFooter ? 'pointer-events-none' : 'pointer-events-auto'
              }`}
            >
              {/* Mobile / touch gesture cue */}
              <span className="inline-flex items-center gap-2 md:hidden">
                <ArrowUp
                  className="h-3.5 w-3.5 stroke-[1.85] text-[#0070FF] animate-[lynqq-nudge-up_1.8s_ease-in-out_infinite] dark:text-[#73EBFF]"
                  aria-hidden="true"
                />
                <span className="dark:drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">Swipe up</span>
              </span>

              {/* Desktop scroll gesture cue */}
              <span className="hidden items-center gap-2 md:inline-flex">
                <span className="dark:drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">Scroll down</span>
                <ArrowDown
                  className="h-3.5 w-3.5 stroke-[1.85] text-[#0070FF] animate-[lynqq-nudge-down_1.8s_ease-in-out_infinite] dark:text-[#73EBFF]"
                  aria-hidden="true"
                />
              </span>
            </button>
          </div>

          {/* SECTIONS 2, 3, AND 4: Single continuous fixed hand + video with scrolling background text */}
          <section
            ref={trackRef}
            aria-label="App showcase"
            className="relative z-10 mt-[min(0px,calc(144vw-94dvh))] h-[360dvh] w-full rounded-b-[26px] sm:mt-[min(0px,calc(100vw-94dvh))] sm:rounded-b-[36px] lg:mt-0 lg:rounded-b-[44px]"
          >
            {/* Scroll anchors for sections 2, 3, and 4 */}
            <div
              id="section-2"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-[33.33%]"
            />
            <div
              id="section-3"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[33.33%] h-[33.33%]"
            />
            <div
              id="section-4"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-[66.66%] h-[33.34%]"
            />

            {/* Sticky viewport stage: keeps the exact same hand + video fixed while text & gradients evolve */}
            <div className="sticky top-0 flex h-[100dvh] w-full items-end justify-center overflow-hidden rounded-b-[26px] sm:rounded-b-[36px] lg:rounded-b-[44px]">
              {/* Hero blue atmospheric halo behind the phone — top edge feathered via mask so it never creates a seam */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 flex items-end justify-center will-change-[opacity]"
                style={{
                  opacity: heroHaloOpacity,
                  maskImage: 'linear-gradient(to bottom, transparent 0%, black 22%, black 100%)',
                  WebkitMaskImage:
                    'linear-gradient(to bottom, transparent 0%, black 22%, black 100%)',
                }}
              >
                {isDark ? (
                  <div className="relative flex h-[min(90dvh,800px)] w-full justify-center">
                    <div className="pointer-events-none absolute left-1/2 top-[6%] h-[94%] w-[min(110%,1060px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(22,72,216,0.58)_0%,rgba(14,48,168,0.34)_44%,rgba(7,9,14,0)_82%)] blur-[52px] sm:blur-[76px]" />
                    <div className="pointer-events-none absolute left-1/2 top-[12%] h-[72%] w-[min(88%,840px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(0,112,255,0.62)_0%,rgba(28,88,245,0.38)_42%,rgba(7,9,14,0)_80%)] blur-[42px] sm:blur-[62px]" />
                    <div className="pointer-events-none absolute left-1/2 top-[18%] h-[44%] w-[min(60%,480px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(126,198,255,0.48)_0%,rgba(58,128,255,0.28)_50%,rgba(7,9,14,0)_78%)] blur-[30px] sm:blur-[46px]" />
                  </div>
                ) : (
                  <div className="relative flex h-[min(90dvh,800px)] w-full justify-center">
                    <div className="pointer-events-none absolute left-1/2 top-[6%] h-[94%] w-[min(110%,1060px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(142,192,255,0.58)_0%,rgba(186,219,255,0.38)_42%,rgba(255,255,255,0)_82%)] blur-[48px] sm:blur-[72px]" />
                    <div className="pointer-events-none absolute left-1/2 top-[12%] h-[72%] w-[min(88%,840px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(96,165,250,0.72)_0%,rgba(147,197,253,0.46)_42%,rgba(255,255,255,0)_80%)] blur-[40px] sm:blur-[60px]" />
                    <div className="pointer-events-none absolute left-1/2 top-[18%] h-[44%] w-[min(60%,480px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(126,198,255,0.82)_0%,rgba(58,128,255,0.38)_50%,rgba(255,255,255,0)_78%)] blur-[28px] sm:blur-[44px]" />
                  </div>
                )}
              </div>

              {/* Section 3 atmospheric edge blooms matching LYNQQ's light/dark blue palette */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 will-change-[opacity]"
                style={{
                  opacity: bloomOpacity,
                  backgroundImage: isDark
                    ? [
                        'radial-gradient(58% 68% at 4% 96%, rgba(22, 72, 216, 0.78) 0%, rgba(14, 48, 168, 0.38) 46%, rgba(7, 9, 14, 0) 78%)',
                        'radial-gradient(58% 68% at 96% 92%, rgba(0, 112, 255, 0.68) 0%, rgba(58, 128, 255, 0.32) 46%, rgba(7, 9, 14, 0) 78%)',
                      ].join(', ')
                    : [
                        'radial-gradient(58% 68% at 2% 96%, rgba(126, 210, 255, 0.78) 0%, rgba(182, 224, 255, 0.4) 45%, rgba(255, 255, 255, 0) 76%)',
                        'radial-gradient(58% 68% at 98% 92%, rgba(96, 165, 250, 0.76) 0%, rgba(164, 206, 255, 0.38) 45%, rgba(255, 255, 255, 0) 76%)',
                      ].join(', '),
                }}
              />

              {/* Section 4 full-bleed LYNQQ blue gradient wash */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 will-change-[opacity]"
                style={{
                  opacity: fullGradientOpacity,
                  backgroundImage: isDark
                    ? [
                        'radial-gradient(65% 80% at 8% 45%, rgba(28, 88, 245, 0.72) 0%, rgba(14, 48, 168, 0.38) 48%, rgba(7, 9, 14, 0) 80%)',
                        'radial-gradient(65% 85% at 94% 58%, rgba(0, 112, 255, 0.78) 0%, rgba(22, 72, 216, 0.42) 48%, rgba(7, 9, 14, 0) 82%)',
                        'linear-gradient(108deg, #0E2F8F 0%, #071952 28%, #050914 52%, #0B2573 76%, #1648D8 100%)',
                      ].join(', ')
                    : [
                        'radial-gradient(65% 80% at 8% 45%, rgba(126, 198, 255, 0.84) 0%, rgba(182, 222, 255, 0.42) 48%, rgba(255, 255, 255, 0) 80%)',
                        'radial-gradient(65% 85% at 94% 58%, rgba(86, 152, 255, 0.86) 0%, rgba(147, 197, 253, 0.46) 48%, rgba(255, 255, 255, 0) 82%)',
                        'linear-gradient(104deg, #8EC0FF 0%, #C8E1FF 28%, #F2F7FF 52%, #BAD8FF 76%, #5B9BFF 100%)',
                      ].join(', '),
                }}
              />

              {/* Giant scrollable display text rendered BEHIND the fixed hand */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden will-change-[opacity]"
                style={{opacity: textOpacity}}
              >
                {/* Responsive (< md): vertical upward scroll behind the fixed hand */}
                <div
                  className="flex w-full flex-col items-center gap-[26dvh] px-4 text-center font-display text-[clamp(3.1rem,15.5vw,6.75rem)] leading-[0.92] font-semibold tracking-[-0.045em] select-none will-change-transform md:hidden"
                  style={{
                    color: textColor,
                    transform: `translate3d(0, ${mobileTextTranslateYDvh}dvh, 0)`,
                  }}
                >
                  <span className="block max-w-[92vw]">Ask experts</span>
                  <span className="block whitespace-nowrap">1-on-1</span>
                  <span className="block whitespace-nowrap">on LYNQQ</span>
                </div>

                {/* Desktop (md+): horizontal marquee behind the fixed hand */}
                <div
                  ref={marqueeRef}
                  className="hidden shrink-0 items-center whitespace-nowrap font-display text-[clamp(7.5rem,23.5vw,22.5rem)] leading-[0.88] font-semibold tracking-[-0.045em] select-none will-change-transform md:flex"
                  style={{
                    color: textColor,
                    transform: `translate3d(${textTranslateXPx}px, ${textTranslateY}%, 0)`,
                  }}
                >
                  <span ref={firstPhraseRef} className="inline-block">
                    Ask experts
                  </span>
                  <span className="inline-block pl-[22vw] pr-[22vw]">1-on-1</span>
                  <span ref={lastPhraseRef} className="inline-block">
                    on LYNQQ
                  </span>
                </div>
              </div>

              {/* Same hand-held phone with video fixed IN FRONT of the scrolling text */}
              <div className="relative z-20 flex w-full justify-center will-change-transform">
                <PhoneInHand />
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* SECTION 5: Full-bleed word-by-word scroll reveal paragraph directly on the page background */}
      <ScrollRevealParagraphSection
        id="section-5"
        ariaLabel="About LYNQQ"
        words={REVEAL_WORDS}
        isDark={isDark}
      />

      {/* SECTION 6: Unified Why users & mentors choose LYNQQ? editorial showcase card */}
      <WhyChooseShowcaseSection isDark={isDark} />

      {/* SECTION 7: Full-bleed word-by-word scroll reveal paragraph for mentors monetizing their time */}
      <ScrollRevealParagraphSection
        id="section-7"
        ariaLabel="For mentors on LYNQQ"
        words={MENTOR_REVEAL_WORDS}
        isDark={isDark}
      />

      {/* CLOSING CTA + FOOTER: Single continuous atmospheric canvas blending Section 9 into the footer and LYNQQ wordmark */}
      <div
        className="relative isolate w-full overflow-hidden transition-colors duration-200"
        style={{
          background: isDark
            ? 'radial-gradient(76% 30% at 50% 24%, rgba(28, 88, 245, 0.36) 0%, rgba(14, 48, 168, 0.16) 44%, rgba(3, 4, 8, 0) 76%), radial-gradient(95% 46% at 50% 100%, rgba(56, 130, 255, 0.56) 0%, rgba(22, 72, 216, 0.34) 44%, rgba(3, 4, 8, 0) 82%), linear-gradient(180deg, #030408 0%, #050C24 22%, #07143B 46%, #0B2266 74%, #133EB8 100%)'
            : 'radial-gradient(76% 30% at 50% 24%, rgba(142, 192, 255, 0.42) 0%, rgba(198, 224, 255, 0.2) 44%, rgba(244, 247, 252, 0) 76%), radial-gradient(92% 46% at 50% 96%, rgba(124, 178, 255, 0.72) 0%, rgba(164, 198, 255, 0.42) 48%, rgba(244, 247, 252, 0) 84%), linear-gradient(180deg, #F4F7FC 0%, #EBF2FE 22%, #DDEAFF 48%, #C3D8FF 74%, #9BC4FF 100%)',
        }}
      >
        {/* Animated walking crowd blended behind the LYNQQ wordmark */}
        <WalkingCrowdCanvas isDark={isDark} />

        {/* SECTION 9: Closing CTA flowing directly into the footer */}
        <JoinCrowdSection onJoin={onLogin} />

        {/* FOOTER: Monumental architectural footer sharing the same continuous canvas */}
        <div id="landing-footer" ref={footerWrapRef} className="relative z-10 w-full">
          <LandingFooter onLogin={onLogin} onOpenInfoPage={onOpenInfoPage} />
        </div>
      </div>
    </div>
  );
};

const REVEAL_PARAGRAPH =
  'Verified experts are just the beginning. Get direct 1-on-1 consultations on your schedule. Curated insights from founders, operators, and specialists. Direct advisor messaging, candid playbooks, and real guidance whenever you need your next move.';

const REVEAL_WORDS = REVEAL_PARAGRAPH.split(' ');

const MENTOR_REVEAL_PARAGRAPH =
  'Your expertise has real value. Turn your hard-earned experience into meaningful income on your own schedule. Set your own rates, approve sessions effortlessly, and monetize every conversation—while helping ambitious people make their next breakthrough.';

const MENTOR_REVEAL_WORDS = MENTOR_REVEAL_PARAGRAPH.split(' ');

interface ScrollRevealParagraphSectionProps {
  id: string;
  ariaLabel: string;
  words: string[];
  isDark: boolean;
}

/**
 * Full-bleed editorial scroll-reveal manifesto paragraph (Sections 5 & 7).
 * Pins cleanly in the viewport while scrolling through the section runway,
 * illuminating each word sequentially along a top-to-bottom blue gradient.
 */
const ScrollRevealParagraphSection: React.FC<ScrollRevealParagraphSectionProps> = ({
  id,
  ariaLabel,
  words,
  isDark,
}) => {
  const sectionRef = useRef<HTMLElement | null>(null);
  const reduceMotion = usePrefersReducedMotion();
  const [revealProgress, setRevealProgress] = useState(0);

  useEffect(() => {
    const updateReveal = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
      const raw =
        (-rect.top + window.innerHeight * 0.14) / (scrollable + window.innerHeight * 0.14);
      setRevealProgress(clamp01(raw));
    };

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateReveal();
      });
    };

    updateReveal();
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', onScroll, {passive: true});
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const totalWords = words.length;

  return (
    <section
      id={id}
      ref={sectionRef}
      aria-label={ariaLabel}
      className="relative h-[220dvh] w-full bg-[#F4F7FC] transition-colors duration-200 dark:bg-[#030408]"
    >
      <div className="sticky top-0 flex h-[100dvh] w-full items-center justify-center px-6 py-16 sm:px-12 lg:px-20">
        <div className="mx-auto w-full max-w-[1040px]">
          <p className="font-display text-[clamp(1.85rem,4.75vw,4.25rem)] leading-[1.13] font-medium tracking-[-0.035em]">
            {words.map((word, idx) => {
              const pos = totalWords > 1 ? idx / (totalWords - 1) : 0;
              const wordStart = pos * 0.85;
              const wordEnd = Math.min(1, wordStart + 0.15);
              const t = reduceMotion ? 1 : smoothstep(wordStart, wordEnd, revealProgress);
              const opacity = lerp(isDark ? 0.18 : 0.16, 1, t);

              // Smooth vertical top-to-bottom blue gradient matching the reference image
              const color = isDark
                ? pos < 0.5
                  ? lerpRgb([155, 203, 255], [75, 150, 255], pos * 2)
                  : lerpRgb([75, 150, 255], [37, 99, 235], (pos - 0.5) * 2)
                : pos < 0.5
                  ? lerpRgb([88, 160, 238], [56, 124, 210], pos * 2)
                  : lerpRgb([56, 124, 210], [28, 75, 142], (pos - 0.5) * 2);

              return (
                <span
                  key={`${word}-${idx}`}
                  className="inline-block transition-opacity duration-75 will-change-[opacity]"
                  style={{color, opacity}}
                >
                  {word}
                  {idx < totalWords - 1 ? '\u00A0' : ''}
                </span>
              );
            })}
          </p>
        </div>
      </div>
    </section>
  );
};

interface ShowcaseConfig {
  id: string;
  heading: string;
  stripAriaLabel: string;
  setTwoAriaLabel: string;
  figLabel: string;
  figLine1: string;
  figLine2: string;
  chapterNumber: string;
  chapterCaption: string;
  reminderLines: [string, string, string];
  paragraphs: string[];
  setOnePortraits: [string, string];
  setOnePortraitAlts: [string, string];
  setOneCenterImage: string;
  setOneCenterAlt: string;
  setOneChapterStripImage: string;
  setTwoPortraits: [string, string];
  setTwoPortraitAlts: [string, string];
  setTwoRightImage: string;
  setTwoRightAlt: string;
}

const SEEKER_SHOWCASE_CONFIG: ShowcaseConfig = {
  id: 'section-6',
  heading: 'Why advice seekers choose LYNQQ?',
  stripAriaLabel: 'Why advice seekers choose LYNQQ highlights',
  setTwoAriaLabel: 'LYNQQ app in action for advice seekers',
  figLabel: 'Fig. 1',
  figLine1: 'Direct signals from',
  figLine2: 'real operators',
  chapterNumber: '01',
  chapterCaption: 'Clarity in one call',
  reminderLines: ['Right mentor', '+ clear plan', '= momentum'],
  paragraphs: [
    'Sessions were built to bring you faster clarity. Direct 1-on-1 access to founders, operators, and specialists who have already solved what you’re facing.',
    'Goodbye, guesswork. Pick the exact expert you need, book an open slot in seconds, and walk away with a clear, actionable plan.',
    'It’s time for real talk. Skip cold DMs and generic advice—get honest, tailored answers from vetted experts who speak from real experience.',
  ],
  setOnePortraits: [
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243060/WhatsApp_Image_2026-12-14_at_3.21.17_PM.jpg',
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243059/WhatsApp_Image_2026-12-14_at_3.21.19_PM.jpg',
  ],
  setOnePortraitAlts: [
    'Founder taking notes during a 1-on-1 video mentorship session',
    'Verified operator sharing practical product and growth guidance',
  ],
  setOneCenterImage:
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243060/WhatsApp_Image_2026-12-14_at_3.21.20_PM.jpg',
  setOneCenterAlt: 'Sunlit founder desk with open strategy notebook and laptop',
  setOneChapterStripImage:
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243059/WhatsApp_Image_2026-12-14_at_3.21.21_PM.jpg',
  setTwoPortraits: [
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243059/WhatsApp_Image_2026-12-14_at_3.21.18_PM.jpg',
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243059/WhatsApp_Image_2026-12-14_at_3.21.21_PM_1.jpg',
  ],
  setTwoPortraitAlts: [
    'Executive advisor ready for a 1-on-1 mentorship conversation',
    'Venture and engineering leader advising during a focused session',
  ],
  setTwoRightImage:
    'https://res.cloudinary.com/tll7u8ie/image/upload/v1797243059/WhatsApp_Image_2026-12-14_at_3.21.20_PM_1.jpg',
  setTwoRightAlt: 'Calm workspace overlooking the city skyline prepared for a focused session',
};

/**
 * Spacious rounded editorial card showcase (Sections 6 & 8).
 * Set 1: Centered 5-card strip with symmetrical half-cards on left and right.
 * Set 2: Sticky hand-held phone with 4 flanking cards scrolling upward followed by
 * 3 right-column vertical editorial paragraphs.
 */
const EDITORIAL_CARD_CLASS =
  'relative h-[460px] w-[232px] shrink-0 snap-center overflow-hidden rounded-[26px] select-none sm:h-[560px] sm:w-[278px] sm:rounded-[32px] lg:h-[640px] lg:w-[308px] lg:rounded-[36px]';

const EditorialCardRow: React.FC<{config: ShowcaseConfig}> = ({config}) => (
  <div className="mx-auto flex w-max items-stretch gap-4 sm:gap-5 lg:gap-6">
    {/* Card 1 (Left half-card on load): Editorial session portrait */}
    <article className={`${EDITORIAL_CARD_CLASS} bg-[#0F1B38]`}>
      <img
        src={config.setOnePortraits[0]}
        alt={config.setOnePortraitAlts[0]}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover object-center"
        loading="lazy"
        draggable={false}
      />
    </article>

    {/* Card 2: Concentric signal rings graphic card */}
    <article
      className={`${EDITORIAL_CARD_CLASS} flex flex-col justify-end bg-gradient-to-b from-[#4556F5] via-[#3A4CEB] to-[#3040D8] px-6 pb-10 text-center`}
    >
      <svg
        viewBox="0 0 300 620"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <circle cx="150" cy="265" r="215" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />
        <circle cx="150" cy="265" r="158" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
        <circle cx="150" cy="265" r="108" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="1.25" />
        {/* Luminous accent arc matching reference focal ring */}
        <circle
          cx="150"
          cy="265"
          r="108"
          fill="none"
          stroke="#ECFF94"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeDasharray="435 680"
          transform="rotate(-118 150 265)"
        />
        <circle cx="150" cy="265" r="66" fill="none" stroke="rgba(255,255,255,0.26)" strokeWidth="1.25" />
        <circle cx="150" cy="265" r="36" fill="none" stroke="rgba(255,255,255,0.52)" strokeWidth="1.4" />
        <circle cx="150" cy="265" r="16" fill="#ECFF94" />
      </svg>

      <div className="relative z-10 mt-auto pb-2">
        <span className="block font-serif text-[13px] italic tracking-[0.02em] text-white/85">
          {config.figLabel}
        </span>
        <p className="mt-1 font-display text-[17px] leading-[1.22] font-normal tracking-[-0.015em] text-white sm:text-[19px]">
          {config.figLine1}
          <br />
          {config.figLine2}
        </p>
      </div>
    </article>

    {/* Card 3 (Dead center): Editorial workspace & clarity centerpiece */}
    <article className={`${EDITORIAL_CARD_CLASS} bg-[#0F1B38]`}>
      <img
        src={config.setOneCenterImage}
        alt={config.setOneCenterAlt}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover object-center"
        loading="lazy"
        draggable={false}
      />
    </article>

    {/* Card 4: Editorial mentor/operator portrait */}
    <article className={`${EDITORIAL_CARD_CLASS} bg-[#0F1B38]`}>
      <img
        src={config.setOnePortraits[1]}
        alt={config.setOnePortraitAlts[1]}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover object-center"
        loading="lazy"
        draggable={false}
      />
    </article>

    {/* Card 5 (Right half-card on load): Editorial numbered poster card */}
    <article
      className={`${EDITORIAL_CARD_CLASS} flex flex-col justify-between bg-[#ECFA9F] text-[#1455C8]`}
    >
      <div className="flex flex-1 flex-col justify-between px-6 pb-7 pt-14 text-left sm:px-7 sm:pb-8 sm:pt-18">
        <div>
          <div className="h-px w-full bg-[#1455C8]/45" />
          <div className="mt-3 flex items-start justify-between">
            <span className="font-serif text-[14px] italic tracking-[0.01em] text-[#1455C8]">
              Chapter
            </span>
          </div>
          <div className="-mr-10 mt-5 text-right font-display text-[7.6rem] leading-[0.84] font-semibold tracking-[-0.06em] text-[#1455C8] sm:-mr-12 sm:text-[9.2rem]">
            {config.chapterNumber}
          </div>
        </div>

        <p className="font-display text-[18px] leading-[1.2] font-medium tracking-[-0.02em] text-[#1455C8] sm:text-[20px]">
          {config.chapterCaption}
        </p>
      </div>

      {/* Bottom cropped editorial strip */}
      <div className="relative h-[88px] w-full overflow-hidden bg-[#0F1B38] sm:h-[104px]">
        <img
          src={config.setOneChapterStripImage}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-95"
          loading="lazy"
          draggable={false}
        />
      </div>
    </article>
  </div>
);

interface DualAudienceStoryRow {
  userText: string;
  mentorText: string;
}

const DUAL_AUDIENCE_STORIES: DualAudienceStoryRow[] = [
  {
    userText:
      'Sessions were built to bring you faster clarity. Direct 1-on-1 access to verified founders, operators, and specialists who have already solved what you’re facing.',
    mentorText:
      'Monetizing your expertise shouldn’t feel like a second job. Set your own per-minute rate while LYNQQ handles bookings, live metering, and seamless payouts.',
  },
  {
    userText:
      'Goodbye, guesswork. Pick the exact expert you need, jump into Instant Connect or book an open slot in seconds, and pay only for the minutes you talk.',
    mentorText:
      'Your calendar, your rules. Toggle live availability whenever you’re free, approve requests on your terms, and advise motivated people who truly value your time.',
  },
  {
    userText:
      'Walk away ready to execute. Message mentors directly, learn from curated insights, and get private session notes, highlights, and action items after every call.',
    mentorText:
      'Build your reputation effortlessly. Share short insights and demo clips with the community, grow verified reviews, and turn real lessons into lasting income.',
  },
];

/**
 * Dual-column vertical scrolling story row flanking the centered sticky phone:
 * Left side highlights what advice seekers/users get; right side highlights
 * what mentors get and how they use LYNQQ.
 */
const StickyScrollParagraphPair: React.FC<{
  userText: string;
  mentorText: string;
  stepIndex: number;
}> = ({userText, mentorText, stepIndex}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const reduceMotion = usePrefersReducedMotion();
  const [focus, setFocus] = useState(1);

  useEffect(() => {
    if (reduceMotion) {
      setFocus(1);
      return;
    }

    const updateFocus = () => {
      const el = rowRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const isMobile = window.innerWidth < 768;
      // On mobile the open reading zone sits above the phone (~28% from top); on desktop it is vertically centered
      const targetY = window.innerHeight * (isMobile ? 0.28 : 0.5);
      const elMid = rect.top + rect.height * 0.5;
      const distance = Math.abs(elMid - targetY);
      const maxDist = window.innerHeight * (isMobile ? 0.36 : 0.48);
      const ratio = clamp01(1 - distance / maxDist);
      setFocus(0.22 + 0.78 * smoothstep(0, 1, ratio));
    };

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateFocus();
      });
    };

    updateFocus();
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', updateFocus);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateFocus);
    };
  }, [reduceMotion]);

  const stepLabel = String(stepIndex + 1).padStart(2, '0');

  return (
    <div
      ref={rowRef}
      style={{opacity: reduceMotion ? 1 : focus}}
      className="relative flex min-h-[78dvh] w-full flex-col items-center justify-start gap-6 px-5 pt-[11dvh] pb-10 transition-opacity duration-75 will-change-[opacity] sm:px-8 md:min-h-[86dvh] md:flex-row md:items-center md:justify-between md:gap-8 md:px-6 md:py-14 lg:px-10 xl:px-16 2xl:px-24"
    >
      {/* Left side: For Advice Seekers / Users */}
      <div className="w-full max-w-[360px] text-center md:w-[30%] md:max-w-[360px] md:text-left lg:w-[31%] xl:max-w-[390px]">
        <div className="mb-2.5 flex items-center justify-center gap-2 text-[12px] font-semibold tracking-[0.04em] text-[#0070FF] dark:text-[#60A5FA] md:justify-start sm:text-[13px]">
          <span className="font-mono tabular-nums opacity-75">{stepLabel}</span>
          <span aria-hidden="true">·</span>
          <span>For Advice Seekers</span>
        </div>
        <p className="font-display text-[clamp(1.15rem,2vw,1.95rem)] leading-[1.22] font-medium tracking-[-0.03em] text-[#0A131A] dark:text-white">
          {userText}
        </p>
      </div>

      {/* Right side: For Mentors */}
      <div className="w-full max-w-[360px] text-center md:w-[30%] md:max-w-[360px] md:text-left lg:w-[31%] xl:max-w-[390px]">
        <div className="mb-2.5 flex items-center justify-center gap-2 text-[12px] font-semibold tracking-[0.04em] text-[#0070FF] dark:text-[#73EBFF] md:justify-start sm:text-[13px]">
          <span className="font-mono tabular-nums opacity-75">{stepLabel}</span>
          <span aria-hidden="true">·</span>
          <span>For Mentors</span>
        </div>
        <p className="font-display text-[clamp(1.15rem,2vw,1.95rem)] leading-[1.22] font-medium tracking-[-0.03em] text-[#0A131A] dark:text-white">
          {mentorText}
        </p>
      </div>
    </div>
  );
};

/**
 * 2nd set of tall editorial cards + sticky hand-held phone choreography:
 * The hand stays fixed in front (z-20) while both the 2nd set of 4 cards and the
 * paired user (left) & mentor (right) editorial paragraphs scroll vertically behind it (z-10).
 */
const EditorialCardSetTwo: React.FC<{config: ShowcaseConfig}> = ({config}) => (
  <div
    className="relative mt-10 w-full sm:mt-14 lg:mt-16"
    role="region"
    aria-label={config.setTwoAriaLabel}
  >
    {/* Fixed/sticky hand holding the phone centered IN FRONT (z-20) */}
    <div className="pointer-events-none sticky top-0 z-20 flex h-[100dvh] w-full items-end justify-center overflow-hidden">
      <PhoneInHand className="relative aspect-[1086/1448] h-[min(82dvh,640px)] w-auto shrink-0 -translate-x-[7.8%] translate-y-[4.5%] drop-shadow-[0_28px_46px_rgba(10,24,58,0.28)] dark:drop-shadow-[0_32px_60px_rgba(0,0,0,0.72)] sm:h-[min(86dvh,720px)] md:h-[min(82dvh,680px)] lg:h-[min(90dvh,790px)] xl:h-[min(96dvh,880px)]" />
    </div>

    {/* All scrolling stages stay cleanly BEHIND the fixed hand (z-10) */}
    <div className="relative z-10 -mt-[100dvh] w-full">
      {/* Stage 1: Symmetrical 4-card editorial row that scrolls upward behind the fixed hand */}
      <div className="flex min-h-[100dvh] w-full items-center justify-center overflow-x-clip py-12">
        <div className="flex shrink-0 items-stretch gap-4 sm:gap-5 lg:gap-6">
          {/* Card 1 (Far left): Editorial reminder typography card */}
          <article
            className={`${EDITORIAL_CARD_CLASS} flex flex-col justify-between bg-gradient-to-b from-[#5EC2A3] via-[#54BA9A] to-[#46AE8E] px-6 py-16 text-center sm:px-7 sm:py-20 lg:px-8 lg:py-24`}
          >
            <div className="h-px w-full bg-[#ECFF9B]/75" />

            <div className="my-auto px-1">
              <span className="block font-serif text-[14px] italic tracking-[0.02em] text-[#ECFF9B] sm:text-[15px]">
                Reminder
              </span>
              <p className="mt-3 font-display text-[1.6rem] leading-[1.14] font-medium tracking-[-0.03em] text-white sm:text-[1.95rem] lg:text-[2.15rem]">
                {config.reminderLines[0]}
                <br />
                {config.reminderLines[1]}
                <br />
                {config.reminderLines[2]}
              </p>
            </div>

            <div className="h-px w-full bg-[#ECFF9B]/75" />
          </article>

          {/* Card 2 (Inner left): Editorial executive advisor portrait */}
          <article className={`${EDITORIAL_CARD_CLASS} bg-[#0F1B38]`}>
            <img
              src={config.setTwoPortraits[0]}
              alt={config.setTwoPortraitAlts[0]}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
              loading="lazy"
              draggable={false}
            />
          </article>

          {/* Center space bridged by the sticky hand-held phone in front */}
          <div
            className="w-[172px] shrink-0 sm:w-[214px] lg:w-[248px]"
            aria-hidden="true"
          />

          {/* Card 3 (Inner right): Editorial specialist portrait */}
          <article className={`${EDITORIAL_CARD_CLASS} bg-[#0F1B38]`}>
            <img
              src={config.setTwoPortraits[1]}
              alt={config.setTwoPortraitAlts[1]}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
              loading="lazy"
              draggable={false}
            />
          </article>

          {/* Card 4 (Far right): Editorial workspace still life */}
          <article className={`${EDITORIAL_CARD_CLASS} bg-[#0F1B38]`}>
            <img
              src={config.setTwoRightImage}
              alt={config.setTwoRightAlt}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover object-center"
              loading="lazy"
              draggable={false}
            />
          </article>
        </div>
      </div>

      {/* Stages 2–4: Paired User (left) & Mentor (right) editorial paragraphs flanking the centered phone */}
      <div className="pb-[14dvh] md:pb-[12dvh]">
        {DUAL_AUDIENCE_STORIES.map((story, idx) => (
          <StickyScrollParagraphPair
            key={story.userText}
            userText={story.userText}
            mentorText={story.mentorText}
            stepIndex={idx}
          />
        ))}
      </div>
    </div>
  </div>
);

const WhyChooseShowcaseSection: React.FC<{
  isDark: boolean;
}> = ({isDark}) => {
  const config = SEEKER_SHOWCASE_CONFIG;
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const hasUserScrolledRef = useRef(false);
  const dragStateRef = useRef<{isDown: boolean; startX: number; scrollLeft: number}>({
    isDown: false,
    startX: 0,
    scrollLeft: 0,
  });

  // Start centered so both the left and right edges display a symmetrical half-card
  useEffect(() => {
    const centerStrip = () => {
      const el = scrollerRef.current;
      if (!el || hasUserScrolledRef.current) return;
      const overflow = el.scrollWidth - el.clientWidth;
      if (overflow > 0) {
        el.scrollLeft = Math.round(overflow / 2);
      }
    };

    centerStrip();
    const rafId = window.requestAnimationFrame(centerStrip);
    window.addEventListener('resize', centerStrip);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', centerStrip);
    };
  }, []);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    hasUserScrolledRef.current = true;
    dragStateRef.current = {
      isDown: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el || !dragStateRef.current.isDown) return;
    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    el.scrollLeft = dragStateRef.current.scrollLeft - (x - dragStateRef.current.startX);
  };

  const handleDragEnd = () => {
    dragStateRef.current.isDown = false;
  };

  const headingId = 'section-6-heading';

  return (
    <section
      id="section-6"
      aria-labelledby={headingId}
      className="relative w-full bg-[#F4F7FC] px-2 pb-16 pt-4 transition-colors duration-200 dark:bg-[#030408] sm:px-5 sm:pb-24 lg:px-9 lg:pb-28"
    >
      <div
        className="mx-auto flex w-full flex-col items-center overflow-clip rounded-[26px] pb-0 pt-16 text-center shadow-[0_24px_70px_rgba(10,19,26,0.06)] ring-1 ring-[#0070FF]/[0.08] transition-colors duration-200 dark:shadow-[0_24px_70px_rgba(0,0,0,0.55)] dark:ring-white/[0.08] sm:rounded-[36px] sm:pt-20 lg:rounded-[44px] lg:pt-24"
        style={{
          background: isDark
            ? 'radial-gradient(84% 26% at 50% 0%, rgba(28, 88, 245, 0.44) 0%, rgba(14, 48, 168, 0.2) 48%, rgba(7, 9, 14, 0) 82%), radial-gradient(82% 28% at 14% 58%, rgba(22, 72, 216, 0.3) 0%, rgba(7, 9, 14, 0) 76%), radial-gradient(84% 30% at 84% 88%, rgba(56, 130, 255, 0.34) 0%, rgba(10, 32, 108, 0.16) 48%, rgba(7, 9, 14, 0) 80%), linear-gradient(180deg, #0A1B4D 0%, #071026 22%, #07090E 52%, #071026 80%, #0B205E 100%)'
            : 'radial-gradient(84% 26% at 50% 0%, rgba(142, 192, 255, 0.44) 0%, rgba(200, 225, 255, 0.2) 48%, rgba(255, 255, 255, 0) 82%), radial-gradient(82% 28% at 14% 58%, rgba(126, 198, 255, 0.26) 0%, rgba(255, 255, 255, 0) 76%), radial-gradient(84% 30% at 84% 88%, rgba(96, 165, 250, 0.28) 0%, rgba(200, 225, 255, 0.14) 48%, rgba(255, 255, 255, 0) 80%), linear-gradient(180deg, #E5F0FF 0%, #F7FAFF 22%, #FFFFFF 52%, #F3F8FF 80%, #DDEBFF 100%)',
        }}
      >
        <h2
          id={headingId}
          className="px-6 font-display text-[clamp(1.6rem,3.2vw,2.65rem)] leading-[1.12] font-semibold tracking-[-0.035em] text-[#0A131A] [text-wrap:balance] dark:text-white"
        >
          Why users &amp; mentors choose LYNQQ?
        </h2>

        {/* 1st set: Centered 5-card editorial strip with symmetrical half-cards on left and right */}
        <div
          ref={scrollerRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleDragEnd}
          onMouseLeave={handleDragEnd}
          onTouchStart={() => {
            hasUserScrolledRef.current = true;
          }}
          className="mt-12 w-full cursor-grab overflow-x-auto active:cursor-grabbing sm:mt-14 lg:mt-16"
          role="region"
          aria-label={config.stripAriaLabel}
        >
          <EditorialCardRow config={config} />
        </div>

        {/* 2nd set: Sticky hand-held phone with scrolling cards & vertical right-side paragraphs */}
        <EditorialCardSetTwo config={config} />
      </div>
    </section>
  );
};

const CROWD_CONFIG = {
  src: 'https://media.adxy.dev/website/images/open-peeps-sheet.avif',
  rows: 15,
  cols: 7,
};

interface CrowdPeep {
  image: HTMLImageElement;
  rect: [number, number, number, number];
  width: number;
  height: number;
  x: number;
  y: number;
  anchorY: number;
  scaleX: number;
  startX: number;
  endX: number;
  startY: number;
  elapsed: number;
  duration: number;
  timeScale: number;
}

const randomRange = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * Live Open Peeps walking crowd canvas used as an atmospheric blended layer
 * behind the monumental LYNQQ wordmark in the landing footer.
 */
const WalkingCrowdCanvas: React.FC<{isDark: boolean}> = ({isDark}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const reduceMotion = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let isDisposed = false;
    let isVisible = true;
    let rafId = 0;
    let lastTime = performance.now();

    const stage = {width: 0, height: 0};
    const allPeeps: CrowdPeep[] = [];
    const availablePeeps: CrowdPeep[] = [];
    const crowd: CrowdPeep[] = [];

    const img = document.createElement('img');

    const resetPeep = (peep: CrowdPeep) => {
      let offsetVarA = 100;
      let offsetVarB = 250;
      let scaleX = 1;

      if (window.innerWidth < 960) {
        offsetVarA = 200;
        offsetVarB = 150;
        scaleX = 0.5;
      }

      if (window.innerWidth < 480) {
        offsetVarA = 240;
        offsetVarB = 100;
        scaleX = 0.35;
      }

      const direction = Math.random() > 0.5 ? 1 : -1;
      const r = Math.random();
      // power2.in skew pushes more peeps lower to hide that sprites have no legs
      const offsetY = offsetVarA - offsetVarB * (r * r);
      const startY = stage.height - peep.height + offsetY;

      let startX: number;
      let endX: number;

      if (direction === 1) {
        startX = -peep.width;
        endX = stage.width;
        peep.scaleX = scaleX;
      } else {
        startX = stage.width + peep.width;
        endX = 0;
        peep.scaleX = -1 * scaleX;
      }

      peep.startX = startX;
      peep.endX = endX;
      peep.startY = startY;
      peep.x = startX;
      peep.y = startY;
      peep.anchorY = startY;
      peep.duration = 10;
      peep.timeScale = randomRange(0.5, 1.5);
      peep.elapsed = 0;
    };

    const addPeepToCrowd = (initialProgress?: number) => {
      const idx = (Math.random() * availablePeeps.length) | 0;
      const peep = availablePeeps.splice(idx, 1)[0];
      if (!peep) return;
      resetPeep(peep);
      if (initialProgress !== undefined) {
        peep.elapsed = initialProgress * peep.duration;
      }
      crowd.push(peep);
      crowd.sort((a, b) => a.anchorY - b.anchorY);
    };

    const updatePeep = (peep: CrowdPeep, dt: number): boolean => {
      peep.elapsed += dt * peep.timeScale;
      if (peep.elapsed >= peep.duration) {
        return true;
      }

      const progress = peep.elapsed / peep.duration;
      peep.x = peep.startX + (peep.endX - peep.startX) * progress;

      // 0.25s yoyo bounce matching normalWalk (-10px step lift)
      const yDuration = 0.25;
      const stepPhase = (peep.elapsed / yDuration) % 2;
      const bounceT = stepPhase <= 1 ? stepPhase : 2 - stepPhase;
      const easedBounce = 1 - (1 - bounceT) * (1 - bounceT);
      peep.y = peep.startY - 10 * easedBounce;
      return false;
    };

    const renderFrame = () => {
      if (!stage.width || !stage.height) return;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, stage.width, stage.height);

      let scaleY = 1;
      if (canvas.clientWidth < 960) {
        scaleY = 0.5;
      }
      if (canvas.clientWidth < 480) {
        scaleY = 0.35;
      }

      for (let i = 0; i < crowd.length; i++) {
        const peep = crowd[i];
        ctx.save();
        ctx.translate(peep.x, peep.y);
        ctx.scale(peep.scaleX, scaleY);
        ctx.drawImage(
          peep.image,
          peep.rect[0],
          peep.rect[1],
          peep.rect[2],
          peep.rect[3],
          0,
          0,
          peep.width,
          peep.height
        );
        ctx.restore();
      }
    };

    const tick = (now: number) => {
      if (isDisposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      if (isVisible && crowd.length > 0) {
        const finished: CrowdPeep[] = [];
        for (let i = 0; i < crowd.length; i++) {
          if (updatePeep(crowd[i], dt)) {
            finished.push(crowd[i]);
          }
        }

        if (finished.length > 0) {
          for (let i = 0; i < finished.length; i++) {
            const done = finished[i];
            const index = crowd.indexOf(done);
            if (index !== -1) crowd.splice(index, 1);
            availablePeeps.push(done);
            addPeepToCrowd(0);
          }
        }

        renderFrame();
      }

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const resize = () => {
      if (isDisposed || allPeeps.length === 0) return;
      const dpr = window.devicePixelRatio || 1;
      stage.width = canvas.clientWidth;
      stage.height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(stage.width * dpr));
      canvas.height = Math.max(1, Math.floor(stage.height * dpr));

      crowd.length = 0;
      availablePeeps.length = 0;
      availablePeeps.push(...allPeeps);

      while (availablePeeps.length > 0) {
        addPeepToCrowd(Math.random());
      }

      // Compute initial positions immediately so frame 0 is fully populated
      for (let i = 0; i < crowd.length; i++) {
        updatePeep(crowd[i], 0);
      }
      renderFrame();
    };

    const createPeeps = () => {
      const {rows, cols} = CROWD_CONFIG;
      const {naturalWidth: width, naturalHeight: height} = img;
      if (!width || !height) return;

      const total = rows * cols;
      const rectWidth = width / rows;
      const rectHeight = height / cols;

      allPeeps.length = 0;
      for (let i = 0; i < total; i++) {
        allPeeps.push({
          image: img,
          rect: [
            (i % rows) * rectWidth,
            ((i / rows) | 0) * rectHeight,
            rectWidth,
            rectHeight,
          ],
          width: rectWidth,
          height: rectHeight,
          x: 0,
          y: 0,
          anchorY: 0,
          scaleX: 1,
          startX: 0,
          endX: 0,
          startY: 0,
          elapsed: 0,
          duration: 10,
          timeScale: 1,
        });
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
        if (isVisible) {
          lastTime = performance.now();
        }
      },
      {threshold: 0.01}
    );
    observer.observe(container);

    const resizeObserver = new ResizeObserver(() => {
      resize();
    });
    resizeObserver.observe(canvas);

    img.onload = () => {
      if (isDisposed) return;
      createPeeps();
      resize();
      lastTime = performance.now();
      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    img.src = CROWD_CONFIG.src;

    window.addEventListener('resize', resize);

    return () => {
      isDisposed = true;
      img.onload = null;
      if (rafId) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [reduceMotion]);

  return (
    <>
      <div
        ref={containerRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[220px] w-full overflow-hidden transition-opacity duration-300 sm:h-[320px] lg:h-[430px] ${
          isDark
            ? 'opacity-[0.44] mix-blend-luminosity'
            : 'opacity-[0.28] mix-blend-multiply'
        }`}
        style={{
          maskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.14) 18%, rgba(0, 0, 0, 0.72) 48%, black 100%)',
          WebkitMaskImage:
            'linear-gradient(to bottom, transparent 0%, rgba(0, 0, 0, 0.14) 18%, rgba(0, 0, 0, 0.72) 48%, black 100%)',
        }}
      >
        <canvas
          id="crowd-canvas"
          ref={canvasRef}
          aria-label="Animated crowd of people walking behind LYNQQ"
          className="block h-full w-full"
        />
      </div>
      {/* Soft atmospheric glaze starting at 0 opacity so there is zero horizontal seam above the walking crowd */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[220px] w-full sm:h-[320px] lg:h-[430px]"
        style={{
          background: isDark
            ? 'linear-gradient(180deg, rgba(11, 34, 102, 0) 0%, rgba(11, 34, 102, 0.12) 42%, rgba(19, 62, 184, 0.3) 100%)'
            : 'linear-gradient(180deg, rgba(198, 217, 255, 0) 0%, rgba(198, 217, 255, 0.12) 42%, rgba(155, 196, 255, 0.26) 100%)',
        }}
      />
    </>
  );
};

/**
 * Section 9: Borderless closing CTA blended seamlessly into the continuous footer canvas.
 */
const JoinCrowdSection: React.FC<{onJoin: () => void}> = ({onJoin}) => {
  return (
    <section
      id="section-9"
      aria-labelledby="section-9-heading"
      className="relative z-10 w-full px-6 pb-16 pt-12 text-center sm:px-10 sm:pb-20 sm:pt-16 lg:pb-24 lg:pt-20"
    >
      <div className="mx-auto flex max-w-[780px] flex-col items-center">
        <h2
          id="section-9-heading"
          className="font-display text-[clamp(2rem,4.6vw,3.85rem)] leading-[1.06] font-semibold tracking-[-0.04em] text-[#0A131A] [text-wrap:balance] dark:text-white"
        >
          Leave the confusion behind.
          <span className="mt-1 block text-[#0070FF] dark:text-[#60A5FA]">
            Step in with LYNQQ.
          </span>
        </h2>

        <p className="mt-5 max-w-[46ch] text-[15px] leading-[1.55] font-normal text-[#4B5563] [text-wrap:balance] dark:text-white/68 sm:text-[17px]">
          Join thousands of builders, advice seekers, and verified mentors turning open questions into clear next moves.
        </p>

        <button
          type="button"
          onClick={onJoin}
          className="mt-8 inline-flex items-center justify-center rounded-full bg-[#0070FF] px-7 py-3.5 font-display text-[15px] font-semibold tracking-[-0.01em] text-white shadow-[0_14px_34px_rgba(0,112,255,0.34)] transition-all hover:-translate-y-0.5 hover:bg-[#005FE0] hover:shadow-[0_18px_40px_rgba(0,112,255,0.44)] active:translate-y-0 cursor-pointer"
        >
          Join LYNQQ now
        </button>
      </div>
    </section>
  );
};

interface FooterLinkItem {
  label: string;
  href?: string;
  action?: 'login';
  infoPage?: PublicInfoPageId;
}

const FOOTER_COLUMNS: Array<{
  heading: string;
  emphasis?: boolean;
  links: FooterLinkItem[];
}> = [
  {
    heading: 'PLATFORM',
    links: [
      {label: 'EXPERTS', href: '#section-2'},
      {label: '1-ON-1 SESSIONS', href: '#section-6'},
      {label: 'MENTORSHIP', href: '#section-7'},
      {label: 'DOCS', href: PUBLIC_INFO_PATHS.docs, infoPage: 'docs'},
    ],
  },
  {
    heading: 'FOR EVERYONE',
    links: [
      {label: 'ADVICE SEEKERS', href: '#section-5'},
      {label: 'FOR MENTORS', href: '#section-7'},
      {label: 'JOIN LYNQQ', action: 'login'},
    ],
  },
  {
    heading: 'COMPANY',
    emphasis: true,
    links: [
      {label: 'ABOUT', href: PUBLIC_INFO_PATHS.about, infoPage: 'about'},
      {label: 'COMMUNITY', href: PUBLIC_INFO_PATHS.community, infoPage: 'community'},
      {label: 'GET STARTED', action: 'login'},
      {label: 'CONTACT', href: PUBLIC_INFO_PATHS.contact, infoPage: 'contact'},
    ],
  },
];

/**
 * Full-bleed monumental architectural footer sharing the continuous atmospheric
 * canvas with Section 9 and the animated walking crowd behind the LYNQQ wordmark.
 */
const LandingFooter: React.FC<{
  onLogin: () => void;
  onOpenInfoPage?: (page: PublicInfoPageId) => void;
}> = ({onLogin, onOpenInfoPage}) => {
  const handleAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    href?: string
  ) => {
    if (!href || !href.startsWith('#')) return;
    e.preventDefault();
    const target = document.querySelector(href);
    target?.scrollIntoView({behavior: 'smooth'});
  };

  const handleInfoClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    page: PublicInfoPageId
  ) => {
    if (!onOpenInfoPage) return;
    e.preventDefault();
    onOpenInfoPage(page);
  };

  return (
    <footer aria-label="Site footer" className="relative w-full">
      <div className="relative z-10 mx-auto flex w-full flex-col px-4 pb-4 pt-12 sm:px-7 sm:pb-6 sm:pt-16 lg:px-10 lg:pb-8 lg:pt-20">
        {/* Top row: 3 nav columns on the left, social links on the right */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="grid grid-cols-3 gap-5 sm:gap-10 lg:col-span-6">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.heading} className="flex flex-col gap-3">
                <h3 className="font-mono text-[11px] leading-none font-medium tracking-[0.09em] text-[#0A131A]/45 uppercase dark:text-white/45 sm:text-[12px]">
                  {col.heading}
                </h3>
                <ul className="flex flex-col gap-2.5">
                  {col.links.map((item) => {
                    const linkClass = col.emphasis
                      ? 'font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A] uppercase transition-opacity hover:opacity-65 dark:text-white sm:text-[12px]'
                      : 'font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A]/52 uppercase transition-colors hover:text-[#0A131A] dark:text-white/55 dark:hover:text-white sm:text-[12px]';

                    return (
                      <li key={item.label}>
                        {item.action === 'login' ? (
                          <button
                            type="button"
                            onClick={onLogin}
                            className={`${linkClass} cursor-pointer text-left`}
                          >
                            {item.label}
                          </button>
                        ) : item.infoPage ? (
                          <a
                            href={item.href}
                            onClick={(e) => handleInfoClick(e, item.infoPage!)}
                            className={linkClass}
                          >
                            {item.label}
                          </a>
                        ) : (
                          <a
                            href={item.href}
                            onClick={(e) => handleAnchorClick(e, item.href)}
                            className={linkClass}
                          >
                            {item.label}
                          </a>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3 lg:col-span-6 lg:justify-end lg:gap-x-12 lg:pl-10">
            {SITE_SOCIALS.map((social) => (
              <a
                key={social.id}
                href={social.href}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A] uppercase transition-opacity hover:opacity-60 dark:text-white sm:text-[12px]"
              >
                {social.label}
              </a>
            ))}
          </div>
        </div>

        {/* Generous atmospheric breathing space matching the reference footer */}
        <div className="mt-24 flex flex-col gap-3 sm:mt-36 sm:flex-row sm:items-center sm:justify-between lg:mt-44">
          <p className="font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A]/60 uppercase dark:text-white/65 sm:text-[12px]">
            © {new Date().getFullYear()} LYNQQ. ALL RIGHTS RESERVED.
          </p>

          <div className="flex flex-wrap items-center gap-6 sm:gap-12 lg:gap-16">
            <a
              href={PUBLIC_INFO_PATHS.docs}
              onClick={(e) => handleInfoClick(e, 'docs')}
              className="font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A] uppercase transition-opacity hover:opacity-60 dark:text-white sm:text-[12px]"
            >
              DOCS
            </a>
            <a
              href={PUBLIC_INFO_PATHS.terms}
              onClick={(e) => handleInfoClick(e, 'terms')}
              className="font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A] uppercase transition-opacity hover:opacity-60 dark:text-white sm:text-[12px]"
            >
              TERMS &amp; CONDITIONS
            </a>
            <a
              href={PUBLIC_INFO_PATHS.privacy}
              onClick={(e) => handleInfoClick(e, 'privacy')}
              className="font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A] uppercase transition-opacity hover:opacity-60 dark:text-white sm:text-[12px]"
            >
              PRIVACY POLICY
            </a>
          </div>
        </div>

        {/* Monumental edge-to-edge LYNQQ dot-matrix wordmark floating cleanly in front of the crowd */}
        <div className="mt-5 w-full sm:mt-7 lg:mt-8">
          <LynqqLogo
            decorative
            className="block h-auto w-full select-none text-[#06090F] drop-shadow-[0_4px_20px_rgba(255,255,255,0.45)] dark:text-white dark:drop-shadow-[0_10px_34px_rgba(3,10,38,0.62)]"
          />
        </div>
      </div>
    </footer>
  );
};

/** Hand holding the device; the recording plays behind the transparent screen. */
const PhoneInHand: React.FC<{className?: string}> = ({className}) => {
  const reduceMotion = usePrefersReducedMotion();

  return (
    <div
      className={
        className ??
        'relative aspect-[1086/1448] w-[min(124vw,81dvh,540px)] shrink-0 -translate-x-[7.8%] translate-y-[4%] drop-shadow-[0_28px_46px_rgba(12,35,88,0.24)] dark:drop-shadow-[0_32px_60px_rgba(0,0,0,0.65)] sm:w-[min(86vw,81dvh,740px)] lg:h-[min(108dvh,1200px)] lg:w-auto lg:translate-y-[4%]'
      }
    >
      {/* Video first (behind), photo second (in front): the opaque bezel and
          hand overlap the video, so it reads as a real screen behind glass. */}
      <div
        className="absolute z-0 overflow-hidden bg-black"
        style={{
          ...SCREEN_VIDEO_BOX,
          // Match the screen cut-out's corner radius (~65px + the 6px bleed)
          // so the video never pokes past the phone's rounded corners.
          borderRadius: '15.6% / 7.0%',
        }}
      >
        <video
          key={SCREEN_VIDEO.mp4}
          className="h-full w-full origin-center scale-[1.01] object-cover"
          src={SCREEN_VIDEO.mp4}
          poster={SCREEN_VIDEO.poster}
          autoPlay={!reduceMotion}
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
        />
      </div>

      <img
        src="/Hand-img.png"
        alt="Hand holding phone running the LYNQQ app"
        draggable={false}
        width={1086}
        height={1448}
        className="relative z-10 block h-full w-full select-none"
      />
    </div>
  );
};

/** Respect the OS "reduce motion" setting: keep the poster frame instead of autoplaying. */
function usePrefersReducedMotion() {
  const [reduceMotion, setReduceMotion] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduceMotion(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return reduceMotion;
}
