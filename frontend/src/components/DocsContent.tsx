import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import {
  ADVICE_SEEKER_ONBOARDING_STEPS,
  DISCOVERY_SECTORS,
  DOC_MODULES,
  INSTALL_PLATFORMS,
  MEDIA_GUIDELINES,
  MENTOR_APPLICATION_STEPS,
  MENTOR_ONBOARDING_STEPS,
  SCHEDULED_BOOKING_STEPS,
  SUPPORT_FAQS,
  VERIFICATION_DOCUMENTS,
  WALLET_BILLING_RULES,
  type FlowStep,
} from '../data/docsData';
import { SITE_CONTACT, type PublicInfoPageId } from '../data/siteInfo';
import { DocumentModuleSidebar, type SidebarQuickLink } from './DocumentModuleSidebar';

interface DocsContentProps {
  onNavigatePage: (page: PublicInfoPageId) => void;
}

const DOCS_QUICK_LINKS: ReadonlyArray<SidebarQuickLink> = [
  { label: 'Terms & Conditions', page: 'terms', emphasized: true },
  { label: 'Privacy Policy', page: 'privacy' },
  { label: 'Need help? Contact us', page: 'contact' },
];

export const DocsContent: React.FC<DocsContentProps> = ({ onNavigatePage }) => {
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const [expandedModuleId, setExpandedModuleId] = useState<string>(DOC_MODULES[0].id);
  const [activeTopicId, setActiveTopicId] = useState<string>(DOC_MODULES[0].topics[0].id);
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [canScrollMore, setCanScrollMore] = useState<boolean>(true);

  const flatTopics = useMemo(
    () =>
      DOC_MODULES.flatMap((mod) =>
        mod.topics.map((topic) => ({ topicId: topic.id, moduleId: mod.id })),
      ),
    [],
  );

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    container.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    setCanScrollMore(container.scrollHeight - container.clientHeight > 8);
  }, []);

  const scrollToTopic = (topicId: string) => {
    const target = document.getElementById(topicId);
    if (!target) return;

    const container = scrollContainerRef.current;
    const isSplitScrollable =
      container && window.innerWidth >= 1024 && container.scrollHeight > container.clientHeight;

    if (isSplitScrollable) {
      const topDelta =
        target.getBoundingClientRect().top - container.getBoundingClientRect().top;
      container.scrollTo({
        top: Math.max(0, container.scrollTop + topDelta - 14),
        behavior: 'smooth',
      });
      return;
    }

    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSelectModule = (moduleId: string, firstTopicId: string) => {
    if (expandedModuleId === moduleId) {
      setExpandedModuleId('');
      return;
    }
    setExpandedModuleId(moduleId);
    if (firstTopicId) {
      setActiveTopicId(firstTopicId);
      scrollToTopic(firstTopicId);
    }
  };

  const handleSelectTopic = (
    e: React.MouseEvent<HTMLAnchorElement>,
    topicId: string,
    moduleId: string,
  ) => {
    e.preventDefault();
    setExpandedModuleId(moduleId);
    setActiveTopicId(topicId);
    scrollToTopic(topicId);
  };

  const handleRightPaneScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    setScrollProgress(maxScroll > 0 ? Math.min(1, container.scrollTop / maxScroll) : 0);
    setCanScrollMore(maxScroll - container.scrollTop > 16);

    const containerTop = container.getBoundingClientRect().top;
    let current = flatTopics[0];
    for (const item of flatTopics) {
      const el = document.getElementById(item.topicId);
      if (!el) continue;
      if (el.getBoundingClientRect().top - containerTop <= 96) {
        current = item;
      } else {
        break;
      }
    }
    if (current) {
      setActiveTopicId(current.topicId);
      setExpandedModuleId((prev) => (prev === current.moduleId ? prev : current.moduleId));
    }
  };

  return (
    <div className="mt-4 sm:mt-6">
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#0A131A]/55 dark:text-white/55">
        <span>Documentation</span>
        <span aria-hidden="true">·</span>
        <span>Updated {SITE_CONTACT.effectiveDate}</span>
        <span aria-hidden="true">·</span>
        <span>LYNQQ Complete User &amp; Mentor Guide</span>
      </div>

      <h1 className="mt-4 max-w-[18ch] font-display text-[clamp(2.35rem,5.4vw,4.25rem)] leading-[1.03] font-semibold tracking-[-0.045em] text-[#0A131A] [text-wrap:balance] dark:text-white">
        LYNQQ Documentation
      </h1>

      <p className="mt-5 max-w-[66ch] text-[16px] leading-[1.65] text-[#0A131A]/70 dark:text-white/70 sm:text-[18px]">
        Step-by-step walkthrough of the entire LYNQQ experience—from creating and verifying your
        account to onboarding, finding mentors, booking 1-on-1 calls, pay-per-minute billing, AI
        session notes, becoming a verified mentor, and withdrawing earnings.
      </p>

      <div className="mt-10 grid grid-cols-1 gap-8 border-t border-[#0A131A]/[0.08] pt-9 dark:border-white/[0.08] lg:grid-cols-12 lg:items-start lg:gap-10">
        {/* Fixed Non-Scrolling Module Tree Card */}
        <DocumentModuleSidebar
          heading="Documentation Modules"
          modules={DOC_MODULES}
          expandedModuleId={expandedModuleId}
          activeTopicId={activeTopicId}
          navLabel="Documentation modules"
          quickLinks={DOCS_QUICK_LINKS}
          onSelectModule={handleSelectModule}
          onSelectTopic={handleSelectTopic}
          onNavigatePage={onNavigatePage}
        />

        {/* Independently Scrollable Right-Side Details Pane */}
        <div className="relative min-w-0 lg:col-span-8 lg:h-[min(740px,calc(100dvh-200px))] lg:min-h-[580px]">
          <div
            aria-hidden="true"
            className="hidden h-[2px] w-full overflow-hidden rounded-full bg-[#0A131A]/[0.06] dark:bg-white/[0.08] lg:block"
          >
            <div
              className="h-full origin-left bg-[#0070FF] transition-transform duration-150 dark:bg-[#73EBFF]"
              style={{ transform: `scaleX(${Math.max(0.06, scrollProgress)})` }}
            />
          </div>

          <article
            ref={scrollContainerRef}
            onScroll={handleRightPaneScroll}
            tabIndex={0}
            aria-label="LYNQQ documentation details"
            className="space-y-12 focus:outline-none lg:absolute lg:inset-x-0 lg:bottom-0 lg:top-4 lg:overflow-y-auto lg:overscroll-y-contain lg:pb-16 lg:pr-3"
          >
            {/* ==================== MODULE 1: ONBOARDING & SETUP ==================== */}
            <ModuleHeader number="01" title="Onboarding & Setup" tag="Core" />

            <section id="doc-what-is-lynqq" className="scroll-mt-4">
              <TopicHeading title="What is LYNQQ & Roles" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74 sm:text-[15.5px]">
                LYNQQ is a mentorship network where you connect 1-on-1 with manually verified
                founders, executives, designers, engineers, and industry specialists for focused
                pay-per-minute consultations, community insights, and direct messaging.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-5 border-t border-[#0A131A]/[0.07] pt-5 dark:border-white/[0.08] sm:grid-cols-2">
                <div>
                  <h4 className="font-display text-[15.5px] font-semibold text-[#0A131A] dark:text-white">
                    Advice Seekers (Members)
                  </h4>
                  <p className="mt-1.5 text-[14px] leading-[1.64] text-[#0A131A]/72 dark:text-white/72">
                    Browse verified experts, watch short mentor demo videos, top up your LYNQQ
                    Wallet, book scheduled or Instant Connect calls, receive private AI session
                    notes, and message mentors.
                  </p>
                </div>
                <div>
                  <h4 className="font-display text-[15.5px] font-semibold text-[#0A131A] dark:text-white">
                    Verified Mentors
                  </h4>
                  <p className="mt-1.5 text-[14px] leading-[1.64] text-[#0A131A]/72 dark:text-white/72">
                    Everyone signs up as a standard member first. To become a verified mentor, open
                    your <span className="font-semibold text-[#0A131A] dark:text-white">Profile</span>{' '}
                    section, click{' '}
                    <span className="font-semibold text-[#0A131A] dark:text-white">
                      Apply as Professional
                    </span>
                    , and once your application is approved by our admin team, your account
                    automatically upgrades to Mentor.
                  </p>
                </div>
              </div>
            </section>

            <section
              id="doc-seeker-onboarding"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Advice Seeker Onboarding & Setup" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Looking to learn from verified founders, operators, and specialists? Follow these
                four steps to go from sign-up to your first 1-on-1 session:
              </p>
              <StepList steps={ADVICE_SEEKER_ONBOARDING_STEPS} />
            </section>

            <section
              id="doc-mentor-onboarding"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Mentor Onboarding & Setup (How to Become a Mentor)" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Mentors do not have a separate public signup form. Every mentor first signs up as a
                regular user, completes profile setup, submits an{' '}
                <span className="font-semibold text-[#0A131A] dark:text-white">
                  Apply as Professional
                </span>{' '}
                application from their Profile section, and becomes a Verified Mentor after admin
                approval:
              </p>
              <StepList steps={MENTOR_ONBOARDING_STEPS} />
            </section>

            <section
              id="doc-install-theme"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Install App & Appearance" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                LYNQQ runs directly in your browser and can also be installed onto your phone or
                computer for instant home-screen launch, cleaner full-screen video calls, and timely
                booking alerts. Toggle Light or Dark mode anytime from the sun/moon icon in the top
                bar.
              </p>

              <dl className="mt-5 divide-y divide-[#0A131A]/[0.07] border-t border-[#0A131A]/[0.07] dark:divide-white/[0.08] dark:border-white/[0.08]">
                {INSTALL_PLATFORMS.map((item) => (
                  <div
                    key={item.platform}
                    className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-12 sm:gap-4"
                  >
                    <dt className="text-[13.5px] font-semibold text-[#0A131A] dark:text-white sm:col-span-4">
                      {item.platform}
                    </dt>
                    <dd className="text-[14px] leading-[1.64] text-[#0A131A]/72 dark:text-white/72 sm:col-span-8">
                      {item.steps}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            {/* ==================== MODULE 2: MENTORS & BOOKING ==================== */}
            <ModuleHeader number="02" title="Mentors & Booking" tag="Book" />

            <section id="doc-discover-mentors" className="scroll-mt-4">
              <TopicHeading title="Discovering Verified Mentors" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Every mentor displayed in the directory has been reviewed for real-world experience.
                Use search, ratings, per-minute rate filters, live availability, and sector views to
                find the right match:
              </p>

              <dl className="mt-5 divide-y divide-[#0A131A]/[0.07] border-t border-[#0A131A]/[0.07] dark:divide-white/[0.08] dark:border-white/[0.08]">
                {DISCOVERY_SECTORS.map((sector) => (
                  <div
                    key={sector.name}
                    className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-12 sm:gap-4"
                  >
                    <dt className="text-[13.5px] font-semibold text-[#0A131A] dark:text-white sm:col-span-3">
                      {sector.name}
                    </dt>
                    <dd className="text-[14px] leading-[1.64] text-[#0A131A]/72 dark:text-white/72 sm:col-span-9">
                      {sector.focus}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section
              id="doc-scheduled-booking"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Scheduled 1-on-1 Booking Flow" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                When you want to plan ahead for an upcoming decision, pitch review, or career
                conversation, follow this booking flow:
              </p>
              <StepList steps={SCHEDULED_BOOKING_STEPS} />
            </section>

            <section
              id="doc-instant-connect"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Instant Connect (Talk Live Right Now)" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Look for mentors showing live availability when you need fast answers without
                waiting days for a calendar slot. Send an Instant Connect request with your topic;
                as soon as the mentor accepts, your private 1-on-1 video room opens immediately.
              </p>
            </section>

            <section
              id="doc-cancellations"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Cancellations & Declines" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                If your plans change before entering the live video room, you can cancel an
                unstarted booking from your Consultations list. If a mentor declines a request, a
                pending request expires, or an unstarted booking is cancelled, any pre-held amount
                is refunded automatically to your LYNQQ Wallet.
              </p>
            </section>

            {/* ==================== MODULE 3: WALLET & BILLING ==================== */}
            <ModuleHeader number="03" title="Wallet & Billing" tag="Wallet" />

            <section id="doc-per-minute-pricing" className="scroll-mt-4">
              <TopicHeading title="Pay-Per-Minute Pricing" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Instead of forcing rigid hourly packages, LYNQQ bills strictly by the minute from
                your wallet. Each mentor sets their rate between Rs 1/min and Rs 1,000/min, and that
                rate is locked for your session the moment you book.
              </p>

              <div className="mt-5 overflow-x-auto rounded-2xl border border-[#0A131A]/[0.08] dark:border-white/[0.09]">
                <table className="w-full min-w-[520px] border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#0A131A]/[0.08] bg-[#F7F9FD] text-[11px] font-medium tracking-[0.06em] text-[#0A131A]/55 uppercase dark:border-white/[0.09] dark:bg-[#0C1222] dark:text-white/55">
                      <th className="px-4 py-3 font-mono">Topic</th>
                      <th className="px-4 py-3 font-mono">Policy</th>
                      <th className="px-4 py-3 font-mono">How it works</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0A131A]/[0.06] dark:divide-white/[0.07]">
                    {WALLET_BILLING_RULES.map((row) => (
                      <tr key={row.topic} className="align-top">
                        <td className="px-4 py-3 font-semibold text-[#0A131A] dark:text-white">
                          {row.topic}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] font-medium whitespace-nowrap text-[#0070FF] tabular-nums dark:text-[#73EBFF]">
                          {row.detail}
                        </td>
                        <td className="px-4 py-3 text-[#0A131A]/72 dark:text-white/72">
                          {row.notes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              id="doc-wallet-topup"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Adding Funds via Razorpay" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Open the Wallet tab inside your workspace, choose or type any top-up amount between
                Rs 1 and Rs 1,00,000, and complete checkout via Razorpay (UPI, cards, or net
                banking). Once confirmed, your LYNQQ Wallet balance updates automatically—LYNQQ
                never stores your full card number, CVV, or UPI PIN.
              </p>
            </section>

            <section
              id="doc-live-metering"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Live Metering & Refunds" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Metering starts only when you enter the live video room and stops immediately when
                the call ends. Keep enough balance in your wallet for your planned call length; any
                unused balance remains safely in your wallet for future consultations.
              </p>
            </section>

            <section
              id="doc-feedback-history"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Feedback & Wallet History" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                After each completed session, submit a brief rating and review before booking your
                next call—this keeps mentor rankings genuine and useful. Every wallet top-up,
                metered consultation charge, and automatic refund is recorded clearly in your Wallet
                transaction history.
              </p>
            </section>

            {/* ==================== MODULE 4: LIVE ROOMS & AI NOTES ==================== */}
            <ModuleHeader number="04" title="Live Rooms & AI Notes" tag="Live" />

            <section id="doc-joining-call" className="scroll-mt-4">
              <TopicHeading title="Joining Your Video Room" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                When your session time arrives, open your Consultations tab and click Join Call.
                Allow camera and microphone permissions in your browser—no third-party meeting links
                or separate apps are required. Use headphones in quiet surroundings for the clearest
                audio and best AI notes accuracy.
              </p>
            </section>

            <section
              id="doc-ai-notes"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Live Notes & AI Summaries" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Stay focused on the conversation instead of scrambling to write everything down.
                During your session, the in-room LYNQQ Agent provides live shared notes; once the
                call concludes, it generates a private post-session summary, key highlights,
                actionable next steps, and a readable transcript directly on your consultation card.
              </p>
            </section>

            <section
              id="doc-session-privacy"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Private Recordings & Etiquette" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Session recordings and AI summaries are strictly private to the participating Member
                and Mentor inside LYNQQ. Live rooms include participant watermarking and privacy
                protections. External screen recording, downloading, or sharing private sessions
                without explicit written permission from both participants is prohibited.
              </p>
            </section>

            {/* ==================== MODULE 5: MENTOR TOOLS & PAYOUTS ==================== */}
            <ModuleHeader number="05" title="Mentor Tools & Payouts" tag="Mentor" />

            <section id="doc-mentor-apply" className="scroll-mt-4">
              <TopicHeading title="6-Step Application Details" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                When you click{' '}
                <span className="font-semibold text-[#0A131A] dark:text-white">
                  Apply as Professional
                </span>{' '}
                inside your Profile section, the verification flow walks you through these six
                steps before admin review:
              </p>
              <StepList steps={MENTOR_APPLICATION_STEPS} />
            </section>

            <section
              id="doc-verification-docs"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Verification Documents" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Verification files are stored privately for review only and are never displayed on
                your public profile. If you withdraw a pending application, your uploaded documents
                are removed automatically.
              </p>

              <div className="mt-5 overflow-x-auto rounded-2xl border border-[#0A131A]/[0.08] dark:border-white/[0.09]">
                <table className="w-full min-w-[480px] border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#0A131A]/[0.08] bg-[#F7F9FD] text-[11px] font-medium tracking-[0.06em] text-[#0A131A]/55 uppercase dark:border-white/[0.09] dark:bg-[#0C1222] dark:text-white/55">
                      <th className="px-4 py-3 font-mono">Document</th>
                      <th className="px-4 py-3 font-mono">Status</th>
                      <th className="px-4 py-3 font-mono">Why we ask</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0A131A]/[0.06] dark:divide-white/[0.07]">
                    {VERIFICATION_DOCUMENTS.map((doc) => (
                      <tr key={doc.name} className="align-top">
                        <td className="px-4 py-3 font-semibold text-[#0A131A] dark:text-white">
                          {doc.name}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[#0070FF] dark:text-[#73EBFF]">
                          {doc.requirement}
                        </td>
                        <td className="px-4 py-3 text-[#0A131A]/72 dark:text-white/72">
                          {doc.purpose}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              id="doc-mentor-workspace"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Managing Rate & Availability" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Inside the Mentor Workspace, you stay in full control of your schedule. Update your
                per-minute pricing anytime (existing bookings keep their snapshotted rate), edit
                recurring time slots, toggle Live Availability on whenever you are ready for Instant
                Connect calls, and accept or decline incoming requests.
              </p>
            </section>

            <section
              id="doc-mentor-withdrawals"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Earnings & Withdrawal Flow" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Completed session earnings settle directly into your Mentor Wallet. Open Earnings
                &amp; Payouts, save your preferred payout destination, and request any withdrawal
                from Rs 1 upward. Requested funds are held safely while reviewed for disbursement;
                if a withdrawal cannot be completed or is declined, the full held amount returns
                automatically to your wallet.
              </p>
            </section>

            {/* ==================== MODULE 6: COMMUNITY & SUPPORT ==================== */}
            <ModuleHeader number="06" title="Community & Support" tag="Help" />

            <section id="doc-posts-videos" className="scroll-mt-4">
              <TopicHeading title="Posts & Demo Video Limits" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Mentors can publish written insights and short demo videos (up to 2 minutes) to the
                main feed or directly to their profile demo gallery. Members can like, comment, and
                bookmark posts to revisit later.
              </p>

              <div className="mt-5 overflow-x-auto rounded-2xl border border-[#0A131A]/[0.08] dark:border-white/[0.09]">
                <table className="w-full min-w-[500px] border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#0A131A]/[0.08] bg-[#F7F9FD] text-[11px] font-medium tracking-[0.06em] text-[#0A131A]/55 uppercase dark:border-white/[0.09] dark:bg-[#0C1222] dark:text-white/55">
                      <th className="px-4 py-3 font-mono">Upload Type</th>
                      <th className="px-4 py-3 font-mono">Accepted Formats</th>
                      <th className="px-4 py-3 font-mono">Guidelines</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0A131A]/[0.06] dark:divide-white/[0.07]">
                    {MEDIA_GUIDELINES.map((item) => (
                      <tr key={item.type} className="align-top">
                        <td className="px-4 py-3 font-semibold text-[#0A131A] dark:text-white">
                          {item.type}
                        </td>
                        <td className="px-4 py-3 font-mono text-[12px] text-[#0070FF] dark:text-[#73EBFF]">
                          {item.formats}
                        </td>
                        <td className="px-4 py-3 text-[#0A131A]/72 dark:text-white/72">
                          {item.limits}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section
              id="doc-messaging-follows"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Direct Messaging & Follows" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Follow mentors whose work resonates with you to keep track of their posts and
                availability. Use direct messaging to clarify session fit or share follow-up links,
                and keep all bookings and payments inside LYNQQ so wallet protections and automatic
                refunds stay active.
              </p>
            </section>

            <section
              id="doc-faqs"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Common Questions" />
              <div className="mt-4 space-y-5">
                {SUPPORT_FAQS.map((faq) => (
                  <div key={faq.question}>
                    <h4 className="font-display text-[15.5px] font-semibold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                      {faq.question}
                    </h4>
                    <p className="mt-1.5 text-[14px] leading-[1.66] text-[#0A131A]/72 dark:text-white/72">
                      {faq.answer}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            <section
              id="doc-safety-contact"
              className="scroll-mt-4 border-t border-[#0A131A]/[0.07] pt-9 dark:border-white/[0.08]"
            >
              <TopicHeading title="Account Safety & Support" />
              <p className="mt-3 text-[15px] leading-[1.72] text-[#0A131A]/75 dark:text-white/74">
                Use a strong, unique password and never share verification codes with anyone. If you
                encounter suspicious activity, a billing question, or need help with your account or
                session, reach out to our team directly:
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]">
                <a
                  href={SITE_CONTACT.emailHref}
                  className="font-semibold text-[#0070FF] transition-opacity hover:opacity-75 dark:text-[#73EBFF]"
                >
                  {SITE_CONTACT.email}
                </a>
                <a
                  href={SITE_CONTACT.phoneHref}
                  className="font-mono text-[13px] text-[#0A131A]/70 tabular-nums transition-opacity hover:opacity-75 dark:text-white/70"
                >
                  {SITE_CONTACT.phoneDisplay}
                </a>
                <button
                  type="button"
                  onClick={() => onNavigatePage('contact')}
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-[#0A131A]/75 transition-colors hover:text-[#0070FF] dark:text-white/75 dark:hover:text-[#73EBFF]"
                >
                  <span>Open Contact Page</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </section>
          </article>

          {/* Subtle bottom fade cue when additional content remains below */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 bottom-0 hidden h-12 bg-gradient-to-t from-white via-white/80 to-transparent transition-opacity duration-200 dark:from-[#07090E] dark:via-[#07090E]/80 lg:block ${
              canScrollMore ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>
      </div>
    </div>
  );
};

const ModuleHeader: React.FC<{ number: string; title: string; tag: string }> = ({
  number,
  title,
  tag,
}) => (
  <div className="flex flex-wrap items-center gap-2.5 border-b border-[#0A131A]/[0.09] pb-3 pt-2 dark:border-white/[0.1]">
    <span className="font-mono text-[12px] font-semibold text-[#0070FF] tabular-nums dark:text-[#73EBFF]">
      Module {number}
    </span>
    <span aria-hidden="true" className="text-[#0A131A]/30 dark:text-white/30">
      ·
    </span>
    <h2 className="font-display text-[22px] leading-[1.15] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white sm:text-[26px]">
      {title}
    </h2>
    <span aria-hidden="true" className="text-[#0A131A]/30 dark:text-white/30">
      ·
    </span>
    <span className="font-mono text-[11.5px] font-medium text-[#0A131A]/50 dark:text-white/50">
      {tag}
    </span>
  </div>
);

const TopicHeading: React.FC<{ title: string }> = ({ title }) => (
  <h3 className="font-display text-[18.5px] leading-[1.25] font-semibold tracking-[-0.02em] text-[#0A131A] dark:text-white sm:text-[20px]">
    {title}
  </h3>
);

const StepList: React.FC<{ steps: ReadonlyArray<FlowStep> }> = ({ steps }) => (
  <ol className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
    {steps.map((item) => (
      <li
        key={item.step}
        className="rounded-2xl border border-[#0A131A]/[0.07] bg-[#F8FAFE] p-4 dark:border-white/[0.08] dark:bg-[#0B1120]/70"
      >
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-[11.5px] font-semibold text-[#0070FF] tabular-nums dark:text-[#73EBFF]">
            {item.step}
          </span>
          <h4 className="font-display text-[15px] font-semibold tracking-[-0.015em] text-[#0A131A] dark:text-white">
            {item.title}
          </h4>
        </div>
        <p className="mt-2 text-[13.5px] leading-[1.64] text-[#0A131A]/72 dark:text-white/72">
          {item.detail}
        </p>
      </li>
    ))}
  </ol>
);
