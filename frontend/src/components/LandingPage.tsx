import React from 'react';
import {LogIn} from 'lucide-react';
import {LinkLogo} from './LinkLogo';
import {ExpertPortrait} from './ExpertPortrait';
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
 * headline, a soft magenta glow and a phone mockup cropped by the canvas edge.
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

          {/* Phone mockup rising out of the bottom edge */}
          <div className="relative z-10 mt-auto flex w-full justify-center">
            {/* Magenta / violet halo behind the device */}
            <div
              className="pointer-events-none absolute left-1/2 top-[-38%] h-[120%] w-[min(118%,1140px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(224,193,255,0.62)_0%,rgba(233,190,250,0.4)_45%,rgba(245,203,241,0.18)_68%,rgba(255,255,255,0)_85%)] blur-[50px] sm:blur-[76px]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute left-1/2 top-[4%] h-[86%] w-[min(94%,900px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(214,160,255,0.9)_0%,rgba(237,167,246,0.62)_42%,rgba(247,193,236,0.28)_66%,rgba(255,255,255,0)_84%)] blur-[42px] sm:blur-[64px]"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute left-1/2 top-[16%] h-[54%] w-[min(64%,520px)] -translate-x-1/2 bg-[radial-gradient(closest-side,rgba(255,205,242,0.95)_0%,rgba(243,174,255,0.55)_52%,rgba(255,255,255,0)_80%)] blur-[30px] sm:blur-[48px]"
              aria-hidden="true"
            />

            <div className="relative z-10 translate-y-[26%] will-change-transform">
              <PhoneMockup />
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};

/** Dark, hand-held style phone frame with the LINK mentor screen inside. */
const PhoneMockup: React.FC = () => {
  return (
    <div className="relative w-[min(64vw,270px)] sm:w-[min(34vw,300px)] lg:w-[clamp(300px,24vw,360px)]">
      {/* Side hardware buttons */}
      <span className="absolute -left-[3px] top-[16%] h-8 w-[3px] rounded-l-[2px] bg-gradient-to-b from-[#6a3c44] to-[#3a1d22] sm:h-10" aria-hidden="true" />
      <span className="absolute -left-[3px] top-[29%] h-12 w-[3px] rounded-l-[2px] bg-gradient-to-b from-[#6a3c44] to-[#3a1d22] sm:h-16" aria-hidden="true" />
      <span className="absolute -right-[3px] top-[24%] h-14 w-[3px] rounded-r-[2px] bg-gradient-to-b from-[#6a3c44] to-[#3a1d22] sm:h-[74px]" aria-hidden="true" />

      {/* Maroon metallic frame */}
      <div className="relative rounded-[clamp(26px,3vw,48px)] bg-[linear-gradient(140deg,#7a4750_0%,#3d2027_28%,#2a1418_52%,#5c333b_76%,#2b1419_100%)] p-[clamp(4px,0.55vw,8px)] shadow-[0_40px_80px_-30px_rgba(70,26,48,0.55),0_10px_26px_-8px_rgba(20,8,16,0.45)]">
        <div className="relative overflow-hidden rounded-[clamp(22px,2.6vw,42px)] bg-[#120a0d] p-[2px]">
          <div className="relative aspect-[9/19.5] overflow-hidden rounded-[clamp(20px,2.4vw,40px)] bg-[linear-gradient(165deg,#9585f4_0%,#7d68ea_48%,#6247cf_100%)]">
            {/* Status bar */}
            <div className="relative flex items-center justify-between px-4 pt-3 text-[9px] font-semibold tracking-tight text-white/95 sm:px-5">
              <span>9:41</span>
              <div className="flex items-center gap-1" aria-hidden="true">
                <svg width="13" height="8" viewBox="0 0 13 8" fill="none">
                  <rect x="0" y="5" width="2.2" height="3" rx="0.6" fill="currentColor" />
                  <rect x="3.4" y="3.4" width="2.2" height="4.6" rx="0.6" fill="currentColor" />
                  <rect x="6.8" y="1.8" width="2.2" height="6.2" rx="0.6" fill="currentColor" />
                  <rect x="10.2" y="0" width="2.2" height="8" rx="0.6" fill="currentColor" />
                </svg>
                <svg width="12" height="9" viewBox="0 0 12 9" fill="none">
                  <path d="M0.6 3.1C3.6 0.2 8.4 0.2 11.4 3.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <path d="M2.7 5.4C4.5 3.8 7.5 3.8 9.3 5.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  <circle cx="6" cy="7.6" r="1.2" fill="currentColor" />
                </svg>
                <svg width="19" height="9" viewBox="0 0 19 9" fill="none">
                  <rect x="0.5" y="0.5" width="15.5" height="8" rx="2.3" stroke="currentColor" strokeOpacity="0.55" />
                  <rect x="2.2" y="2.2" width="11" height="4.6" rx="1.2" fill="currentColor" />
                  <path d="M17.6 3.1V6C18.6 5.7 18.6 3.4 17.6 3.1Z" fill="currentColor" fillOpacity="0.6" />
                </svg>
              </div>
            </div>

            {/* Dynamic island */}
            <span className="absolute left-1/2 top-[7px] h-[clamp(10px,1.4vw,15px)] w-[30%] -translate-x-1/2 rounded-full bg-[#0b0709]" aria-hidden="true" />

            {/* Step progress */}
            <div className="mt-[clamp(0.9rem,3.6vw,1.6rem)] flex gap-1 px-4 sm:px-5" aria-hidden="true">
              {[0, 1, 2, 3].map((step) => (
                <span
                  key={step}
                  className={`h-[3px] flex-1 rounded-full ${step === 0 ? 'bg-white/85' : 'bg-white/30'}`}
                />
              ))}
            </div>

            {/* Section header */}
            <div className="mt-3 flex items-start justify-between gap-2 px-4 sm:px-5">
              <div>
                <p className="font-display text-[clamp(0.6rem,1.6vw,0.78rem)] font-semibold leading-tight text-white">
                  Mentors
                </p>
                <p className="mt-1 text-[clamp(0.5rem,1.3vw,0.62rem)] leading-snug text-white/80">
                  Book a 1:1 with a verified expert
                </p>
              </div>
              <span className="grid h-[clamp(16px,2.6vw,22px)] w-[clamp(16px,2.6vw,22px)] shrink-0 place-items-center rounded-full bg-white/25 text-white ring-1 ring-white/30">
                <svg viewBox="0 0 10 10" className="h-[45%] w-[45%]" fill="none" aria-hidden="true">
                  <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </span>
            </div>

            {/* Mentor visual */}
            <div className="absolute inset-x-0 bottom-0 top-[27%] overflow-hidden">
              <ExpertPortrait
                variant="claire"
                preserveAspectRatio="xMidYMin slice"
                className="h-full w-full"
              />
              <div
                className="absolute inset-0 bg-[#7d68ea] opacity-[0.22] mix-blend-color"
                aria-hidden="true"
              />
              <div
                className="absolute inset-x-0 top-0 h-[20%] bg-[linear-gradient(180deg,#7d68ea_0%,rgba(125,104,234,0.55)_45%,rgba(125,104,234,0)_100%)]"
                aria-hidden="true"
              />
              <div
                className="absolute inset-x-0 bottom-0 h-2/5 bg-[linear-gradient(180deg,rgba(98,71,207,0)_0%,rgba(84,58,186,0.55)_45%,rgba(66,44,158,0.92)_100%)]"
                aria-hidden="true"
              />

              {/* Booking card */}
              <div className="absolute inset-x-2 bottom-2 rounded-[clamp(10px,1.6vw,16px)] bg-white/95 p-[clamp(6px,1.3vw,10px)] shadow-[0_10px_30px_-12px_rgba(12,6,40,0.6)] backdrop-blur">
                <div className="flex items-center gap-2">
                  <span className="grid h-[clamp(18px,3vw,26px)] w-[clamp(18px,3vw,26px)] place-items-center rounded-full bg-[#6a4ff2] text-[clamp(0.4rem,0.9vw,0.6rem)] font-bold text-white">
                    CN
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[clamp(0.45rem,1.2vw,0.66rem)] font-semibold leading-tight text-[#0A131A]">
                      Claire Novak
                    </p>
                    <p className="truncate text-[clamp(0.4rem,1vw,0.56rem)] leading-tight text-[#0A131A]/55">
                      Product &amp; AI · $180/hr
                    </p>
                  </div>
                  <span className="ml-auto shrink-0 rounded-full bg-[#0A131A] px-2 py-[3px] text-[clamp(0.36rem,0.9vw,0.52rem)] font-semibold text-white">
                    Book
                  </span>
                </div>
              </div>
            </div>

            {/* Home indicator */}
            <span className="absolute bottom-1 left-1/2 h-[3px] w-[28%] -translate-x-1/2 rounded-full bg-white/45" aria-hidden="true" />
          </div>
        </div>
      </div>
    </div>
  );
};
