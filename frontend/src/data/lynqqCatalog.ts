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
  role: string;
  company: string;
  sector: Sector;
  verified: boolean;
  isNew?: boolean;
  availableNow?: boolean;
  ratePerHour: number;
  sessionsCompleted: number;
  rating: string;
  bio: string;
  expertise: string[];
  availableSlots: string[];
}

export interface PostComment {
  id: string;
  author: string;
  timeAgo: string;
  text: string;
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
  mediaVariant?: PostMediaVariant;
  mediaTitle?: string;
  mediaSubtitle?: string;
  comments: PostComment[];
}

export interface MessageItem {
  id: string;
  sender: 'me' | 'expert';
  text: string;
  timestamp: string;
}

export interface ConversationThread {
  expertId: string;
  messages: MessageItem[];
}

export interface ConsultationSession {
  id: string;
  expertId: string;
  topic: string;
  durationMinutes: 30 | 60;
  slot: string;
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
    sessionsCompleted: 79,
    rating: '4.9',
    bio: 'Guides engineering and product leads through evaluation pipelines, agent reliability, and production LLM deployment.',
    expertise: ['AI Architecture', 'Eval Harnesses', 'Enterprise Rollout'],
    availableSlots: ['Thu · 11:30 AM', 'Fri · 4:00 PM', 'Tue · 2:00 PM'],
  },
];

export const INITIAL_POSTS: InsightPost[] = [
  {
    id: 'post-1',
    expertId: 'exp-1',
    title: 'Concierge Enterprise Onboarding Playbook',
    excerpt:
      'I just shared our updated onboarding framework. Now you can book a 1-on-1 pricing and discovery session directly from my profile before your launch.',
    sector: 'Product & AI',
    publishedAt: '2h ago',
    timeLabel: 'at 4:05 PM',
    readTime: '4 min read',
    likes: 84,
    liked: false,
    bookmarked: false,
    mediaVariant: 'product-ui',
    mediaTitle: 'FIND YOUR FIT',
    mediaSubtitle: 'Enterprise onboarding & pricing validation kit for Seed–Series B teams',
    comments: [
      {
        id: 'c-1',
        author: 'David Chen',
        timeAgo: '1h ago',
        text: 'Concierge onboarding also surfaces the exact language customers use for your landing page headline.',
      },
    ],
  },
  {
    id: 'post-2',
    expertId: 'exp-2',
    title: 'Three Numbers Every Seed Deck Needs',
    excerpt:
      'Investors rarely pass because of missing TAM slides. Keep slide 2 anchored on your wedge, distribution advantage, and real retention signal.',
    sector: 'Venture',
    publishedAt: '5h ago',
    timeLabel: 'at 1:20 PM',
    readTime: '3 min read',
    likes: 129,
    liked: true,
    bookmarked: true,
    mediaVariant: 'venture-deck',
    mediaTitle: 'SEED NARRATIVE',
    mediaSubtitle: 'Retention wedge · Capital efficiency · 90-second deck review template',
    comments: [],
  },
  {
    id: 'post-3',
    expertId: 'exp-3',
    title: 'Designing High-Trust Mobile Tools',
    excerpt:
      'When users rely on an app for career or advisory decisions, calm visual hierarchy and generous whitespace earn confidence faster than dense widgets.',
    sector: 'Design',
    publishedAt: '1d ago',
    timeLabel: 'Yesterday',
    readTime: '5 min read',
    likes: 67,
    liked: false,
    bookmarked: false,
    mediaVariant: 'design-system',
    mediaTitle: 'MOBILE CLARITY',
    mediaSubtitle: 'Tactile contrast tokens · Thumb-zone navigation · Zero visual clutter',
    comments: [],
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
    durationMinutes: 30,
    slot: 'Thu · 2:30 PM',
    price: 120,
    status: 'Confirmed',
  },
];
