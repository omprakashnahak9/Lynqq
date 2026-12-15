import type { DocumentModuleGroup } from '../components/DocumentModuleSidebar';

export interface FlowStep {
  step: string;
  title: string;
  detail: string;
}

export interface QuickFactRow {
  topic: string;
  detail: string;
  notes: string;
}

export interface MediaGuidelineRow {
  type: string;
  formats: string;
  limits: string;
}

export interface FaqDocItem {
  question: string;
  answer: string;
}

export const DOC_MODULES: ReadonlyArray<DocumentModuleGroup> = [
  {
    id: 'mod-onboarding',
    number: '1',
    title: 'Onboarding & Setup',
    tag: 'Core',
    topics: [
      { id: 'doc-what-is-lynqq', title: 'What is LYNQQ & Roles' },
      { id: 'doc-seeker-onboarding', title: 'Advice Seeker Onboarding' },
      { id: 'doc-mentor-onboarding', title: 'Mentor Onboarding & Approval' },
      { id: 'doc-install-theme', title: 'Install App & Appearance' },
    ],
  },
  {
    id: 'mod-booking',
    number: '2',
    title: 'Mentors & Booking',
    tag: 'Book',
    topics: [
      { id: 'doc-discover-mentors', title: 'Discovering Verified Mentors' },
      { id: 'doc-scheduled-booking', title: 'Scheduled 1-on-1 Booking Flow' },
      { id: 'doc-instant-connect', title: 'Instant Connect (Live Now)' },
      { id: 'doc-cancellations', title: 'Cancellations & Declines' },
    ],
  },
  {
    id: 'mod-wallet',
    number: '3',
    title: 'Wallet & Billing',
    tag: 'Wallet',
    topics: [
      { id: 'doc-per-minute-pricing', title: 'Pay-Per-Minute Pricing' },
      { id: 'doc-wallet-topup', title: 'Adding Funds via Razorpay' },
      { id: 'doc-live-metering', title: 'Live Metering & Refunds' },
      { id: 'doc-feedback-history', title: 'Feedback & Wallet History' },
    ],
  },
  {
    id: 'mod-live-sessions',
    number: '4',
    title: 'Live Rooms & AI Notes',
    tag: 'Live',
    topics: [
      { id: 'doc-joining-call', title: 'Joining Your Video Room' },
      { id: 'doc-ai-notes', title: 'Live Notes & AI Summaries' },
      { id: 'doc-session-privacy', title: 'Private Recordings & Etiquette' },
    ],
  },
  {
    id: 'mod-mentor-journey',
    number: '5',
    title: 'Mentor Tools & Payouts',
    tag: 'Mentor',
    topics: [
      { id: 'doc-mentor-apply', title: '6-Step Application Details' },
      { id: 'doc-verification-docs', title: 'Verification Documents' },
      { id: 'doc-mentor-workspace', title: 'Managing Rate & Availability' },
      { id: 'doc-mentor-withdrawals', title: 'Earnings & Withdrawal Flow' },
    ],
  },
  {
    id: 'mod-community-help',
    number: '6',
    title: 'Community & Support',
    tag: 'Help',
    topics: [
      { id: 'doc-posts-videos', title: 'Posts & Demo Video Limits' },
      { id: 'doc-messaging-follows', title: 'Direct Messaging & Follows' },
      { id: 'doc-faqs', title: 'Common Questions' },
      { id: 'doc-safety-contact', title: 'Account Safety & Support' },
    ],
  },
];

export const ADVICE_SEEKER_ONBOARDING_STEPS: ReadonlyArray<FlowStep> = [
  {
    step: '01',
    title: 'Sign up for a LYNQQ account',
    detail:
      'Click "Log in" in the top bar or "Get Started" on the landing page, switch to Create Account, and enter your name, email address, and a strong password (8+ characters with letters and numbers).',
  },
  {
    step: '02',
    title: 'Verify your email with the 6-digit code',
    detail:
      'Check your inbox for the single-use 6-digit verification code and enter it to activate your account. Need another code? Wait 60 seconds and tap Resend Code.',
  },
  {
    step: '03',
    title: 'Complete post-signup onboarding',
    detail:
      'Choose what best describes you (persona), pick your industries and focus topics, and optionally set your title, company, bio, preferred language, City/State/Country location, and profile photo.',
  },
  {
    step: '04',
    title: 'Top up wallet & book your first mentor',
    detail:
      'Once inside your workspace, add funds to your LYNQQ Wallet via Razorpay (Rs 1 to Rs 1,00,000), browse verified mentors, and book a scheduled call or start an Instant Connect session.',
  },
];

export const MENTOR_ONBOARDING_STEPS: ReadonlyArray<FlowStep> = [
  {
    step: '01',
    title: 'Sign up & verify your account first',
    detail:
      'Every mentor starts by creating a standard LYNQQ account and verifying their email with the 6-digit code sent to their inbox.',
  },
  {
    step: '02',
    title: 'Complete initial profile setup',
    detail:
      'Finish the brief post-signup onboarding (persona, industries, topics, bio, and profile photo) so you land inside your LYNQQ workspace.',
  },
  {
    step: '03',
    title: 'Open Profile → "Apply as Professional"',
    detail:
      'Navigate to your Profile section inside the app and click "Apply as Professional" to launch the 6-step mentor verification form.',
  },
  {
    step: '04',
    title: 'Submit role, pricing & verification documents',
    detail:
      'Enter your role title, company, sector, experience, expertise, per-minute rate (Rs 1–1,000/min), availability slots, pitch, and upload your Government-Issued ID and Proof of Role/Experience (plus optional Certifications).',
  },
  {
    step: '05',
    title: 'Admin review & approval',
    detail:
      'After submission, your profile displays "Application Pending" while the LYNQQ admin team reviews your credentials and documents to verify your identity and experience.',
  },
  {
    step: '06',
    title: 'Become a Verified Mentor',
    detail:
      'Once approved by admin, your account upgrades to Mentor automatically—unlocking the Mentor Workspace where you can set live availability, host paid 1-on-1 calls, publish posts/demo videos, and withdraw earnings.',
  },
];

export const DISCOVERY_SECTORS: ReadonlyArray<{ name: string; focus: string }> = [
  {
    name: 'Product & AI',
    focus: 'Product strategy, roadmaps, applied AI workflows, engineering leadership, and system reviews.',
  },
  {
    name: 'Venture',
    focus: 'Fundraising prep, pitch deck critiques, investor readiness, early traction, and founder coaching.',
  },
  {
    name: 'Design',
    focus: 'Brand direction, UX/UI critiques, design systems, portfolio reviews, and creative leadership.',
  },
  {
    name: 'Growth',
    focus: 'Go-to-market strategy, positioning, distribution, pricing experiments, and revenue operations.',
  },
];

export const SCHEDULED_BOOKING_STEPS: ReadonlyArray<FlowStep> = [
  {
    step: '01',
    title: 'Open a mentor profile',
    detail:
      'Compare their bio, sector, expertise tags, per-minute rate, ratings, and optional demo videos to make sure they fit your question.',
  },
  {
    step: '02',
    title: 'Choose a slot & write your topic',
    detail:
      'Pick an available date and time slot, select your planned session duration, and write a clear 1–2 sentence agenda so the mentor can prepare.',
  },
  {
    step: '03',
    title: 'Confirm & wait for acceptance',
    detail:
      'Submit your booking request. Your mentor’s active per-minute rate is locked immediately. You receive a notification once the mentor accepts.',
  },
  {
    step: '04',
    title: 'Enter the room when it opens',
    detail:
      'Open your Consultations tab shortly before the scheduled start time and tap Join Call to enter the private 1-on-1 video room.',
  },
];

export const WALLET_BILLING_RULES: ReadonlyArray<QuickFactRow> = [
  {
    topic: 'Mentor per-minute pricing',
    detail: 'Rs 1/min to Rs 1,000/min',
    notes: 'Set independently by each verified mentor and displayed clearly before you book.',
  },
  {
    topic: 'Locked session rate',
    detail: 'Snapshotted at booking',
    notes: 'Later mentor price edits never change the per-minute rate of a session you already booked.',
  },
  {
    topic: 'Wallet top-ups',
    detail: 'Rs 1 to Rs 1,00,000',
    notes: 'Added securely via Razorpay (UPI, cards, or net banking) and credited automatically upon confirmation.',
  },
  {
    topic: 'Live call metering',
    detail: 'Per started minute in room',
    notes: 'Charges begin only when you enter the live call room and stop the moment the session ends.',
  },
  {
    topic: 'Automatic refunds',
    detail: 'Unstarted / declined calls',
    notes: 'Any held booking amount on an expired, declined, or unstarted cancelled call returns straight to your LYNQQ Wallet.',
  },
  {
    topic: 'Post-session feedback',
    detail: 'Required before next booking',
    notes: 'Submitting a quick rating and note after each completed call keeps discovery honest for everyone.',
  },
];

export const MENTOR_APPLICATION_STEPS: ReadonlyArray<FlowStep> = [
  {
    step: '01',
    title: 'Role & Background',
    detail: 'Enter your current role title, company or organization, primary sector, and years of experience.',
  },
  {
    step: '02',
    title: 'Expertise & Pitch',
    detail: 'Add your core expertise topics, portfolio or LinkedIn link, and a concise pitch explaining how you help mentees.',
  },
  {
    step: '03',
    title: 'Pricing & Availability',
    detail: 'Set your per-minute consultation rate (Rs 1/min to Rs 1,000/min) and select the recurring time slots you are open to host.',
  },
  {
    step: '04',
    title: 'Upload Verification Files',
    detail: 'Attach a Government-Issued ID, Proof of Role or Experience, and optional Certifications (PDF, JPEG, PNG, or WebP up to 10 MB each).',
  },
  {
    step: '05',
    title: 'Review & Submit',
    detail: 'Double-check your profile preview and submit. You can monitor your Pending Approval status or withdraw anytime before approval.',
  },
  {
    step: '06',
    title: 'Go Live as a Verified Mentor',
    detail: 'Once approved by our review team, your Mentor Workspace unlocks so you can toggle Live Availability, accept calls, publish posts, and withdraw earnings.',
  },
];

export const VERIFICATION_DOCUMENTS: ReadonlyArray<{
  name: string;
  requirement: string;
  purpose: string;
}> = [
  {
    name: 'Government-Issued ID',
    requirement: 'Required',
    purpose: 'Confirms real identity and protects the community against impersonation.',
  },
  {
    name: 'Proof of Role or Experience',
    requirement: 'Required',
    purpose: 'Verifies your current or prior leadership, founder, or domain specialist track record.',
  },
  {
    name: 'Portfolio or Certifications',
    requirement: 'Optional',
    purpose: 'Adds supporting context for specialized credentials, publications, or advisory experience.',
  },
];

export const MEDIA_GUIDELINES: ReadonlyArray<MediaGuidelineRow> = [
  {
    type: 'Profile Photo',
    formats: 'JPEG, PNG, or WebP',
    limits: 'Up to 5 MB · Automatically cropped for clean portrait display',
  },
  {
    type: 'Mentor Verification Docs',
    formats: 'PDF, JPEG, PNG, or WebP',
    limits: 'Up to 10 MB each · Kept strictly private for verification review only',
  },
  {
    type: 'Community Post Cover Image',
    formats: 'JPEG, PNG, or WebP',
    limits: 'Up to 6 MB · Optional header visual for written insights',
  },
  {
    type: 'Mentor Demo Video',
    formats: 'MP4, WebM, or MOV',
    limits: 'Up to 60 MB · Max 2 minutes · Publish to home feed or profile demo gallery',
  },
];

export const INSTALL_PLATFORMS: ReadonlyArray<{ platform: string; steps: string }> = [
  {
    platform: 'Android (Chrome)',
    steps: 'Open LYNQQ in Chrome, tap the menu (three dots), and choose "Install app" or "Add to Home screen".',
  },
  {
    platform: 'iPhone & iPad (Safari)',
    steps: 'Open LYNQQ in Safari, tap the Share button at the bottom, and choose "Add to Home Screen".',
  },
  {
    platform: 'Desktop (Chrome or Edge)',
    steps: 'Click the install icon in the browser address bar to launch LYNQQ as a standalone desktop window.',
  },
];

export const SUPPORT_FAQS: ReadonlyArray<FaqDocItem> = [
  {
    question: 'What happens if my call drops or finishes early?',
    answer:
      'Billing only runs for minutes spent inside the live video room. If a call ends early, metering stops right away and your remaining wallet balance stays ready for future sessions.',
  },
  {
    question: 'Who can view my session recordings and AI notes?',
    answer:
      'Recordings, live notes, transcripts, and AI summaries are private to the Member and Mentor who participated in that session. They are never published publicly.',
  },
  {
    question: 'How do mentor withdrawals work?',
    answer:
      'Completed consultation earnings settle into your Mentor Wallet. You can request a withdrawal starting from Rs 1 to your saved payout destination. Requested funds are held while reviewed and returned to your wallet automatically if a payout cannot be processed.',
  },
  {
    question: 'Do I need to download Zoom or another app for calls?',
    answer:
      'No. Every 1-on-1 call opens directly inside LYNQQ in your mobile or desktop browser with built-in audio, video, and live notes.',
  },
];
