import React, {useEffect, useState} from 'react';
import {LogIn} from 'lucide-react';
import {LinkLogo} from './LinkLogo';
import {PWAInstallButton} from './PWAInstallButton';

interface LandingPageProps {
  onLogin: () => void;
  /** Fired after a successful PWA install so we can skip marketing screens. */
  onInstalled?: () => void;
}

/**
 * Marketing landing page.
 * Composition mirrors the supplied reference: wordmark top-left, pill CTA
 * top-right, then a large rounded white canvas with a two-line gradient
 * headline, a soft magenta glow and a hand-held phone cropped by the canvas edge.
 */
export const LandingPage: React.FC<LandingPageProps> = ({onLogin, onInstalled}) => {
  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#F5F5F3] text-[#0A131A] antialiased">
      {/* Top bar */}
      <header className="relative z-30 flex w-full shrink-0 items-center justify-between px-5 pb-3.5 pt-4 sm:px-8 sm:pb-4 sm:pt-5 lg:px-12">
        <LinkLogo className="h-[18px] w-auto text-[#0A131A] sm:h-[24px]" />

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <PWAInstallButton variant="landing" onInstalled={onInstalled} />

          <button
            type="button"
            onClick={onLogin}
            className="group inline-flex h-10 items-center gap-2 rounded-full bg-white px-4 text-[13px] font-semibold tracking-[-0.01em] text-[#0A131A] shadow-[0_2px_10px_rgba(10,19,26,0.08)] ring-1 ring-black/[0.04] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(10,19,26,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A131A] active:translate-y-0 sm:h-11 sm:gap-2.5 sm:px-5 sm:text-sm"
          >
            <LogIn className="h-4 w-4 stroke-[2] text-[#0A131A]" aria-hidden="true" />
            <span>Log in</span>
          </button>
        </div>
      </header>

      {/* Hero canvas */}
      <main className="relative flex w-full flex-1 px-2 pb-0 sm:px-5 lg:px-9">
        <section className="relative flex w-full flex-1 flex-col overflow-hidden rounded-t-[26px] bg-white ring-1 ring-black/[0.035] sm:rounded-t-[36px] lg:rounded-[44px]">
          {/* Soft light wash across the canvas */}
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_85%_at_50%_-10%,#FFFFFF_0%,#FCFBFF_55%,#F8F5FF_100%)]"
            aria-hidden="true"
          />

          {/* Headline */}
          <div className="relative z-10 flex flex-col items-center px-5 pt-[clamp(2.5rem,6.8vh,6rem)] text-center">
            <h1 className="font-display text-[clamp(2.4rem,6.4vw,7rem)] leading-[0.94] font-semibold tracking-[-0.045em] [text-wrap:balance]">
              <span className="block bg-gradient-to-b from-[#9283fa] to-[#6f57f3] bg-clip-text text-transparent">
                Real experts.
              </span>
              <span className="block bg-gradient-to-b from-[#7a66f5] to-[#5f42f1] bg-clip-text text-transparent">
                Real momentum.
              </span>
            </h1>
            <p className="mt-[clamp(0.85rem,2.2vh,1.5rem)] max-w-[36ch] text-[clamp(0.8rem,1.35vw,1.05rem)] leading-relaxed font-medium text-[#0A131A]/50">
              Book 1-on-1 sessions with founders, operators and specialists — on your schedule.
            </p>
          </div>

          {/* Hand-held phone rising out of the bottom edge */}
          <div className="relative z-10 mt-[clamp(1.25rem,4.5vh,3.5rem)] flex w-full justify-center">
            {/* Magenta / violet halo behind the device */}
            <div
              className="pointer-events-none absolute left-1/2 top-[-6%] h-[105%] w-[min(118%,1140px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(224,193,255,0.62)_0%,rgba(233,190,250,0.4)_45%,rgba(245,203,241,0.18)_68%,rgba(255,255,255,0)_85%)] blur-[50px] sm:blur-[76px]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute left-1/2 top-[2%] h-[76%] w-[min(94%,900px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(214,160,255,0.9)_0%,rgba(237,167,246,0.62)_42%,rgba(247,193,236,0.28)_66%,rgba(255,255,255,0)_84%)] blur-[42px] sm:blur-[64px]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute left-1/2 top-[10%] h-[46%] w-[min(64%,520px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(255,205,242,0.95)_0%,rgba(243,174,255,0.55)_52%,rgba(255,255,255,0)_80%)] blur-[30px] sm:blur-[48px]"
              aria-hidden="true"
            />

            <div className="relative z-10 will-change-transform">
              <PhoneInHand />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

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
  webm: 'https://res.cloudinary.com/dmuk4wwep/video/upload/w_720,q_auto,vc_auto/Light_theme.webm',
  mp4: 'https://res.cloudinary.com/dmuk4wwep/video/upload/w_720,q_auto/Light_theme.mp4',
  poster: 'https://res.cloudinary.com/dmuk4wwep/video/upload/so_0,w_720/Light_theme.jpg',
};

/** Hand holding the device; the recording plays behind the transparent screen. */
const PhoneInHand: React.FC = () => {
  const reduceMotion = usePrefersReducedMotion();

  return (
    <div className="relative w-[min(130vw,520px)] -translate-x-[7.8%] drop-shadow-[0_28px_46px_rgba(84,33,70,0.22)] sm:w-[min(76vw,640px)] lg:w-[clamp(560px,47vw,700px)]">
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
          className="h-full w-full object-cover"
          poster={SCREEN_VIDEO.poster}
          autoPlay={!reduceMotion}
          muted
          loop
          playsInline
          preload="metadata"
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
        >
          <source src={SCREEN_VIDEO.webm} type="video/webm" />
          <source src={SCREEN_VIDEO.mp4} type="video/mp4" />
        </video>
      </div>

      <img
        src="/Hand-img.png"
        alt=""
        aria-hidden="true"
        draggable={false}
        width={1086}
        height={1448}
        className="relative z-10 block w-full select-none"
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
