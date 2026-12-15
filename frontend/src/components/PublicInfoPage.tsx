import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Copy,
  LogIn,
  Mail,
  Moon,
  Phone,
  Send,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../App';
import {
  PUBLIC_INFO_PATHS,
  SITE_CONTACT,
  SITE_SOCIALS,
  type PublicInfoPageId,
} from '../data/siteInfo';
import { DocsContent } from './DocsContent';
import {
  DocumentModuleSidebar,
  type DocumentModuleGroup,
  type SidebarQuickLink,
} from './DocumentModuleSidebar';
import { LynqqLogo } from './LynqqLogo';

interface PublicInfoPageProps {
  page: PublicInfoPageId;
  theme: ThemeMode;
  isAuthenticated?: boolean;
  onToggleTheme: () => void;
  onNavigateHome: () => void;
  onBackToFooter: () => void;
  onNavigatePage: (page: PublicInfoPageId) => void;
  onPrimaryAction: () => void;
}

interface LegalClause {
  id: string;
  number: string;
  title: string;
  paragraphs: string[];
  bullets?: string[];
}

interface LegalModule {
  id: string;
  number: string;
  title: string;
  tag: string;
  clauses: LegalClause[];
}

const TERMS_CLAUSES: LegalClause[] = [
  {
    id: 'acceptance',
    number: '01',
    title: 'Acceptance of Terms & Eligibility',
    paragraphs: [
      'By creating an account, browsing, or booking a consultation on LYNQQ ("LYNQQ", "we", "our", or "us"), you agree to these Terms & Conditions and our Privacy Policy. If you do not agree, do not access or use the platform.',
      'You must be at least 18 years old and legally able to enter into binding agreements to register on LYNQQ. You agree to provide accurate registration details and complete email verification using the single-use verification code sent to your address.',
    ],
  },
  {
    id: 'platform-role',
    number: '02',
    title: 'Nature of LYNQQ & Independent Mentors',
    paragraphs: [
      'LYNQQ operates an expert mentorship network that connects advice seekers ("Members") with verified professionals, founders, operators, and specialists ("Mentors") for insights, direct messaging, and 1-on-1 video consultations.',
      'Mentors are independent professionals, not employees, partners, or agents of LYNQQ. Guidance shared during consultations, direct messages, or community posts is informational and based on personal and professional experience. It does not constitute licensed legal, medical, psychiatric, tax, or regulated investment advice.',
    ],
  },
  {
    id: 'accounts-security',
    number: '03',
    title: 'Accounts, Authentication & Security',
    paragraphs: [
      'You are responsible for keeping your password confidential and for all activity performed under your account. LYNQQ protects credentials using salted cryptographic hashing, short-lived access tokens, rotating refresh cookies with reuse detection, and automatic account lockout after repeated failed sign-in attempts.',
      'Notify us immediately at omprakashnahak9@gmail.com if you suspect unauthorized access to your account. We may suspend or restrict access where security risks or abuse are detected.',
    ],
  },
  {
    id: 'mentor-verification',
    number: '04',
    title: 'Mentor Applications & Verification',
    paragraphs: [
      'Members applying to offer paid consultations as verified Mentors must submit accurate role details, industry sector, experience, per-minute pricing, and verification documentation—including a Government-Issued ID, Proof of Role or Experience, and optional Portfolio or Certifications.',
      'All applications are reviewed by LYNQQ administrators. Approval is at our discretion, and we may suspend or revoke Mentor status if submitted credentials are falsified, misleading, or violate community standards.',
    ],
  },
  {
    id: 'consultations-billing',
    number: '05',
    title: 'Consultations & Pay-Per-Minute Billing',
    paragraphs: [
      'LYNQQ supports both scheduled consultations and real-time Instant Connect requests. Each Mentor sets their own per-minute rate between Rs 1/min and Rs 1,000/min. The Mentor’s active per-minute rate is snapshotted at booking time so later rate edits never alter an already-booked session.',
      'Pay-per-minute billing begins only when the Member enters the live meeting room and stops the moment the session ends. Charges are metered per started minute directly from the Member’s LYNQQ Wallet. Members must maintain sufficient wallet balance to remain in a live session.',
    ],
  },
  {
    id: 'wallet-refunds',
    number: '06',
    title: 'Wallet Top-Ups, Cancellations & Refunds',
    paragraphs: [
      'Members add funds to their LYNQQ Wallet through Razorpay (between Rs 1 and Rs 1,00,000 per top-up). Credits are applied automatically after cryptographic payment signature verification.',
      'For bookings that have not yet started, Members or Mentors may cancel before entering the room. Any pre-held booking fee on an expired, declined, or unstarted cancelled session is refunded automatically to the Member’s LYNQQ Wallet. Completed metered session minutes are non-refundable except in verified cases of platform malfunction or documented Mentor no-show/misconduct.',
      'To keep mentor discovery honest, Members are required to submit brief post-session feedback after a completed consultation before booking their next session.',
    ],
  },
  {
    id: 'mentor-payouts',
    number: '07',
    title: 'Mentor Earnings & Withdrawals',
    paragraphs: [
      'Earnings from completed consultations are credited to the Mentor’s LYNQQ Wallet. Mentors may submit withdrawal requests (minimum Rs 1) to their selected payout destination.',
      'When a withdrawal is requested, the requested amount is placed on hold while reviewed by LYNQQ administrators. Approved payouts are disbursed to the Mentor’s designated payout method. If a withdrawal request is rejected, the held funds are automatically refunded back to the Mentor’s wallet.',
    ],
  },
  {
    id: 'recordings-agent',
    number: '08',
    title: 'Session Recording, Watermarking & AI Notes',
    paragraphs: [
      'Every live 1-on-1 consultation room includes the LYNQQ Agent, which privately records the session, streams shared live notes inside the room, and generates a private post-session summary, highlights, action items, and readable transcript visible only to the participating Member and Mentor inside LYNQQ.',
      'Live video feeds and recordings carry participant account watermarks. External screen recording, downloading, publishing, or redistributing private session audio, video, or transcripts without explicit written consent from both participants is strictly prohibited.',
    ],
    bullets: [
      'Private session recordings are stored exclusively in encrypted private cloud storage and streamed via short-lived signed URLs.',
      'For verified Mentors, LYNQQ may generate watermarked demo clips where enabled to help Members evaluate mentoring style.',
      'Misuse or unauthorized leaking of private consultation recordings may result in immediate account termination.',
    ],
  },
  {
    id: 'content-community',
    number: '09',
    title: 'Community Posts, Demo Videos & Messaging',
    paragraphs: [
      'Mentors may publish written insights, cover images (up to 6 MB), and short demo videos (MP4/WebM/MOV up to 60 MB and 2 minutes) to the LYNQQ feed, and Members may interact via likes, comments, bookmarks, follows, and direct messages.',
      'You retain ownership of original content you publish, while granting LYNQQ a worldwide, non-exclusive, royalty-free license to host, stream, format, and display that content within the platform. You warrant that your posts do not infringe third-party intellectual property or contain unlawful material.',
    ],
  },
  {
    id: 'acceptable-use',
    number: '10',
    title: 'Acceptable Use & Prohibited Conduct',
    paragraphs: [
      'To keep LYNQQ safe and valuable for every builder and mentor, you agree not to engage in any of the following:',
    ],
    bullets: [
      'Harassment, hate speech, threats, impersonation, or deceptive claims of credentials or affiliation.',
      'Soliciting off-platform payments to circumvent LYNQQ billing, wallet protections, or review accountability.',
      'Screen recording, scraping, reverse-engineering, or attempting to bypass room tokens, rate limits, or authentication controls.',
      'Uploading malware, spam, adult content, or copyrighted material you do not have permission to share.',
    ],
  },
  {
    id: 'liability-termination',
    number: '11',
    title: 'Disclaimers, Limitation of Liability & Termination',
    paragraphs: [
      'LYNQQ is provided on an "as is" and "as available" basis. While we invest in high availability, verified mentor screening, and reliable real-time video infrastructure, we cannot guarantee uninterrupted service or specific business, career, or financial outcomes from any consultation.',
      'To the maximum extent permitted by applicable law, LYNQQ’s total aggregate liability for any claim arising out of or relating to the platform is limited to the consultation fees paid by you on LYNQQ during the three (3) months preceding the event giving rise to the claim. We reserve the right to suspend or terminate accounts that breach these Terms.',
    ],
  },
  {
    id: 'governing-law',
    number: '12',
    title: 'Updates, Governing Law & Contact',
    paragraphs: [
      'We may update these Terms & Conditions as LYNQQ evolves. Material updates will be reflected by the effective date on this page, and continued use of LYNQQ after changes take effect constitutes acceptance.',
      'These Terms are governed by the laws of India. Questions, billing disputes, or legal notices may be sent to omprakashnahak9@gmail.com or by calling +91 9692402032.',
    ],
  },
];

const PRIVACY_CLAUSES: LegalClause[] = [
  {
    id: 'data-collected',
    number: '01',
    title: 'Information We Collect',
    paragraphs: [
      'We collect only the information needed to operate LYNQQ safely, verify mentors, run 1-on-1 consultations, and process wallet transactions:',
    ],
    bullets: [
      'Account & Onboarding Profile: Name, email address, securely hashed password, persona, selected industries and topics, preferred language, optional location (city, state, country), bio, and optional profile photo.',
      'Mentor Verification Records: Role title, company, sector, years of experience, per-minute rate, pitch, portfolio links, and uploaded verification files (Government-Issued ID, Proof of Role/Experience, optional Certifications).',
      'Consultations & Community Activity: Booking metadata, session duration and metered minutes, post-session feedback and ratings, direct messages, follows, bookmarks, likes, comments, and published posts or demo videos.',
      'Wallet & Payout Records: Razorpay order IDs, payment IDs, top-up amounts, session debits/credits, and mentor withdrawal requests. LYNQQ never stores your full credit/debit card number, CVV, or UPI PIN.',
      'Technical & Security Metadata: Request IDs, IP addresses used for rate-limiting and token security, browser user-agent strings for refresh sessions, and local theme preference.',
    ],
  },
  {
    id: 'how-we-use',
    number: '02',
    title: 'How We Use Your Information',
    paragraphs: [
      'We use your information strictly to deliver and improve LYNQQ—never to sell your personal data to third-party ad brokers:',
    ],
    bullets: [
      'Authenticate your account, send single-use 6-digit verification codes and password reset emails, and prevent brute-force or unauthorized logins.',
      'Verify Mentor identities and professional credentials through admin review before granting mentor access.',
      'Match advice seekers with relevant Mentors, run real-time Instant Connect notifications and scheduled video rooms, and calculate accurate pay-per-minute billing.',
      'Process Razorpay wallet top-ups, automatic cancellations/refunds, and admin-reviewed mentor payouts.',
      'Provide in-room live notes and private post-session summaries, highlights, action items, and transcripts inside the app.',
    ],
  },
  {
    id: 'recordings-ai',
    number: '03',
    title: 'Session Recordings & AI Processing',
    paragraphs: [
      'To protect both participants and deliver structured takeaways, every live 1-on-1 video session on LYNQQ is recorded by the LYNQQ Agent. Temporary upload staging files are deleted immediately once stored.',
      'Finished session recordings are stored exclusively as private assets in Cloudinary—never retained on local application disks—and are accessible only to authorized participants via short-lived, 1-hour signed playback URLs.',
      'During the call, the LYNQQ Agent streams live notes into the room. After the session ends, LYNQQ sends the private recording to Google Gemini to generate a structured summary, key highlights, concrete action items, and a clean transcript visible only in-app to the session participants. Once generation finishes, the temporary media file uploaded to Gemini is deleted automatically.',
    ],
  },
  {
    id: 'third-party-processors',
    number: '04',
    title: 'Infrastructure & Third-Party Service Providers',
    paragraphs: [
      'LYNQQ relies on specialized, industry-standard infrastructure providers to operate core features. Each provider receives only the data required for its specific role:',
    ],
    bullets: [
      'MongoDB Atlas — Primary database hosting for user profiles, consultations, messages, posts, and wallet ledgers.',
      'Cloudinary — Secure cloud media hosting for profile photos, community post images/videos, mentor verification documents, and private session recordings.',
      'Razorpay — PCI-DSS compliant payment processing for LYNQQ Wallet top-ups.',
      'Google Gemini — Automated transcription, live notes, and post-session summary/action-item generation from private session recordings.',
      'SMTP / Email Delivery (Resend) — Delivery of single-use verification codes and password reset links.',
    ],
  },
  {
    id: 'cookies-storage',
    number: '05',
    title: 'Cookies, Tokens & Local Browser Storage',
    paragraphs: [
      'LYNQQ uses a minimal, privacy-first session design without third-party advertising trackers:',
    ],
    bullets: [
      'Refresh Cookie: An httpOnly, Secure (in production), SameSite=Lax cookie scoped to authentication endpoints that keeps you signed in for up to 30 days and rotates on every refresh.',
      'In-Memory Access Token: A 15-minute JWT kept strictly in application memory—never written to cookies or localStorage.',
      'Local Preferences & Offline Cache: Browser localStorage stores your dark/light theme preference (lynqq-theme), and the PWA service worker caches static assets and offline location lists (countries, states, cities) so the app loads quickly.',
    ],
  },
  {
    id: 'security-practices',
    number: '06',
    title: 'How We Protect Your Data',
    paragraphs: [
      'Security is engineered across every layer of LYNQQ: HTTPS/HSTS transport encryption, bcrypt (cost 12) password hashing, SHA-256 hashed refresh tokens with automatic token-family revocation upon reuse detection, strict Zod input validation, NoSQL injection guards, per-IP rate limiting, 10-attempt account lockout, and automatic redaction of tokens, cookies, and passwords in server logs.',
    ],
  },
  {
    id: 'retention-deletion',
    number: '07',
    title: 'Data Retention & Deletion',
    paragraphs: [
      'Abandoned signups that are never email-verified expire and are removed automatically via database TTL indexes. If you withdraw a pending Mentor application, all uploaded verification documents are deleted from Cloudinary immediately.',
      'Active account information, session records, and messages are retained while your account remains active so you can reference past sessions and notes. Financial ledger records (wallet top-ups, metered session charges, and payouts) may be retained as required by applicable accounting, tax, and regulatory obligations.',
    ],
  },
  {
    id: 'your-rights',
    number: '08',
    title: 'Your Privacy Rights & Choices',
    paragraphs: [
      'You can update your profile details, bio, location, avatar, and mentor availability directly inside your LYNQQ workspace at any time. You may also request access to your stored personal data, correction of inaccurate details, or full account and data deletion by emailing omprakashnahak9@gmail.com from your registered email address.',
    ],
  },
  {
    id: 'children',
    number: '09',
    title: 'Children’s Privacy',
    paragraphs: [
      'LYNQQ is designed for adults aged 18 and older and is not directed at children. We do not knowingly collect personal data from individuals under 18. If you believe a minor has provided personal information on LYNQQ, please contact us so we can remove it promptly.',
    ],
  },
  {
    id: 'changes',
    number: '10',
    title: 'Updates to This Policy',
    paragraphs: [
      'We may revise this Privacy Policy when we launch new capabilities or adjust infrastructure providers. Any updates will be published on this page with an updated effective date.',
    ],
  },
  {
    id: 'contact-grievance',
    number: '11',
    title: 'Contact & Privacy Inquiries',
    paragraphs: [
      'For privacy questions, data deletion requests, or grievance redressal, contact Om Prakash Nahak at omprakashnahak9@gmail.com or +91 9692402032. We aim to respond to all verified requests promptly.',
    ],
  },
];

const TERMS_MODULES: LegalModule[] = [
  {
    id: 'terms-mod-core',
    number: '1',
    title: 'Platform & Accounts',
    tag: 'Core',
    clauses: TERMS_CLAUSES.slice(0, 4),
  },
  {
    id: 'terms-mod-billing',
    number: '2',
    title: 'Sessions & Wallet',
    tag: 'Billing',
    clauses: TERMS_CLAUSES.slice(4, 7),
  },
  {
    id: 'terms-mod-trust',
    number: '3',
    title: 'Recordings & Conduct',
    tag: 'Trust',
    clauses: TERMS_CLAUSES.slice(7, 10),
  },
  {
    id: 'terms-mod-legal',
    number: '4',
    title: 'Liability & Governance',
    tag: 'Legal',
    clauses: TERMS_CLAUSES.slice(10, 12),
  },
];

const PRIVACY_MODULES: LegalModule[] = [
  {
    id: 'privacy-mod-data',
    number: '1',
    title: 'Data Collection & Use',
    tag: 'Data',
    clauses: PRIVACY_CLAUSES.slice(0, 2),
  },
  {
    id: 'privacy-mod-media',
    number: '2',
    title: 'Recordings, AI & Tools',
    tag: 'Media',
    clauses: PRIVACY_CLAUSES.slice(2, 5),
  },
  {
    id: 'privacy-mod-safety',
    number: '3',
    title: 'Security & Retention',
    tag: 'Safety',
    clauses: PRIVACY_CLAUSES.slice(5, 7),
  },
  {
    id: 'privacy-mod-rights',
    number: '4',
    title: 'Rights & Contact',
    tag: 'Rights',
    clauses: PRIVACY_CLAUSES.slice(7, 11),
  },
];

const ABOUT_PILLARS = [
  {
    number: '01',
    title: 'Pay-Per-Minute 1-on-1 Consultations',
    description:
      'Skip rigid hour-long retainers. Connect via Instant Connect or scheduled slots at transparent per-minute rates set by each mentor (Rs 1/min to Rs 1,000/min). Billing starts when you join the room and stops the second you leave.',
    span: 'lg:col-span-7',
  },
  {
    number: '02',
    title: 'Manually Verified Professionals',
    description:
      'Every mentor on LYNQQ submits government-issued ID, proof of role or experience, and optional portfolio credentials reviewed by our team before going live.',
    span: 'lg:col-span-5',
  },
  {
    number: '03',
    title: 'Private In-Room Agent & Takeaways',
    description:
      'Focus on the conversation instead of scrambling to type. LYNQQ Agent streams live notes inside the call and prepares a private post-session summary, highlights, action items, and transcript right on your session card.',
    span: 'lg:col-span-5',
  },
  {
    number: '04',
    title: 'Built for Founders, Builders & Operators',
    description:
      'Browse insights and short demo videos in the community feed, message mentors directly in threaded conversations, top up your wallet securely via Razorpay, and install LYNQQ as a fast offline-ready PWA.',
    span: 'lg:col-span-7',
  },
];

const ABOUT_PRINCIPLES = [
  {
    title: 'Transparent by the minute',
    body: 'Mentors publish clear per-minute pricing snapshotted at booking time. No surprise add-ons or hidden subscription traps.',
  },
  {
    title: 'Real operators, not generic advice',
    body: 'Discovery rankings reflect verified completed consultations and compulsory post-session feedback from real members.',
  },
  {
    title: 'Private by default',
    body: 'Session recordings are watermarked, stored privately in encrypted cloud storage, and streamed only to session participants via short-lived signed URLs.',
  },
  {
    title: 'Fair payouts for mentors',
    body: 'Mentors set their own rates, toggle live availability anytime, and withdraw accumulated wallet earnings directly from their dashboard.',
  },
];

const COMMUNITY_PILLARS = [
  {
    number: '01',
    title: 'Verified Insights & Demo Videos',
    description:
      'Read practical breakdowns and watch short demo walkthroughs (under 2 minutes) published directly by verified mentors across Product & AI, Venture, Design, Growth, and Engineering. Like, comment, and bookmark posts you want to revisit.',
  },
  {
    number: '02',
    title: 'Follow & Message Directly',
    description:
      'Build a curated roster of operators you trust. Follow mentors to stay close to their latest insights, start threaded direct messages before booking, and reach out whenever a crucial decision comes up.',
  },
  {
    number: '03',
    title: 'Accountability Through Verified Reviews',
    description:
      'Every completed consultation prompts genuine post-session feedback. Reviews are tied strictly to real sessions so members can judge mentors by actual outcomes rather than empty follower counts.',
  },
];

const COMMUNITY_GUIDELINES = [
  {
    number: '01',
    title: 'Respect confidentiality & session privacy',
    body: 'Never screen-record, leak, or redistribute private 1-on-1 call video, live notes, or post-session transcripts without explicit written consent from both participants.',
  },
  {
    number: '02',
    title: 'Be honest about credentials and context',
    body: 'Represent your role, company, and experience accurately. Mentors must submit authentic verification documents and keep their expertise areas truthful.',
  },
  {
    number: '03',
    title: 'Keep discussions constructive and respectful',
    body: 'Comments, direct messages, and live sessions are spaces for candid, high-signal problem solving. Harassment, hate speech, spam, and abusive language have zero place here.',
  },
  {
    number: '04',
    title: 'Keep bookings and payments inside LYNQQ',
    body: 'Using LYNQQ’s pay-per-minute wallet and verified booking flow protects both members and mentors with automatic refunds for unstarted sessions and clear dispute support.',
  },
  {
    number: '05',
    title: 'Report issues quickly',
    body: 'If you witness impersonation, inappropriate conduct, or privacy violations, email omprakashnahak9@gmail.com or call +91 9692402032 so our team can act immediately.',
  },
];

const CONTACT_TOPICS = [
  'General Inquiry',
  'Wallet & Razorpay Billing',
  'Mentor Verification',
  'Session & Recording Support',
  'Privacy & Data Request',
] as const;

export const PublicInfoPage: React.FC<PublicInfoPageProps> = ({
  page,
  theme,
  isAuthenticated = false,
  onToggleTheme,
  onNavigateHome,
  onBackToFooter,
  onNavigatePage,
  onPrimaryAction,
}) => {
  const isDark = theme === 'dark';
  const isDocumentPage = page === 'docs' || page === 'terms' || page === 'privacy';

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [page]);

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col bg-[#F4F7FC] text-[#0A131A] antialiased transition-colors duration-200 dark:bg-[#030408] dark:text-white">
      {/* Minimal Top Bar matching LYNQQ's landing header (no page navbar) */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex w-full items-center justify-between gap-4 px-3 pb-2.5 pt-[calc(env(safe-area-inset-top,0px)+0.65rem)] sm:px-7 sm:pb-3.5 sm:pt-4 lg:px-11">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            onNavigateHome();
          }}
          aria-label="LYNQQ home"
          className="pointer-events-auto inline-flex shrink-0 items-center rounded-full bg-[#F4F7FC]/85 px-2.5 py-1.5 backdrop-blur-md transition-all hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] dark:bg-[#070B14]/80 dark:ring-1 dark:ring-white/10"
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

          <button
            type="button"
            onClick={onPrimaryAction}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3.5 text-[12px] font-semibold tracking-[-0.01em] text-[#0A131A] shadow-[0_2px_10px_rgba(10,19,26,0.08)] ring-1 ring-black/[0.05] transition-all duration-200 hover:-translate-y-px hover:shadow-[0_8px_22px_rgba(10,19,26,0.12)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] active:translate-y-0 dark:bg-[#0D1526]/90 dark:text-white dark:shadow-[0_4px_18px_rgba(0,0,0,0.45)] dark:ring-white/12 dark:hover:bg-[#142038] sm:h-11 sm:gap-2 sm:px-5 sm:text-sm"
          >
            <LogIn className="h-3.5 w-3.5 stroke-[2] text-current sm:h-4 sm:w-4" aria-hidden="true" />
            <span>{isAuthenticated ? 'Open app' : 'Log in'}</span>
          </button>
        </div>
      </header>

      {/* Fixed Floating Back Button on Docs, Terms & Conditions, and Privacy Policy */}
      {isDocumentPage && (
        <button
          type="button"
          onClick={onBackToFooter}
          aria-label="Go back"
          className="fixed bottom-5 left-4 z-50 inline-flex min-h-[44px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border border-[#0A131A]/12 bg-white/92 px-4 py-2.5 text-[13.5px] font-semibold tracking-[-0.01em] text-[#0A131A] shadow-[0_14px_34px_-10px_rgba(10,19,26,0.32)] backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0070FF]/45 hover:text-[#0070FF] hover:shadow-[0_18px_38px_-10px_rgba(0,112,255,0.28)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] active:translate-y-0 dark:border-white/15 dark:bg-[#0D1526]/92 dark:text-white dark:shadow-[0_16px_38px_-10px_rgba(0,0,0,0.82)] dark:hover:border-[#73EBFF]/55 dark:hover:text-[#73EBFF] sm:bottom-7 sm:left-7 lg:bottom-8 lg:left-10"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back</span>
        </button>
      )}

      {/* Main Rounded Stage — matches LandingPage's exact rounded canvas geometry */}
      <main className="relative flex w-full flex-1 flex-col px-2 pb-6 pt-[calc(env(safe-area-inset-top,0px)+58px)] sm:px-5 sm:pb-10 sm:pt-[76px] lg:px-9 lg:pb-12">
        <div className="relative flex w-full flex-col overflow-x-clip rounded-[26px] bg-white ring-1 ring-[#0070FF]/[0.06] transition-colors duration-200 dark:bg-[#07090E] dark:ring-white/[0.08] sm:rounded-[36px] lg:rounded-[44px]">
          {/* Signature LYNQQ top atmospheric halo */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-[420px] sm:h-[520px]"
            style={{
              backgroundImage: isDark
                ? 'radial-gradient(88% 72% at 50% 0%, rgba(28, 88, 245, 0.36) 0%, rgba(14, 48, 168, 0.16) 46%, rgba(7, 9, 14, 0) 82%)'
                : 'radial-gradient(88% 72% at 50% 0%, rgba(142, 192, 255, 0.42) 0%, rgba(200, 225, 255, 0.2) 48%, rgba(255, 255, 255, 0) 82%)',
            }}
          />

          <div className="relative z-10 mx-auto w-full max-w-[1160px] px-5 pb-16 pt-8 sm:px-10 sm:pb-24 sm:pt-12 lg:px-14 lg:pb-28 lg:pt-14">
            {/* Standard Back button for non-document info pages (document pages use the floating Back button) */}
            {!isDocumentPage && (
              <div className="flex items-center">
                <button
                  type="button"
                  onClick={onBackToFooter}
                  className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-full border border-[#0A131A]/10 bg-[#F7F9FD] px-4 py-2 text-[13.5px] font-semibold tracking-[-0.01em] text-[#0A131A]/80 transition-all hover:-translate-x-0.5 hover:border-[#0070FF]/35 hover:text-[#0070FF] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] dark:border-white/12 dark:bg-[#0D1526]/85 dark:text-white/85 dark:hover:border-[#60A5FA]/45 dark:hover:text-[#60A5FA]"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Back</span>
                </button>
              </div>
            )}

            {page === 'about' && (
              <AboutContent
                onPrimaryAction={onPrimaryAction}
                onNavigatePage={onNavigatePage}
                isAuthenticated={isAuthenticated}
              />
            )}
            {page === 'community' && (
              <CommunityContent
                onPrimaryAction={onPrimaryAction}
                onNavigatePage={onNavigatePage}
                isAuthenticated={isAuthenticated}
              />
            )}
            {page === 'contact' && <ContactContent isDark={isDark} />}
            {page === 'docs' && <DocsContent onNavigatePage={onNavigatePage} />}
            {page === 'terms' && (
              <LegalDocumentContent
                category="Legal"
                moduleHeading="Terms Modules"
                title="Terms & Conditions"
                lead="Clear rules for booking pay-per-minute consultations, applying as a verified mentor, using the LYNQQ Wallet, and protecting session privacy."
                modules={TERMS_MODULES}
                alternatePage="privacy"
                alternateLabel="Read Privacy Policy"
                onNavigatePage={onNavigatePage}
              />
            )}
            {page === 'privacy' && (
              <LegalDocumentContent
                category="Privacy"
                moduleHeading="Privacy Modules"
                title="Privacy Policy"
                lead="Exactly what information LYNQQ collects, how live session recordings and AI summaries are handled, and how you control your data."
                modules={PRIVACY_MODULES}
                alternatePage="terms"
                alternateLabel="Read Terms & Conditions"
                onNavigatePage={onNavigatePage}
              />
            )}
          </div>
        </div>
      </main>

      {/* Unified Atmospheric Footer matching LYNQQ LandingFooter */}
      <InfoPageFooter
        isDark={isDark}
        activePage={page}
        onNavigateHome={onNavigateHome}
        onNavigatePage={onNavigatePage}
        onPrimaryAction={onPrimaryAction}
      />
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                                 ABOUT PAGE                                 */
/* -------------------------------------------------------------------------- */

const AboutContent: React.FC<{
  isAuthenticated: boolean;
  onPrimaryAction: () => void;
  onNavigatePage: (page: PublicInfoPageId) => void;
}> = ({ isAuthenticated, onPrimaryAction, onNavigatePage }) => {
  return (
    <div className="mt-10 sm:mt-14">
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#0A131A]/55 dark:text-white/55">
        <span>Company</span>
        <span aria-hidden="true">·</span>
        <span>LYNQQ Expert Mentorship Network</span>
      </div>

      <h1 className="mt-4 max-w-[18ch] font-display text-[clamp(2.35rem,5.4vw,4.35rem)] leading-[1.03] font-semibold tracking-[-0.045em] text-[#0A131A] [text-wrap:balance] dark:text-white">
        Direct access to people who have{' '}
        <span className="bg-gradient-to-b from-[#0070FF] to-[#1648D8] bg-clip-text text-transparent dark:from-[#9CC7FF] dark:to-[#3B82F6]">
          actually done it.
        </span>
      </h1>

      <p className="mt-6 max-w-[62ch] text-[16px] leading-[1.65] text-[#0A131A]/70 dark:text-white/70 sm:text-[18px]">
        LYNQQ connects founders, builders, and ambitious professionals with verified operators,
        advisors, and specialists for high-signal 1-on-1 consultations, candid playbooks, and direct
        messaging—without cold outreach or opaque retainers.
      </p>

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onPrimaryAction}
          className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full bg-[#0070FF] px-6 py-3 font-display text-[14.5px] font-semibold tracking-[-0.01em] text-white shadow-[0_12px_30px_rgba(0,112,255,0.3)] transition-all hover:-translate-y-0.5 hover:bg-[#005FE0] active:translate-y-0"
        >
          {isAuthenticated ? 'Return to workspace' : 'Join LYNQQ'}
        </button>
        <button
          type="button"
          onClick={() => onNavigatePage('contact')}
          className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full border border-[#0A131A]/12 bg-transparent px-6 py-3 text-[14.5px] font-semibold text-[#0A131A] transition-colors hover:bg-[#0A131A]/[0.04] dark:border-white/15 dark:text-white dark:hover:bg-white/[0.06]"
        >
          Contact our team
        </button>
      </div>

      {/* Asymmetric Bento Capabilities Grid */}
      <section aria-labelledby="about-how-heading" className="mt-16 sm:mt-20">
        <div className="flex flex-col gap-2">
          <h2
            id="about-how-heading"
            className="font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.12] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white"
          >
            How the platform works
          </h2>
          <p className="max-w-[58ch] text-[15px] leading-[1.6] text-[#0A131A]/62 dark:text-white/62">
            Every layer of LYNQQ—from mentor screening to per-minute live billing and private
            takeaways—is built to respect both your time and your privacy.
          </p>
        </div>

        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
          {ABOUT_PILLARS.map((pillar) => (
            <div
              key={pillar.number}
              className={`${pillar.span} flex flex-col justify-between rounded-[24px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-6 transition-colors dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[28px] sm:p-8`}
            >
              <span className="font-mono text-[12px] font-medium tracking-[0.06em] text-[#0070FF] tabular-nums dark:text-[#60A5FA]">
                {pillar.number}
              </span>
              <div className="mt-6">
                <h3 className="font-display text-[20px] leading-[1.2] font-semibold tracking-[-0.025em] text-[#0A131A] dark:text-white sm:text-[22px]">
                  {pillar.title}
                </h3>
                <p className="mt-3 text-[15px] leading-[1.65] text-[#0A131A]/68 dark:text-white/68">
                  {pillar.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Operating Principles — clean hairline architectural list */}
      <section aria-labelledby="about-principles-heading" className="mt-16 sm:mt-24">
        <h2
          id="about-principles-heading"
          className="font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.12] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white"
        >
          Principles we build around
        </h2>

        <div className="mt-8 grid grid-cols-1 gap-x-12 gap-y-8 border-t border-[#0A131A]/[0.08] pt-8 dark:border-white/[0.08] md:grid-cols-2">
          {ABOUT_PRINCIPLES.map((item) => (
            <div key={item.title} className="flex flex-col gap-2">
              <h3 className="font-display text-[18px] font-semibold tracking-[-0.02em] text-[#0A131A] dark:text-white">
                {item.title}
              </h3>
              <p className="text-[15px] leading-[1.65] text-[#0A131A]/66 dark:text-white/66">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                               COMMUNITY PAGE                               */
/* -------------------------------------------------------------------------- */

const CommunityContent: React.FC<{
  isAuthenticated: boolean;
  onPrimaryAction: () => void;
  onNavigatePage: (page: PublicInfoPageId) => void;
}> = ({ isAuthenticated, onPrimaryAction, onNavigatePage }) => {
  return (
    <div className="mt-10 sm:mt-14">
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#0A131A]/55 dark:text-white/55">
        <span>Community</span>
        <span aria-hidden="true">·</span>
        <span>Members & Verified Mentors</span>
      </div>

      <h1 className="mt-4 max-w-[18ch] font-display text-[clamp(2.35rem,5.4vw,4.35rem)] leading-[1.03] font-semibold tracking-[-0.045em] text-[#0A131A] [text-wrap:balance] dark:text-white">
        Where builders ask better questions and{' '}
        <span className="bg-gradient-to-b from-[#0070FF] to-[#1648D8] bg-clip-text text-transparent dark:from-[#9CC7FF] dark:to-[#3B82F6]">
          operators share real playbooks.
        </span>
      </h1>

      <p className="mt-6 max-w-[62ch] text-[16px] leading-[1.65] text-[#0A131A]/70 dark:text-white/70 sm:text-[18px]">
        LYNQQ isn’t a noisy social feed. It’s a focused mentorship network built around verified
        insights, concise demo walkthroughs, direct threads, and accountable 1-on-1 conversations.
      </p>

      {/* What happens inside the community */}
      <section aria-labelledby="community-spaces-heading" className="mt-14 sm:mt-20">
        <h2
          id="community-spaces-heading"
          className="font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.12] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white"
        >
          Inside the LYNQQ network
        </h2>

        <div className="mt-8 grid grid-cols-1 gap-4 lg:grid-cols-3 lg:gap-5">
          {COMMUNITY_PILLARS.map((item) => (
            <div
              key={item.number}
              className="flex flex-col justify-between rounded-[24px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-6 dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[28px] sm:p-7"
            >
              <span className="font-mono text-[12px] font-medium tracking-[0.06em] text-[#0070FF] tabular-nums dark:text-[#60A5FA]">
                {item.number}
              </span>
              <div className="mt-6">
                <h3 className="font-display text-[19px] leading-[1.22] font-semibold tracking-[-0.02em] text-[#0A131A] dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-3 text-[14.5px] leading-[1.65] text-[#0A131A]/68 dark:text-white/68">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Community Guidelines */}
      <section aria-labelledby="community-standards-heading" className="mt-16 sm:mt-24">
        <div className="flex flex-col gap-2">
          <h2
            id="community-standards-heading"
            className="font-display text-[clamp(1.5rem,3vw,2.25rem)] leading-[1.12] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white"
          >
            Community standards
          </h2>
          <p className="max-w-[58ch] text-[15px] leading-[1.6] text-[#0A131A]/62 dark:text-white/62">
            Five simple commitments that keep conversations candid, private, and useful for every
            participant.
          </p>
        </div>

        <ol className="mt-8 divide-y divide-[#0A131A]/[0.08] border-y border-[#0A131A]/[0.08] dark:divide-white/[0.08] dark:border-white/[0.08]">
          {COMMUNITY_GUIDELINES.map((rule) => (
            <li
              key={rule.number}
              className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-12 sm:gap-6 sm:py-7"
            >
              <div className="sm:col-span-5">
                <div className="flex items-baseline gap-3">
                  <span className="font-mono text-[12px] font-medium text-[#0070FF] tabular-nums dark:text-[#60A5FA]">
                    {rule.number}
                  </span>
                  <h3 className="font-display text-[17px] font-semibold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                    {rule.title}
                  </h3>
                </div>
              </div>
              <p className="text-[15px] leading-[1.65] text-[#0A131A]/68 dark:text-white/68 sm:col-span-7">
                {rule.body}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {/* Follow & Join */}
      <section
        aria-labelledby="community-connect-heading"
        className="mt-14 flex flex-col justify-between gap-8 rounded-[26px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-7 dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[30px] sm:p-10 lg:flex-row lg:items-center"
      >
        <div className="max-w-[52ch]">
          <h2
            id="community-connect-heading"
            className="font-display text-[clamp(1.4rem,2.6vw,2rem)] leading-[1.15] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white"
          >
            Stay connected with LYNQQ
          </h2>
          <p className="mt-2.5 text-[15px] leading-[1.6] text-[#0A131A]/66 dark:text-white/66">
            Follow product updates and founder stories on LinkedIn, Instagram, and X—or jump right
            into the workspace.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2.5">
            {SITE_SOCIALS.map((social) => (
              <a
                key={social.id}
                href={social.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium tracking-[0.06em] text-[#0070FF] uppercase transition-opacity hover:opacity-75 dark:text-[#60A5FA]"
              >
                <span>{social.label}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onPrimaryAction}
            className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full bg-[#0070FF] px-6 py-3 font-display text-[14.5px] font-semibold text-white shadow-[0_12px_30px_rgba(0,112,255,0.3)] transition-all hover:-translate-y-0.5 hover:bg-[#005FE0]"
          >
            {isAuthenticated ? 'Open workspace' : 'Join LYNQQ now'}
          </button>
          <button
            type="button"
            onClick={() => onNavigatePage('contact')}
            className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full border border-[#0A131A]/12 px-5 py-3 text-[14px] font-semibold text-[#0A131A] transition-colors hover:bg-[#0A131A]/[0.04] dark:border-white/15 dark:text-white dark:hover:bg-white/[0.06]"
          >
            Report an issue
          </button>
        </div>
      </section>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                                CONTACT PAGE                                */
/* -------------------------------------------------------------------------- */

const ContactContent: React.FC<{ isDark: boolean }> = ({ isDark }) => {
  const [copiedField, setCopiedField] = useState<'phone' | 'email' | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<(typeof CONTACT_TOPICS)[number]>('General Inquiry');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleCopy = async (value: string, field: 'phone' | 'email') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 2200);
    } catch {
      // Clipboard API unavailable in restricted contexts; direct links still work.
    }
  };

  const buildMailtoHref = () => {
    const subject = `[LYNQQ — ${topic}] Message from ${name.trim() || 'LYNQQ Visitor'}`;
    const body = [
      `Name: ${name.trim()}`,
      `Email: ${email.trim()}`,
      `Topic: ${topic}`,
      '',
      message.trim(),
    ].join('\n');
    return `${SITE_CONTACT.emailHref}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    const trimmedMessage = message.trim();

    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (trimmedMessage.length < 10) {
      setError('Please share at least a short description (10+ characters) so we can help quickly.');
      return;
    }

    setError(null);
    setSubmitted(true);
  };

  return (
    <div className="mt-10 sm:mt-14">
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#0A131A]/55 dark:text-white/55">
        <span>Contact</span>
        <span aria-hidden="true">·</span>
        <span>Support, Verification & Legal Inquiries</span>
      </div>

      <h1 className="mt-4 max-w-[16ch] font-display text-[clamp(2.35rem,5.4vw,4.35rem)] leading-[1.03] font-semibold tracking-[-0.045em] text-[#0A131A] [text-wrap:balance] dark:text-white">
        Talk directly to the{' '}
        <span className="bg-gradient-to-b from-[#0070FF] to-[#1648D8] bg-clip-text text-transparent dark:from-[#9CC7FF] dark:to-[#3B82F6]">
          LYNQQ team.
        </span>
      </h1>

      <p className="mt-5 max-w-[60ch] text-[16px] leading-[1.65] text-[#0A131A]/70 dark:text-white/70 sm:text-[18px]">
        Questions about consultations, Razorpay wallet top-ups, mentor verification, or your data?
        Reach out directly by phone, email, or the message composer below.
      </p>

      <div className="mt-12 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left column: Direct Phone, Email & Social Channels */}
        <div className="flex flex-col justify-between gap-5 lg:col-span-5">
          <div className="flex flex-col gap-4">
            {/* Phone card */}
            <div className="rounded-[24px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-6 dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[28px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] font-medium text-[#0A131A]/55 dark:text-white/55">
                  Phone
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(SITE_CONTACT.phoneDisplay, 'phone')}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-[#0A131A]/65 transition-colors hover:bg-[#0A131A]/[0.06] hover:text-[#0A131A] dark:text-white/65 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  aria-label="Copy phone number"
                >
                  {copiedField === 'phone' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0070FF] dark:text-[#60A5FA]" />
                      <span className="text-[#0070FF] dark:text-[#60A5FA]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <a
                href={SITE_CONTACT.phoneHref}
                className="mt-3 inline-flex items-center gap-2.5 font-display text-[22px] font-semibold tracking-[-0.02em] text-[#0A131A] tabular-nums transition-colors hover:text-[#0070FF] dark:text-white dark:hover:text-[#60A5FA] sm:text-[24px]"
              >
                <Phone className="h-5 w-5 shrink-0 text-[#0070FF] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>{SITE_CONTACT.phoneDisplay}</span>
              </a>

              <p className="mt-2 text-[13.5px] leading-[1.55] text-[#0A131A]/60 dark:text-white/60">
                Direct support line for urgent session, booking, or onboarding assistance.
              </p>
            </div>

            {/* Email card */}
            <div className="rounded-[24px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-6 dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[28px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] font-medium text-[#0A131A]/55 dark:text-white/55">
                  Email
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy(SITE_CONTACT.email, 'email')}
                  className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium text-[#0A131A]/65 transition-colors hover:bg-[#0A131A]/[0.06] hover:text-[#0A131A] dark:text-white/65 dark:hover:bg-white/[0.08] dark:hover:text-white"
                  aria-label="Copy email address"
                >
                  {copiedField === 'email' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#0070FF] dark:text-[#60A5FA]" />
                      <span className="text-[#0070FF] dark:text-[#60A5FA]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <a
                href={SITE_CONTACT.emailHref}
                className="mt-3 inline-flex max-w-full items-center gap-2.5 font-display text-[19px] font-semibold tracking-[-0.02em] text-[#0A131A] break-all transition-colors hover:text-[#0070FF] dark:text-white dark:hover:text-[#60A5FA] sm:text-[21px]"
              >
                <Mail className="h-5 w-5 shrink-0 text-[#0070FF] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>{SITE_CONTACT.email}</span>
              </a>

              <p className="mt-2 text-[13.5px] leading-[1.55] text-[#0A131A]/60 dark:text-white/60">
                Include your registered email and Razorpay payment or consultation ID for faster
                wallet and billing help.
              </p>
            </div>
          </div>

          {/* Social channels */}
          <div className="rounded-[24px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-6 dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[28px]">
            <span className="text-[12.5px] font-medium text-[#0A131A]/55 dark:text-white/55">
              Connect on social
            </span>
            <ul className="mt-4 divide-y divide-[#0A131A]/[0.07] dark:divide-white/[0.08]">
              {SITE_SOCIALS.map((social) => (
                <li key={social.id} className="first:pt-0 last:pb-0 py-3">
                  <a
                    href={social.href}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex items-center justify-between gap-3 text-[14.5px] font-medium text-[#0A131A] transition-colors hover:text-[#0070FF] dark:text-white dark:hover:text-[#60A5FA]"
                  >
                    <span className="flex flex-col">
                      <span className="font-mono text-[11.5px] tracking-[0.08em] text-[#0A131A]/50 dark:text-white/50">
                        {social.label}
                      </span>
                      <span className="mt-0.5 text-[14.5px]">{social.handle}</span>
                    </span>
                    <ArrowUpRight
                      className="h-4 w-4 shrink-0 text-[#0A131A]/45 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#0070FF] dark:text-white/45 dark:group-hover:text-[#60A5FA]"
                      aria-hidden="true"
                    />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right column: Validated interactive message composer */}
        <div className="flex flex-col justify-between rounded-[24px] border border-[#0A131A]/[0.07] bg-[#F7F9FD] p-6 dark:border-white/[0.08] dark:bg-[#0C1222]/85 sm:rounded-[28px] sm:p-8 lg:col-span-7">
          {submitted ? (
            <div className="flex flex-1 flex-col justify-center py-6">
              <div className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#0070FF]/12 text-[#0070FF] dark:bg-[#60A5FA]/15 dark:text-[#60A5FA]">
                <Check className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-5 font-display text-[26px] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white">
                Your message is ready to send
              </h2>
              <p className="mt-3 max-w-[48ch] text-[15px] leading-[1.65] text-[#0A131A]/68 dark:text-white/68">
                Click below to open your email app pre-filled to{' '}
                <span className="font-medium text-[#0A131A] dark:text-white">
                  {SITE_CONTACT.email}
                </span>
                , or call us directly at{' '}
                <a
                  href={SITE_CONTACT.phoneHref}
                  className="font-medium text-[#0070FF] underline underline-offset-4 dark:text-[#60A5FA]"
                >
                  {SITE_CONTACT.phoneDisplay}
                </a>
                .
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a
                  href={buildMailtoHref()}
                  className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full bg-[#0070FF] px-6 py-3 font-display text-[14.5px] font-semibold text-white shadow-[0_12px_30px_rgba(0,112,255,0.3)] transition-all hover:-translate-y-0.5 hover:bg-[#005FE0]"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Open in Email App</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(false);
                    setName('');
                    setEmail('');
                    setMessage('');
                  }}
                  className="inline-flex min-h-[46px] cursor-pointer items-center justify-center rounded-full border border-[#0A131A]/12 px-5 py-3 text-[14px] font-semibold text-[#0A131A] transition-colors hover:bg-[#0A131A]/[0.04] dark:border-white/15 dark:text-white dark:hover:bg-white/[0.06]"
                >
                  Write another message
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="flex flex-1 flex-col gap-5">
              <div>
                <h2 className="font-display text-[22px] font-semibold tracking-[-0.025em] text-[#0A131A] dark:text-white">
                  Send a message
                </h2>
                <p className="mt-1 text-[14px] text-[#0A131A]/60 dark:text-white/60">
                  Fill out the details below to compose a structured message to our support inbox.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-[#0A131A]/75 dark:text-white/75">
                    Full name
                  </span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    required
                    className={`min-h-[46px] rounded-[16px] border px-4 text-[14.5px] outline-none transition-colors focus:border-[#0070FF] ${
                      isDark
                        ? 'border-white/10 bg-[#070B14] text-white placeholder:text-white/35'
                        : 'border-[#0A131A]/10 bg-white text-[#0A131A] placeholder:text-[#0A131A]/35'
                    }`}
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-[13px] font-medium text-[#0A131A]/75 dark:text-white/75">
                    Email address
                  </span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    required
                    className={`min-h-[46px] rounded-[16px] border px-4 text-[14.5px] outline-none transition-colors focus:border-[#0070FF] ${
                      isDark
                        ? 'border-white/10 bg-[#070B14] text-white placeholder:text-white/35'
                        : 'border-[#0A131A]/10 bg-white text-[#0A131A] placeholder:text-[#0A131A]/35'
                    }`}
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-medium text-[#0A131A]/75 dark:text-white/75">
                  Topic
                </span>
                <div className="flex flex-wrap gap-2">
                  {CONTACT_TOPICS.map((item) => {
                    const active = topic === item;
                    return (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setTopic(item)}
                        className={`min-h-[38px] cursor-pointer rounded-full px-3.5 text-[13px] font-medium transition-colors ${
                          active
                            ? 'bg-[#0070FF] text-white'
                            : isDark
                              ? 'border border-white/10 bg-[#070B14] text-white/70 hover:border-white/25 hover:text-white'
                              : 'border border-[#0A131A]/10 bg-white text-[#0A131A]/70 hover:border-[#0A131A]/25 hover:text-[#0A131A]'
                        }`}
                      >
                        {item}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label className="flex flex-1 flex-col gap-1.5">
                <span className="text-[13px] font-medium text-[#0A131A]/75 dark:text-white/75">
                  How can we help?
                </span>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  placeholder="Share details about your question, booking, or account..."
                  required
                  className={`w-full flex-1 resize-y rounded-[18px] border p-4 text-[14.5px] leading-[1.6] outline-none transition-colors focus:border-[#0070FF] ${
                    isDark
                      ? 'border-white/10 bg-[#070B14] text-white placeholder:text-white/35'
                      : 'border-[#0A131A]/10 bg-white text-[#0A131A] placeholder:text-[#0A131A]/35'
                  }`}
                />
              </label>

              {error && (
                <p
                  role="alert"
                  className="text-[13.5px] font-medium text-rose-600 dark:text-rose-400"
                >
                  {error}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[12.5px] text-[#0A131A]/52 dark:text-white/52">
                  Sent directly to {SITE_CONTACT.email}
                </span>
                <button
                  type="submit"
                  className="inline-flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-full bg-[#0070FF] px-6 py-3 font-display text-[14.5px] font-semibold text-white shadow-[0_12px_30px_rgba(0,112,255,0.3)] transition-all hover:-translate-y-0.5 hover:bg-[#005FE0] active:translate-y-0"
                >
                  <Send className="h-4 w-4" aria-hidden="true" />
                  <span>Prepare message</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                      TERMS & PRIVACY SHARED DOCUMENT                       */
/* -------------------------------------------------------------------------- */

const LegalDocumentContent: React.FC<{
  category: string;
  moduleHeading: string;
  title: string;
  lead: string;
  modules: LegalModule[];
  alternatePage: PublicInfoPageId;
  alternateLabel: string;
  onNavigatePage: (page: PublicInfoPageId) => void;
}> = ({
  category,
  moduleHeading,
  title,
  lead,
  modules,
  alternatePage,
  alternateLabel,
  onNavigatePage,
}) => {
  const scrollContainerRef = useRef<HTMLElement | null>(null);
  const [expandedModuleId, setExpandedModuleId] = useState<string>(modules[0]?.id ?? '');
  const [activeClauseId, setActiveClauseId] = useState<string>(modules[0]?.clauses[0]?.id ?? '');
  const [scrollProgress, setScrollProgress] = useState<number>(0);
  const [canScrollMore, setCanScrollMore] = useState<boolean>(true);

  const sidebarModules = useMemo<DocumentModuleGroup[]>(
    () =>
      modules.map((mod) => ({
        id: mod.id,
        number: mod.number,
        title: mod.title,
        tag: mod.tag,
        topics: mod.clauses.map((clause) => ({
          id: clause.id,
          title: clause.title,
        })),
      })),
    [modules],
  );

  const flatClauses = useMemo(
    () =>
      modules.flatMap((mod) =>
        mod.clauses.map((clause) => ({ clauseId: clause.id, moduleId: mod.id })),
      ),
    [modules],
  );

  const quickLinks = useMemo<SidebarQuickLink[]>(
    () => [
      { label: alternateLabel, page: alternatePage, emphasized: true },
      { label: 'Read Documentation', page: 'docs' },
      { label: 'Questions? Contact us', page: 'contact' },
    ],
    [alternateLabel, alternatePage],
  );

  useEffect(() => {
    setExpandedModuleId(modules[0]?.id ?? '');
    setActiveClauseId(modules[0]?.clauses[0]?.id ?? '');
    setScrollProgress(0);
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      setCanScrollMore(container.scrollHeight - container.clientHeight > 8);
    }
  }, [modules]);

  const scrollToClause = (clauseId: string) => {
    const target = document.getElementById(clauseId);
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
      setActiveClauseId(firstTopicId);
      scrollToClause(firstTopicId);
    }
  };

  const handleSelectTopic = (
    e: React.MouseEvent<HTMLAnchorElement>,
    clauseId: string,
    moduleId: string,
  ) => {
    e.preventDefault();
    setExpandedModuleId(moduleId);
    setActiveClauseId(clauseId);
    scrollToClause(clauseId);
  };

  const handleRightPaneScroll = () => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
    setScrollProgress(maxScroll > 0 ? Math.min(1, container.scrollTop / maxScroll) : 0);
    setCanScrollMore(maxScroll - container.scrollTop > 16);

    const containerTop = container.getBoundingClientRect().top;
    let current = flatClauses[0];
    for (const item of flatClauses) {
      const el = document.getElementById(item.clauseId);
      if (!el) continue;
      if (el.getBoundingClientRect().top - containerTop <= 96) {
        current = item;
      } else {
        break;
      }
    }
    if (current) {
      setActiveClauseId(current.clauseId);
      setExpandedModuleId((prev) => (prev === current.moduleId ? prev : current.moduleId));
    }
  };

  return (
    <div className="mt-4 sm:mt-6">
      <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-[#0A131A]/55 dark:text-white/55">
        <span>{category}</span>
        <span aria-hidden="true">·</span>
        <span>Effective {SITE_CONTACT.effectiveDate}</span>
        <span aria-hidden="true">·</span>
        <span>LYNQQ Expert Mentorship Network</span>
      </div>

      <h1 className="mt-4 max-w-[18ch] font-display text-[clamp(2.35rem,5.4vw,4.25rem)] leading-[1.03] font-semibold tracking-[-0.045em] text-[#0A131A] [text-wrap:balance] dark:text-white">
        {title}
      </h1>

      <p className="mt-5 max-w-[62ch] text-[16px] leading-[1.65] text-[#0A131A]/70 dark:text-white/70 sm:text-[18px]">
        {lead}
      </p>

      <div className="mt-10 grid grid-cols-1 gap-8 border-t border-[#0A131A]/[0.08] pt-9 dark:border-white/[0.08] lg:grid-cols-12 lg:items-start lg:gap-10">
        {/* Fixed Non-Scrolling Module Tree Card */}
        <DocumentModuleSidebar
          heading={moduleHeading}
          modules={sidebarModules}
          expandedModuleId={expandedModuleId}
          activeTopicId={activeClauseId}
          navLabel={`${title} modules`}
          quickLinks={quickLinks}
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
            tabIndex={0}
            aria-label={`${title} details`}
            onScroll={handleRightPaneScroll}
            className="space-y-10 outline-none lg:absolute lg:inset-x-0 lg:bottom-0 lg:top-4 lg:overflow-y-auto lg:overscroll-y-contain lg:pb-14 lg:pr-3"
          >
            {modules.map((mod) => (
              <div key={mod.id} className="space-y-8">
                <div className="flex flex-wrap items-center gap-2.5 border-b border-[#0A131A]/[0.09] pb-3 pt-1 dark:border-white/[0.1]">
                  <span className="font-mono text-[12px] font-semibold text-[#0070FF] tabular-nums dark:text-[#73EBFF]">
                    Module 0{mod.number}
                  </span>
                  <span aria-hidden="true" className="text-[#0A131A]/30 dark:text-white/30">
                    ·
                  </span>
                  <h2 className="font-display text-[21px] leading-[1.15] font-semibold tracking-[-0.03em] text-[#0A131A] dark:text-white sm:text-[24px]">
                    {mod.title}
                  </h2>
                  <span aria-hidden="true" className="text-[#0A131A]/30 dark:text-white/30">
                    ·
                  </span>
                  <span className="font-mono text-[11.5px] font-medium text-[#0A131A]/50 dark:text-white/50">
                    {mod.tag}
                  </span>
                </div>

                <div className="flex flex-col divide-y divide-[#0A131A]/[0.08] dark:divide-white/[0.08]">
                  {mod.clauses.map((clause) => (
                    <section
                      key={clause.id}
                      id={clause.id}
                      className="scroll-mt-24 py-7 first:pt-0 last:pb-2 lg:scroll-mt-4"
                    >
                      <div className="flex items-baseline gap-3">
                        <span className="font-mono text-[12px] font-medium text-[#0070FF] tabular-nums dark:text-[#73EBFF]">
                          {clause.number}
                        </span>
                        <h3 className="font-display text-[19px] leading-[1.25] font-semibold tracking-[-0.025em] text-[#0A131A] dark:text-white sm:text-[21px]">
                          {clause.title}
                        </h3>
                      </div>

                      <div className="mt-3.5 flex flex-col gap-3.5 text-[15px] leading-[1.7] text-[#0A131A]/72 dark:text-white/72">
                        {clause.paragraphs.map((paragraph, idx) => (
                          <p key={idx}>{paragraph}</p>
                        ))}
                      </div>

                      {clause.bullets && clause.bullets.length > 0 && (
                        <ul className="mt-4 flex flex-col gap-2.5 pl-5 text-[14.5px] leading-[1.65] text-[#0A131A]/70 list-disc marker:text-[#0070FF]/70 dark:text-white/70 dark:marker:text-[#73EBFF]/70">
                          {clause.bullets.map((bullet, idx) => (
                            <li key={idx}>{bullet}</li>
                          ))}
                        </ul>
                      )}
                    </section>
                  ))}
                </div>
              </div>
            ))}
          </article>

          {/* Subtle bottom fade cue while more clauses remain below on desktop */}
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

/* -------------------------------------------------------------------------- */
/*                     UNIFIED ARCHITECTURAL FOOTER                           */
/* -------------------------------------------------------------------------- */

const InfoPageFooter: React.FC<{
  isDark: boolean;
  activePage: PublicInfoPageId;
  onNavigateHome: () => void;
  onNavigatePage: (page: PublicInfoPageId) => void;
  onPrimaryAction: () => void;
}> = ({ isDark, activePage, onNavigateHome, onNavigatePage, onPrimaryAction }) => {
  const linkClass = (isActive?: boolean) =>
    `font-mono text-[11px] leading-none font-medium tracking-[0.08em] uppercase transition-opacity sm:text-[12px] ${
      isActive
        ? 'text-[#0070FF] dark:text-[#73EBFF]'
        : 'text-[#0A131A]/60 hover:text-[#0A131A] dark:text-white/60 dark:hover:text-white'
    }`;

  return (
    <footer
      aria-label="Site footer"
      className="relative isolate w-full overflow-hidden transition-colors duration-200"
      style={{
        background: isDark
          ? 'radial-gradient(95% 68% at 50% 100%, rgba(56, 130, 255, 0.54) 0%, rgba(22, 72, 216, 0.32) 46%, rgba(3, 4, 8, 0) 82%), linear-gradient(180deg, #030408 0%, #060D24 34%, #0B2266 72%, #133EB8 100%)'
          : 'radial-gradient(92% 66% at 50% 96%, rgba(124, 178, 255, 0.7) 0%, rgba(164, 198, 255, 0.4) 48%, rgba(244, 247, 252, 0) 84%), linear-gradient(180deg, #F4F7FC 0%, #E9EFFC 30%, #C6D9FF 68%, #9BC4FF 100%)',
      }}
    >
      <div className="relative z-10 mx-auto flex w-full flex-col px-4 pb-4 pt-14 sm:px-7 sm:pb-6 sm:pt-20 lg:px-10 lg:pb-8 lg:pt-24">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="grid grid-cols-3 gap-5 sm:gap-10 lg:col-span-6">
            <div className="flex flex-col gap-3">
              <h3 className="font-mono text-[11px] leading-none font-medium tracking-[0.09em] text-[#0A131A]/45 uppercase dark:text-white/45 sm:text-[12px]">
                PLATFORM
              </h3>
              <ul className="flex flex-col gap-2.5">
                <li>
                  <a
                    href="/"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigateHome();
                    }}
                    className={linkClass(false)}
                  >
                    HOME
                  </a>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onPrimaryAction}
                    className={`${linkClass(false)} cursor-pointer text-left`}
                  >
                    1-ON-1 SESSIONS
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={onPrimaryAction}
                    className={`${linkClass(false)} cursor-pointer text-left`}
                  >
                    MENTORSHIP
                  </button>
                </li>
                <li>
                  <a
                    href={PUBLIC_INFO_PATHS.docs}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigatePage('docs');
                    }}
                    className={linkClass(activePage === 'docs')}
                  >
                    DOCS
                  </a>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="font-mono text-[11px] leading-none font-medium tracking-[0.09em] text-[#0A131A]/45 uppercase dark:text-white/45 sm:text-[12px]">
                COMPANY
              </h3>
              <ul className="flex flex-col gap-2.5">
                <li>
                  <a
                    href={PUBLIC_INFO_PATHS.about}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigatePage('about');
                    }}
                    className={linkClass(activePage === 'about')}
                  >
                    ABOUT
                  </a>
                </li>
                <li>
                  <a
                    href={PUBLIC_INFO_PATHS.community}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigatePage('community');
                    }}
                    className={linkClass(activePage === 'community')}
                  >
                    COMMUNITY
                  </a>
                </li>
                <li>
                  <a
                    href={PUBLIC_INFO_PATHS.contact}
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigatePage('contact');
                    }}
                    className={linkClass(activePage === 'contact')}
                  >
                    CONTACT
                  </a>
                </li>
              </ul>
            </div>

            <div className="flex flex-col gap-3">
              <h3 className="font-mono text-[11px] leading-none font-medium tracking-[0.09em] text-[#0A131A]/45 uppercase dark:text-white/45 sm:text-[12px]">
                DIRECT
              </h3>
              <ul className="flex flex-col gap-2.5">
                <li>
                  <a
                    href={SITE_CONTACT.phoneHref}
                    className="font-mono text-[11px] leading-none font-medium tracking-[0.05em] text-[#0A131A]/70 tabular-nums transition-opacity hover:opacity-65 dark:text-white/75 sm:text-[12px]"
                  >
                    {SITE_CONTACT.phoneDisplay}
                  </a>
                </li>
                <li>
                  <a
                    href={SITE_CONTACT.emailHref}
                    className="font-mono text-[11px] leading-none font-medium tracking-[0.03em] text-[#0A131A]/70 break-all transition-opacity hover:opacity-65 dark:text-white/75 sm:text-[12px]"
                  >
                    {SITE_CONTACT.email}
                  </a>
                </li>
              </ul>
            </div>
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

        <div className="mt-16 flex flex-col gap-3 sm:mt-24 sm:flex-row sm:items-center sm:justify-between lg:mt-28">
          <p className="font-mono text-[11px] leading-none font-medium tracking-[0.08em] text-[#0A131A]/60 uppercase dark:text-white/65 sm:text-[12px]">
            © {new Date().getFullYear()} LYNQQ. ALL RIGHTS RESERVED.
          </p>

          <div className="flex flex-wrap items-center gap-6 sm:gap-12 lg:gap-16">
            <a
              href={PUBLIC_INFO_PATHS.docs}
              onClick={(e) => {
                e.preventDefault();
                onNavigatePage('docs');
              }}
              className={`font-mono text-[11px] leading-none font-medium tracking-[0.08em] uppercase transition-opacity hover:opacity-60 sm:text-[12px] ${
                activePage === 'docs'
                  ? 'text-[#0070FF] dark:text-[#73EBFF]'
                  : 'text-[#0A131A] dark:text-white'
              }`}
            >
              DOCS
            </a>
            <a
              href={PUBLIC_INFO_PATHS.terms}
              onClick={(e) => {
                e.preventDefault();
                onNavigatePage('terms');
              }}
              className={`font-mono text-[11px] leading-none font-medium tracking-[0.08em] uppercase transition-opacity hover:opacity-60 sm:text-[12px] ${
                activePage === 'terms'
                  ? 'text-[#0070FF] dark:text-[#73EBFF]'
                  : 'text-[#0A131A] dark:text-white'
              }`}
            >
              TERMS &amp; CONDITIONS
            </a>
            <a
              href={PUBLIC_INFO_PATHS.privacy}
              onClick={(e) => {
                e.preventDefault();
                onNavigatePage('privacy');
              }}
              className={`font-mono text-[11px] leading-none font-medium tracking-[0.08em] uppercase transition-opacity hover:opacity-60 sm:text-[12px] ${
                activePage === 'privacy'
                  ? 'text-[#0070FF] dark:text-[#73EBFF]'
                  : 'text-[#0A131A] dark:text-white'
              }`}
            >
              PRIVACY POLICY
            </a>
          </div>
        </div>

        <div className="mt-5 w-full sm:mt-7 lg:mt-8">
          <LynqqLogo
            decorative
            className="block h-auto w-full select-none text-[#06090F] dark:text-white"
          />
        </div>
      </div>
    </footer>
  );
};
