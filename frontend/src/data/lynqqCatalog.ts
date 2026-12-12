export type Sector = 'Product & AI' | 'Venture' | 'Design' | 'Growth';

export type PortraitVariant = 'elena' | 'marcus' | 'nadia' | 'david' | 'claire';
export type PostMediaVariant = 'product-ui' | 'venture-deck' | 'design-system';

export interface Expert {
  id: string;
  name: string;
  firstName: string;
  initials: string;
  accentBg: string;
  portraitVariant: PortraitVariant;
  avatarUrl?: string | null;
  role: string;
  roleTitle?: string;
  company: string;
  sector: Sector;
  verified: boolean;
  isNew?: boolean;
  availableNow?: boolean;
  ratePerHour: number;
  /** Rupees charged per started minute (preferred pricing unit). */
  ratePerMinute?: number;
  sessionsCompleted: number;
  rating: string;
  /** Real mentor-directory metadata when the card comes from the API. */
  experienceYears?: string | null;
  postCount?: number;
  followersCount?: number;
  bio: string;
  expertise: string[];
  availableSlots: string[];
  isOnline?: boolean;
  /** True while this mentor has a live meeting in progress. */
  isInMeeting?: boolean;
  photoUrl?: string | null;
}

export interface PostComment {
  id: string;
  author: string;
  authorId?: string;
  timeAgo: string;
  text: string;
  edited?: boolean;
}

export interface InsightPost {
  id: string;
  expertId: string;
  title: string;
  excerpt: string;
  sector: Sector;
  publishedAt: string;
  timeLabel: string;
  readTime: string;
  likes: number;
  liked: boolean;
  bookmarked: boolean;
  shares?: number;
  commentCount?: number;
  /** Older comments exist beyond the feed payload; load them on demand. */
  hasMoreComments?: boolean;
  commentsCursor?: string | null;
  mediaVariant?: PostMediaVariant;
  mediaTitle?: string;
  mediaSubtitle?: string;
  comments: PostComment[];
  /** Fields populated for posts served by the API. */
  imageUrl?: string | null;
  kind?: 'insight' | 'video';
  videoDuration?: string | null;
  videoUrl?: string | null;
  videoThumbnailUrl?: string | null;
  videoPlacement?: 'feed' | 'profile';
  /** New multi-media carousel fields. */
  mediaUrls?: string[];
  mediaTypes?: ('image' | 'video')[];
  mediaDurations?: string[];
  mediaThumbnails?: string[];
  authorName?: string;
  authorRole?: string;
  authorCompany?: string | null;
  authorAvatarUrl?: string | null;
  authorVerified?: boolean;
  authorPortraitVariant?: PortraitVariant;
}

export interface MessageItem {
  id: string;
  sender: 'me' | 'expert';
  text: string;
  timestamp: string;
  /** True once the other participant has read this (outgoing) message. */
  read?: boolean;
}

export interface ConversationThread {
  expertId: string;
  messages: MessageItem[];
}

export interface ConsultationSession {
  id: string;
  expertId: string;
  topic: string;
  /** Rupees charged per started minute. */
  ratePerMinute: number;
  billedMinutes: number;
  slot: string;
  /** Minutes actually billed set the final charge. */
  price: number;
  status: 'Confirmed' | 'Completed';
}

export const INITIAL_EXPERTS: Expert[] = [
  {
    id: 'exp-1',
    name: 'Elena Rostova',
    firstName: 'Elena',
    initials: 'ER',
    accentBg: 'bg-[#0070FF]/12 text-[#0070FF]',
    portraitVariant: 'elena',
    role: 'Product Advisor',
    company: 'Stripe',
    sector: 'Product & AI',
    verified: true,
    isNew: true,
    availableNow: true,
    ratePerHour: 240,
    ratePerMinute: 4,
    sessionsCompleted: 148,
    rating: '4.9',
    bio: 'Advising Seed to Series B founders on B2B product-market fit, pricing architecture, and AI workflow integration.',
    expertise: ['Pricing Strategy', 'PLG Onboarding', 'Enterprise Discovery'],
    availableSlots: ['Tomorrow · 10:00 AM', 'Thu · 2:30 PM', 'Fri · 11:00 AM'],
  },
  {
    id: 'exp-2',
    name: 'Marcus Vance',
    firstName: 'Marcus',
    initials: 'MV',
    accentBg: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
    portraitVariant: 'marcus',
    role: 'Managing Partner',
    company: 'Northbridge VC',
    sector: 'Venture',
    verified: true,
    availableNow: true,
    ratePerHour: 300,
    ratePerMinute: 5,
    sessionsCompleted: 92,
    rating: '5.0',
    bio: 'Led 24 seed investments in developer tools and fintech. Focused on fundraising narrative, deck review, and unit economics.',
    expertise: ['Seed Fundraising', 'Pitch Narrative', 'Term Sheets'],
    availableSlots: ['Wed · 4:00 PM', 'Thu · 9:30 AM', 'Mon · 1:00 PM'],
  },
  {
    id: 'exp-3',
    name: 'Nadia Al-Mansoor',
    firstName: 'Nadia',
    initials: 'NA',
    accentBg: 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400',
    portraitVariant: 'nadia',
    role: 'Design Partner',
    company: 'Atelier Systems',
    sector: 'Design',
    verified: true,
    availableNow: true,
    ratePerHour: 180,
    ratePerMinute: 3,
    sessionsCompleted: 116,
    rating: '4.9',
    bio: 'Helps early-stage teams build tactile, high-trust consumer and SaaS interfaces without bloating engineering scope.',
    expertise: ['Design Systems', '0-to-1 UX', 'Mobile Ergonomics'],
    availableSlots: ['Tomorrow · 1:30 PM', 'Fri · 3:00 PM', 'Mon · 10:30 AM'],
  },
  {
    id: 'exp-4',
    name: 'David Chen',
    firstName: 'David',
    initials: 'DC',
    accentBg: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
    portraitVariant: 'david',
    role: 'Growth Lead',
    company: 'Linear',
    sector: 'Growth',
    verified: true,
    isNew: true,
    availableNow: false,
    ratePerHour: 210,
    ratePerMinute: 3.5,
    sessionsCompleted: 134,
    rating: '4.8',
    bio: 'Building repeatable organic and community-led distribution loops for technical and prosumer software startups.',
    expertise: ['GTM Launch', 'Activation Loops', 'Category Positioning'],
    availableSlots: ['Wed · 11:00 AM', 'Thu · 5:00 PM', 'Fri · 9:00 AM'],
  },
  {
    id: 'exp-5',
    name: 'Claire Bennett',
    firstName: 'Claire',
    initials: 'CB',
    accentBg: 'bg-blue-500/15 text-blue-600 dark:text-blue-400',
    portraitVariant: 'claire',
    role: 'AI Systems Architect',
    company: 'ScaleWorks',
    sector: 'Product & AI',
    verified: true,
    availableNow: true,
    ratePerHour: 260,
    ratePerMinute: 4.33,
    sessionsCompleted: 79,
    rating: '4.9',
    bio: 'Guides engineering and product leads through evaluation pipelines, agent reliability, and production LLM deployment.',
    expertise: ['AI Architecture', 'Eval Harnesses', 'Enterprise Rollout'],
    availableSlots: ['Thu · 11:30 AM', 'Fri · 4:00 PM', 'Tue · 2:00 PM'],
  },
];

export const INITIAL_THREADS: ConversationThread[] = [
  {
    expertId: 'exp-1',
    messages: [
      {
        id: 'm-1',
        sender: 'expert',
        text: 'Happy to review your pricing tiers before your launch next week. Feel free to drop a quick summary here or grab a 30-min slot.',
        timestamp: '10:15 AM',
      },
    ],
  },
  {
    expertId: 'exp-2',
    messages: [
      {
        id: 'm-2',
        sender: 'expert',
        text: 'Saw your note on the seed round timeline—let me know once your metrics appendix is ready.',
        timestamp: 'Yesterday',
      },
    ],
  },
];

export const INITIAL_SESSIONS: ConsultationSession[] = [
  {
    id: 'ses-1',
    expertId: 'exp-1',
    topic: 'Idea validation & B2B pricing review',
    ratePerMinute: 4,
    billedMinutes: 0,
    slot: 'Thu · 2:30 PM',
    price: 0,
    status: 'Confirmed',
  },
];
