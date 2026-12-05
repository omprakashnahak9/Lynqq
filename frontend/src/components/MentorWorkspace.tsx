import React, {useEffect, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowUpRight,
  BadgeCheck,
  Bookmark,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  CreditCard,
  ExternalLink,
  FileText,
  Heart,
  Home,
  LogOut,
  MessageSquare,
  Moon,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Send,
  SquarePen,
  Sun,
  User,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  INITIAL_EXPERTS,
  INITIAL_POSTS,
  InsightPost,
  Sector,
} from '../data/lynqqCatalog';
import type {ThemeMode} from '../App';
import type {AuthUser} from './AuthScreen';
import {ExpertPortrait} from './ExpertPortrait';
import {LynqqLogo} from './LynqqLogo';
import {PWAInstallButton} from './PWAInstallButton';
import {WithdrawScreen} from './WithdrawScreen';
import {EarningsScreen} from './EarningsScreen';
import {AccountsScreen} from './AccountsScreen';
import {useAuth} from '../auth/AuthContext';
import {ApiError, api} from '../lib/api';
import type {ProfessionalApplication} from './ApplyProfessionalScreen';

type MentorTabKey = 'feed' | 'requests' | 'earnings' | 'profile';
type RequestsSubTab = 'bookings' | 'messages';
type MentorContentFilter = 'all' | 'insights' | 'videos';
type RequestStatusFilter = 'All' | 'Pending' | 'Confirmed' | 'Completed';

interface PayoutTransaction {
  id: string;
  type: 'session' | 'withdrawal';
  title: string;
  subtitle: string;
  amount: number;
  date: string;
  status: 'Settled' | 'Processing' | 'Completed';
}

interface PayoutMethod {
  id: string;
  kind: 'bank' | 'card' | 'wallet';
  label: string;
  eta: string;
  custom?: boolean;
}

interface ClientRequest {
  id: string;
  clientName: string;
  clientInitials: string;
  clientRole: string;
  topic: string;
  slot: string;
  durationMinutes: 30 | 60;
  fee: number;
  status: 'Pending' | 'Confirmed' | 'Completed';
}

interface ClientMessageItem {
  id: string;
  sender: 'me' | 'client';
  text: string;
  timestamp: string;
}

interface ClientThread {
  clientId: string;
  clientName: string;
  clientInitials: string;
  clientRole: string;
  messages: ClientMessageItem[];
}

interface MentorDemoVideo {
  id: string;
  title: string;
  duration: string;
  views: string;
  summary: string;
  chapters: string[];
}

const INITIAL_CLIENT_REQUESTS: ClientRequest[] = [
  {
    id: 'req-1',
    clientName: 'Alex Morgan',
    clientInitials: 'AM',
    clientRole: 'Founder · FinPulse',
    topic: 'B2B Usage-Based Pricing & Enterprise Tier Review',
    slot: 'Tomorrow · 10:00 AM',
    durationMinutes: 30,
    fee: 120,
    status: 'Pending',
  },
  {
    id: 'req-2',
    clientName: 'Priya Nair',
    clientInitials: 'PN',
    clientRole: 'Product Lead · StackGrid',
    topic: 'Self-Serve PLG Onboarding Audit',
    slot: 'Thu · 2:30 PM',
    durationMinutes: 60,
    fee: 240,
    status: 'Pending',
  },
  {
    id: 'req-3',
    clientName: 'Liam Brooks',
    clientInitials: 'LB',
    clientRole: 'CEO · LedgerFlow',
    topic: 'Seed Launch Discovery Prep',
    slot: 'Fri · 11:00 AM',
    durationMinutes: 30,
    fee: 120,
    status: 'Confirmed',
  },
  {
    id: 'req-4',
    clientName: 'Sofia Patel',
    clientInitials: 'SP',
    clientRole: 'Head of Product · Verve',
    topic: 'Annual Contract Packaging Workshop',
    slot: 'Mon · Completed',
    durationMinutes: 60,
    fee: 240,
    status: 'Completed',
  },
];

const INITIAL_CLIENT_THREADS: ClientThread[] = [
  {
    clientId: 'client-1',
    clientName: 'Alex Morgan',
    clientInitials: 'AM',
    clientRole: 'Founder · FinPulse',
    messages: [
      {
        id: 'cm-1',
        sender: 'client',
        text: 'Hi Elena! I booked a 30-min slot for tomorrow—sharing our updated tier spreadsheet ahead of the call.',
        timestamp: '10:42 AM',
      },
    ],
  },
  {
    clientId: 'client-2',
    clientName: 'Priya Nair',
    clientInitials: 'PN',
    clientRole: 'Product Lead · StackGrid',
    messages: [
      {
        id: 'cm-2',
        sender: 'client',
        text: 'Loved your recent pricing teardown video. Would Thursday afternoon work for our onboarding audit?',
        timestamp: 'Yesterday',
      },
    ],
  },
  {
    clientId: 'client-3',
    clientName: 'Liam Brooks',
    clientInitials: 'LB',
    clientRole: 'CEO · LedgerFlow',
    messages: [
      {
        id: 'cm-3',
        sender: 'client',
        text: 'Thanks for confirming Friday! Looking forward to tightening our enterprise discovery script.',
        timestamp: 'Tue',
      },
    ],
  },
];

const INITIAL_MENTOR_VIDEOS: MentorDemoVideo[] = [
  {
    id: 'mvid-1',
    title: 'Pricing & Packaging Teardown',
    duration: '12:40',
    views: '1.8k views',
    summary:
      'Live consulting walkthrough breaking down usage-based tiers, enterprise anchoring, and self-serve upgrade triggers.',
    chapters: ['00:00 Value metric selection', '04:15 Tier anchoring', '09:30 Live Q&A'],
  },
  {
    id: 'mvid-2',
    title: 'Enterprise Discovery Call Script',
    duration: '09:20',
    views: '1.4k views',
    summary:
      'Step-by-step diagnostic call structure used to uncover willingness-to-pay during early-stage customer interviews.',
    chapters: ['00:00 Opening frame', '03:10 Pain quantification', '07:05 Pricing test'],
  },
];

const ALL_SLOTS = [
  'Tomorrow · 10:00 AM',
  'Thu · 2:30 PM',
  'Fri · 11:00 AM',
  'Mon · 1:30 PM',
  'Tue · 4:00 PM',
];

const INITIAL_PAYOUT_METHODS: PayoutMethod[] = [
  {id: 'ach', kind: 'bank', label: 'Bank Account (ACH ·••• 4821)', eta: '1–2 business days · Rs 0 fee'},
  {id: 'debit', kind: 'card', label: 'Instant Debit (Visa •••• 9014)', eta: 'Instant transfer · Rs 0 fee'},
  {id: 'stripe', kind: 'wallet', label: 'Stripe Connect Payouts', eta: 'Same-day settlement · Rs 0 fee'},
];

const INITIAL_PAYOUT_HISTORY: PayoutTransaction[] = [
  {
    id: 'pay-1',
    type: 'session',
    title: 'Annual Contract Packaging Workshop',
    subtitle: 'Sofia Patel · 60 min 1-on-1',
    amount: 240,
    date: 'Yesterday',
    status: 'Settled',
  },
  {
    id: 'pay-2',
    type: 'withdrawal',
    title: 'Withdrawal to Bank (ACH ·••• 4821)',
    subtitle: 'Standard bank payout',
    amount: 600,
    date: 'Nov 14',
    status: 'Completed',
  },
  {
    id: 'pay-3',
    type: 'session',
    title: 'B2B Pricing Architecture Review',
    subtitle: 'Marcus Lee · 60 min 1-on-1',
    amount: 240,
    date: 'Nov 12',
    status: 'Settled',
  },
];

interface MentorWorkspaceProps {
  user: AuthUser | null;
  onBackToWelcome: () => void;
  onSignOut: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const MentorWorkspace: React.FC<MentorWorkspaceProps> = ({
  user,
  onBackToWelcome,
  onSignOut,
  theme,
  onToggleTheme,
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<MentorTabKey>('feed');
  const [requestsSubTab, setRequestsSubTab] = useState<RequestsSubTab>('bookings');
  const [searchQuery, setSearchQuery] = useState('');
  const [requestStatusFilter, setRequestStatusFilter] = useState<RequestStatusFilter>('All');

  const [requests, setRequests] = useState<ClientRequest[]>(INITIAL_CLIENT_REQUESTS);
  const [threads, setThreads] = useState<ClientThread[]>(INITIAL_CLIENT_THREADS);
  const [activeClientId, setActiveClientId] = useState<string>('client-1');
  const [showChatOverlay, setShowChatOverlay] = useState(false);
  const [messageDraft, setMessageDraft] = useState('');
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null);

  // Earnings & Withdrawal state
  const [availableBalance, setAvailableBalance] = useState<number>(1840);
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>(INITIAL_PAYOUT_METHODS);
  const [payoutMethodId, setPayoutMethodId] = useState<string>('ach');
  const [withdrawSuccess, setWithdrawSuccess] = useState<string>('');
  const [payoutHistory, setPayoutHistory] = useState<PayoutTransaction[]>(INITIAL_PAYOUT_HISTORY);
  const [showWithdrawScreen, setShowWithdrawScreen] = useState(false);
  const [showEarningsScreen, setShowEarningsScreen] = useState(false);
  const [showAccountsScreen, setShowAccountsScreen] = useState(false);
  const [showAllTransactions, setShowAllTransactions] = useState(false);

  const hasPanelOverlay = showWithdrawScreen || showEarningsScreen || showAccountsScreen;
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (hasPanelOverlay) {
      root.dataset.lynqqSurface = 'panel';
    } else {
      delete root.dataset.lynqqSurface;
    }
    return () => {
      delete root.dataset.lynqqSurface;
    };
  }, [hasPanelOverlay]);

  // Add Bank Account / Payment Method modal state
  const [showAddPayoutModal, setShowAddPayoutModal] = useState(false);
  const [newMethodKind, setNewMethodKind] = useState<'bank' | 'card' | 'wallet'>('bank');
  const [bankHolderName, setBankHolderName] = useState(() => user?.name || 'Elena Rostova');
  const [bankName, setBankName] = useState('');
  const [bankAccountType, setBankAccountType] = useState<'Checking' | 'Savings'>('Checking');
  const [routingNumber, setRoutingNumber] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [cardBrand, setCardBrand] = useState<'Visa' | 'Mastercard'>('Visa');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [walletProvider, setWalletProvider] = useState<'UPI' | 'PayPal' | 'Wise' | 'Payoneer'>('UPI');
  const [walletHandle, setWalletHandle] = useState('');
  const [addMethodError, setAddMethodError] = useState('');

  const [posts, setPosts] = useState<InsightPost[]>(INITIAL_POSTS);
  const [videos, setVideos] = useState<MentorDemoVideo[]>(INITIAL_MENTOR_VIDEOS);
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  // Compose modal (supports Insight Post OR Demo Video)
  const [showComposer, setShowComposer] = useState(false);
  const [composeType, setComposeType] = useState<'insight' | 'video'>('insight');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newSector, setNewSector] = useState<Sector>('Product & AI');
  const [newDuration, setNewDuration] = useState('08:30');

  // Mentor profile & availability state — seeded from the signed-in account and
  // the approved professional application so the profile shows real data.
  const { updateProfile, uploadAvatar } = useAuth();
  const [mentorName, setMentorName] = useState(() => user?.name || '');
  const [mentorTitle, setMentorTitle] = useState(() => user?.title || '');
  const [mentorCompany, setMentorCompany] = useState(() => user?.company || '');
  const [mentorBio, setMentorBio] = useState(() => user?.bio || '');
  const [mentorPhoto, setMentorPhoto] = useState<string | null>(() => user?.avatarUrl || null);
  const [mentorApplication, setMentorApplication] = useState<ProfessionalApplication | null>(null);
  const [mentorApplicationError, setMentorApplicationError] = useState('');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [profileSaveError, setProfileSaveError] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [hourlyRate, setHourlyRate] = useState<number>(0);
  const [availableNow, setAvailableNow] = useState<boolean>(true);
  const [activeSlots, setActiveSlots] = useState<string[]>([]);

  const [profileContentFilter, setProfileContentFilter] = useState<MentorContentFilter>('all');
  const [contentDropdownOpen, setContentDropdownOpen] = useState(false);
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [activeInsightModal, setActiveInsightModal] = useState<InsightPost | null>(null);
  const [activeDemoVideo, setActiveDemoVideo] = useState<MentorDemoVideo | null>(null);
  const [isDemoPlaying, setIsDemoPlaying] = useState(true);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Mirror the signed-in account into the editable profile form. Only re-run on
  // account changes so in-progress edits are never clobbered.
  useEffect(() => {
    setMentorName(user?.name ?? '');
    setMentorTitle(user?.title ?? '');
    setMentorCompany(user?.company ?? '');
    setMentorBio(user?.bio ?? '');
    setMentorPhoto(user?.avatarUrl ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Load the persisted application that turned this account into a mentor.
  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setMentorApplication(null);
      setMentorApplicationError('');
      return () => {
        active = false;
      };
    }

    api
      .get<{ application: ProfessionalApplication }>('/applications/me')
      .then(({ application }) => {
        if (!active) return;
        setMentorApplication(application);
        setMentorApplicationError('');
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) {
          setMentorApplication(null);
          setMentorApplicationError('');
          return;
        }
        setMentorApplicationError(
          error instanceof Error ? error.message : 'Could not load your mentor profile.',
        );
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  // Fill any blank profile fields from the approved application.
  useEffect(() => {
    if (!mentorApplication) return;
    setHourlyRate(mentorApplication.hourlyRate);
    setMentorTitle((current) => current || mentorApplication.roleTitle);
    setMentorCompany((current) => current || mentorApplication.company);
    setMentorBio((current) => current || mentorApplication.pitch);
  }, [mentorApplication]);

  const mentorRole = useMemo(() => {
    if (mentorTitle && mentorCompany) return `${mentorTitle} · ${mentorCompany}`;
    return mentorTitle || mentorCompany || 'Mentor on LYNQQ';
  }, [mentorTitle, mentorCompany]);

  const mentorInitials = useMemo(() => {
    const parts = mentorName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'M';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [mentorName]);

  const expertMap = useMemo(() => {
    const map = new Map(INITIAL_EXPERTS.map((e) => [e.id, e]));
    return map;
  }, []);

  const pendingCount = useMemo(
    () => requests.filter((r) => r.status === 'Pending').length,
    [requests],
  );
  const confirmedCount = useMemo(
    () => requests.filter((r) => r.status === 'Confirmed').length,
    [requests],
  );
  const sessionCount = useMemo(
    () =>
      requests.filter((r) => r.status === 'Confirmed' || r.status === 'Completed').length,
    [requests],
  );

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((req) => {
      const matchesStatus =
        activeTab === 'requests' && requestStatusFilter !== 'All'
          ? req.status === requestStatusFilter
          : true;
      const matchesQuery =
        !q ||
        req.clientName.toLowerCase().includes(q) ||
        req.clientRole.toLowerCase().includes(q) ||
        req.topic.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [requests, activeTab, requestStatusFilter, searchQuery]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      const author = expertMap.get(post.expertId);
      return (
        !q ||
        post.title.toLowerCase().includes(q) ||
        post.excerpt.toLowerCase().includes(q) ||
        (author?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [posts, searchQuery, expertMap]);

  const activeThread = useMemo(() => {
    return threads.find((t) => t.clientId === activeClientId) || threads[0];
  }, [threads, activeClientId]);

  const handleUpdateRequestStatus = (
    requestId: string,
    nextStatus: 'Confirmed' | 'Completed',
  ) => {
    const target = requests.find((r) => r.id === requestId);
    setRequests((prev) =>
      prev.map((req) => (req.id === requestId ? {...req, status: nextStatus} : req)),
    );
    if (nextStatus === 'Completed' && target && target.status !== 'Completed') {
      setAvailableBalance((prev) => prev + target.fee);
      setPayoutHistory((prev) => [
        {
          id: `pay-${Date.now()}`,
          type: 'session',
          title: target.topic,
          subtitle: `${target.clientName} · ${target.durationMinutes} min 1-on-1`,
          amount: target.fee,
          date: 'Just now',
          status: 'Settled',
        },
        ...prev,
      ]);
    }
  };

  const handleDeclineRequest = (requestId: string) => {
    setRequests((prev) => prev.filter((req) => req.id !== requestId));
  };

  const openClientMessage = (clientName: string, clientInitials: string, clientRole: string) => {
    const existing = threads.find(
      (t) => t.clientName.toLowerCase() === clientName.toLowerCase(),
    );
    if (existing) {
      if (activeClientId !== existing.clientId) {
        setMessageDraft('');
      }
      setActiveClientId(existing.clientId);
      setRequestsSubTab('messages');
      setActiveTab('requests');
      setShowChatOverlay(true);
      return;
    }
    const newId = `client-${Date.now()}`;
    setThreads((prev) => [
      {
        clientId: newId,
        clientName,
        clientInitials,
        clientRole,
        messages: [],
      },
      ...prev,
    ]);
    setMessageDraft('');
    setActiveClientId(newId);
    setRequestsSubTab('messages');
    setActiveTab('requests');
    setShowChatOverlay(true);
  };

  useEffect(() => {
    if (!showChatOverlay) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowChatOverlay(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showChatOverlay]);

  useEffect(() => {
    if (showChatOverlay) {
      chatMessagesEndRef.current?.scrollIntoView({behavior: 'smooth'});
    }
  }, [showChatOverlay, activeThread?.messages.length]);

  const handleConfirmWithdraw = (amount: number, method: PayoutMethod) => {
    setAvailableBalance((prev) => Number((prev - amount).toFixed(2)));
    setPayoutHistory((prev) => [
      {
        id: `wd-${Date.now()}`,
        type: 'withdrawal',
        title: `Withdrawal to ${method.label}`,
        subtitle: method.eta,
        amount,
        date: 'Just now',
        status: 'Processing',
      },
      ...prev,
    ]);
    setWithdrawSuccess(`Withdrawal of Rs ${amount.toLocaleString('en-US')} initiated to ${method.label}.`);
  };

  const handleAddPayoutMethod = (e: React.FormEvent) => {
    e.preventDefault();
    setAddMethodError('');

    let created: PayoutMethod | null = null;

    if (newMethodKind === 'bank') {
      const cleanRouting = routingNumber.trim();
      const cleanAccount = accountNumber.replace(/\D/g, '');
      if (!bankHolderName.trim() || !bankName.trim()) {
        setAddMethodError('Enter the account holder and bank name.');
        return;
      }
      if (cleanRouting.length < 6) {
        setAddMethodError('Enter a valid IFSC or routing number (at least 6 characters).');
        return;
      }
      if (cleanAccount.length < 4) {
        setAddMethodError('Enter an account number (at least 4 digits).');
        return;
      }
      const last4 = cleanAccount.slice(-4);
      created = {
        id: `bank-${Date.now()}`,
        kind: 'bank',
        label: `${bankName.trim()} ${bankAccountType} (ACH ·••• ${last4})`,
        eta: '1–2 business days · Rs 0 fee',
        custom: true,
      };
    } else if (newMethodKind === 'card') {
      const cleanCard = cardNumber.replace(/\D/g, '');
      if (cleanCard.length < 12) {
        setAddMethodError('Enter a valid debit card number.');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
        setAddMethodError('Enter card expiry in MM/YY format.');
        return;
      }
      const last4 = cleanCard.slice(-4);
      created = {
        id: `card-${Date.now()}`,
        kind: 'card',
        label: `Instant Debit (${cardBrand} •••• ${last4})`,
        eta: 'Instant transfer · Rs 0 fee',
        custom: true,
      };
    } else {
      if (!walletHandle.trim()) {
        setAddMethodError(`Enter your ${walletProvider} payout email or handle.`);
        return;
      }
      created = {
        id: `wallet-${Date.now()}`,
        kind: 'wallet',
        label: `${walletProvider} (${walletHandle.trim()})`,
        eta: 'Same-day settlement',
        custom: true,
      };
    }

    setPayoutMethods((prev) => [created!, ...prev]);
    setPayoutMethodId(created.id);
    setWithdrawSuccess(`Added ${created.label} as your active payout method.`);
    setBankName('');
    setRoutingNumber('');
    setAccountNumber('');
    setCardNumber('');
    setCardExpiry('');
    setWalletHandle('');
    setShowAddPayoutModal(false);
  };

  const handleRemovePayoutMethod = (id: string) => {
    setPayoutMethods((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((m) => m.id !== id);
      if (payoutMethodId === id && next[0]) {
        setPayoutMethodId(next[0].id);
      }
      return next;
    });
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const text = messageDraft.trim();
    if (!text || !activeThread) return;
    const nextMsg: ClientMessageItem = {
      id: `cm-${Date.now()}`,
      sender: 'me',
      text,
      timestamp: 'Just now',
    };
    setThreads((prev) =>
      prev.map((t) =>
        t.clientId === activeThread.clientId ? {...t, messages: [...t.messages, nextMsg]} : t,
      ),
    );
    setMessageDraft('');
  };

  const toggleLike = (postId: string) => {
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? {...post, liked: !post.liked, likes: post.liked ? post.likes - 1 : post.likes + 1}
          : post,
      ),
    );
  };

  const toggleBookmark = (postId: string) => {
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId ? {...post, bookmarked: !post.bookmarked} : post,
      ),
    );
  };

  const handleAddComment = (postId: string) => {
    const text = commentDraft.trim();
    if (!text) return;
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? {
              ...post,
              comments: [
                ...post.comments,
                {
                  id: `mc-${Date.now()}`,
                  author: `${mentorName} (Mentor)`,
                  timeAgo: 'Just now',
                  text,
                },
              ],
            }
          : post,
      ),
    );
    setCommentDraft('');
  };

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newBody.trim()) return;

    if (composeType === 'insight') {
      const created: InsightPost = {
        id: `post-${Date.now()}`,
        expertId: 'exp-1',
        title: newTitle.trim(),
        excerpt: newBody.trim(),
        sector: newSector,
        publishedAt: 'Just now',
        timeLabel: 'Just now',
        readTime: '3 min read',
        likes: 1,
        liked: true,
        bookmarked: false,
        comments: [],
      };
      setPosts((prev) => [created, ...prev]);
      setActiveTab('feed');
    } else {
      const createdVideo: MentorDemoVideo = {
        id: `mvid-${Date.now()}`,
        title: newTitle.trim(),
        duration: newDuration.trim() || '08:30',
        views: 'New upload',
        summary: newBody.trim(),
        chapters: ['00:00 Overview', '03:15 Deep dive', '06:45 Action items'],
      };
      setVideos((prev) => [createdVideo, ...prev]);
      setProfileContentFilter('videos');
      setActiveTab('profile');
    }

    setNewTitle('');
    setNewBody('');
    setShowComposer(false);
  };

  const toggleSlot = (slot: string) => {
    setActiveSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot],
    );
  };

  const handleSaveMentorProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setProfileSaveError('');
    if (mentorName.trim().length < 2) {
      setProfileSaveError('Name must be at least 2 characters.');
      return;
    }

    setIsSavingProfile(true);
    try {
      if (pendingAvatarFile) {
        const updated = await uploadAvatar(pendingAvatarFile);
        setMentorPhoto(updated.avatarUrl ?? null);
        setPendingAvatarFile(null);
      }
      await updateProfile({
        name: mentorName.trim(),
        title: mentorTitle.trim() || null,
        company: mentorCompany.trim() || null,
        bio: mentorBio.trim() || null,
      });
      setShowEditProfile(false);
    } catch (error) {
      setProfileSaveError(
        error instanceof Error ? error.message : 'Could not save your profile.',
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  return (
    <div
      className={`min-h-[100dvh] bg-fixed flex flex-col transition-colors duration-200 ${
        isDark ? 'bg-lynqq-hero-dark text-white' : 'bg-lynqq-hero-light text-[#0A131A]'
      }`}
    >
      {/* Top Bar */}
      <header className="relative z-30 bg-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-13 md:h-15 flex items-center justify-between gap-4">
          {/* Zone 1: Brand + Mentor Badge */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onBackToWelcome}
              aria-label="Return to LYNQQ welcome screen"
              className="flex items-center whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] rounded-lg px-1 py-1"
            >
              <LynqqLogo className="h-5 sm:h-6 w-auto text-[#0A131A] dark:text-white" decorative />
            </button>
            <span className="px-2.5 py-0.5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-[10px] font-bold tracking-wider uppercase border border-[#0A131A]/20 dark:border-transparent">
              Mentor
            </span>
          </div>

          {/* Zone 2: Desktop Nav */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {(
              [
                {key: 'feed', label: 'Home'},
                {key: 'requests', label: `Requests & Chat${pendingCount ? ` (${pendingCount})` : ''}`},
                {key: 'earnings', label: 'Earnings'},
                {key: 'profile', label: 'Profile'},
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  activeTab === item.key
                    ? 'border-[#0070FF] dark:border-[#73EBFF] text-[#0A131A] dark:text-white font-semibold'
                    : 'border-transparent text-[#0A131A]/70 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Theme + Install + Desktop Publish */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className={`min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isDark
                  ? 'bg-white/12 text-white hover:bg-white/20'
                  : 'bg-white/90 border border-[#0A131A]/40 text-[#0A131A] hover:bg-white hover:border-[#0A131A]/70 shadow-xs'
              }`}
            >
              {isDark ? <Sun className="w-3.5 h-3.5" aria-hidden="true" /> : <Moon className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
            <PWAInstallButton />
            <button
              type="button"
              onClick={() => setShowComposer(true)}
              className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent px-4 py-2 min-h-[38px] text-xs font-semibold text-[#0A131A] hover:brightness-105 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Publish</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Log out"
              title="Log out"
              className={`min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                isDark
                  ? 'bg-white/10 text-white/90 hover:bg-rose-500/20 hover:text-rose-200'
                  : 'bg-white/90 border border-[#0A131A]/35 text-[#0A131A] hover:border-rose-500/60 hover:text-rose-600 shadow-xs'
              }`}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:pb-12">
        {/* TAB 1: MENTOR HOME */}
        {activeTab === 'feed' && (
          <div className="space-y-6">
            {/* Search Bar */}
            <div className="relative w-full">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search client requests, bookings, insights..."
                aria-label="Search client requests and insights"
                className="w-full min-h-[46px] pl-11 pr-10 rounded-full bg-white/85 dark:bg-[#0D1426]/80 backdrop-blur-md border border-[#0A131A]/35 dark:border-white/15 text-sm text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/55 dark:placeholder:text-white/55 shadow-xs dark:shadow-none focus:outline-none focus:border-[#0070FF] dark:focus:border-[#73EBFF]/75 transition-colors"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] rounded-full flex items-center justify-center text-slate-400 hover:text-[#0A131A] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Section 1: Incoming Client Requests Carousel */}
            <section aria-label="Incoming client requests">
              <div className="flex items-center justify-between gap-4 mb-3.5">
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                  Client requests
                </h1>
                <button
                  type="button"
                  onClick={() => setActiveTab('requests')}
                  className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline cursor-pointer whitespace-nowrap"
                >
                  See all
                </button>
              </div>

              <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory lg:grid lg:grid-cols-3 lg:overflow-visible">
                {filteredRequests.slice(0, 3).map((req) => (
                  <article
                    key={req.id}
                    className="w-[272px] sm:w-[290px] lg:w-auto shrink-0 snap-start rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-4 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none flex flex-col justify-between gap-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-10 h-10 rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-xs font-bold flex items-center justify-center shrink-0">
                            {req.clientInitials}
                          </span>
                          <div className="min-w-0">
                            <p className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate">
                              {req.clientName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {req.clientRole}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${
                            req.status === 'Pending'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                              : req.status === 'Confirmed'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                : 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {req.status}
                        </span>
                      </div>

                      <p className="mt-3 text-sm font-medium text-[#0A131A] dark:text-white leading-snug line-clamp-2">
                        {req.topic}
                      </p>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {req.slot} · {req.durationMinutes} min · Rs {req.fee}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      {req.status === 'Pending' ? (
                        <button
                          type="button"
                          onClick={() => handleUpdateRequestStatus(req.id, 'Confirmed')}
                          className="flex-1 min-h-[38px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/30 dark:border-transparent text-[#0A131A] text-xs font-semibold hover:brightness-105 cursor-pointer"
                        >
                          Accept
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setRequestsSubTab('bookings');
                            setActiveTab('requests');
                          }}
                          className="flex-1 min-h-[38px] rounded-full border border-[#0A131A]/30 dark:border-white/15 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] cursor-pointer"
                        >
                          View Details
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          openClientMessage(req.clientName, req.clientInitials, req.clientRole)
                        }
                        className="min-h-[38px] px-3.5 rounded-full border border-[#0A131A]/30 dark:border-white/15 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] cursor-pointer"
                      >
                        Message
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </section>

            {/* Section 2: Published Insights & Community + Desktop Right Rail */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-1">
              <section className="lg:col-span-8 space-y-5" aria-label="Published insights">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="font-display text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                    Published insights
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowComposer(true)}
                    className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline cursor-pointer"
                  >
                    + Share insight
                  </button>
                </div>

                {filteredPosts.map((post) => {
                  const author = expertMap.get(post.expertId);
                  if (!author) return null;
                  const isExpanded = expandedPostId === post.id;

                  return (
                    <article
                      key={post.id}
                      className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-4 sm:p-6 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/10">
                            <ExpertPortrait variant={author.portraitVariant} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate">
                                {post.expertId === 'exp-1' ? mentorName : author.name}
                              </span>
                              <BadgeCheck className="w-4 h-4 text-[#0070FF] shrink-0" aria-hidden="true" />
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {post.expertId === 'exp-1' ? mentorRole : `${author.role} at ${author.company}`}
                            </p>
                          </div>
                        </div>

                        <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0 pt-0.5">
                          {post.timeLabel}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                          {post.title}
                        </h3>
                        <p className="mt-1.5 text-sm text-[#0A131A]/85 dark:text-slate-200 leading-relaxed">
                          {post.excerpt}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleLike(post.id)}
                            className={`min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              post.liked
                                ? 'bg-[#0070FF]/15 text-[#0070FF] dark:text-[#66B2FF]'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Heart className={`w-4 h-4 ${post.liked ? 'fill-current' : ''}`} aria-hidden="true" />
                            <span>{post.likes}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedPostId(isExpanded ? null : post.id)}
                            className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 tabular-nums transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" aria-hidden="true" />
                            <span>{post.comments.length}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleBookmark(post.id)}
                          aria-label={post.bookmarked ? 'Remove bookmark' : 'Save post'}
                          className={`min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            post.bookmarked
                              ? 'text-[#0070FF] dark:text-[#66B2FF] bg-[#0070FF]/15'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Bookmark className={`w-4 h-4 ${post.bookmarked ? 'fill-current' : ''}`} />
                        </button>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 space-y-3">
                          {post.comments.map((comment) => (
                            <div key={comment.id} className="rounded-2xl bg-slate-50 dark:bg-slate-900/90 px-4 py-3 text-sm">
                              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                <span className="font-semibold text-[#0A131A] dark:text-white">{comment.author}</span>
                                <span aria-hidden="true">·</span>
                                <span>{comment.timeAgo}</span>
                              </div>
                              <p className="mt-1 text-slate-700 dark:text-slate-300">{comment.text}</p>
                            </div>
                          ))}
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder="Reply as mentor..."
                              className="flex-1 min-h-[42px] px-4 rounded-full border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF]"
                            />
                            <button
                              type="button"
                              onClick={() => handleAddComment(post.id)}
                              className="min-h-[42px] px-4 rounded-full bg-[#0A131A] dark:bg-white text-white dark:text-[#0A131A] text-xs font-semibold hover:opacity-90 cursor-pointer"
                            >
                              Reply
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </section>

              {/* Desktop Right Rail */}
              <aside className="hidden lg:block lg:col-span-4 space-y-5">
                <div className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-6 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                      Advisor Status
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAvailabilityModal(true)}
                      className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline cursor-pointer"
                    >
                      Configure
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl border border-[#0A131A]/15 dark:border-slate-800 bg-white dark:bg-[#0C1222] p-3.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Pending</p>
                      <p className="mt-1 font-display text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                        {pendingCount}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-[#0A131A]/15 dark:border-slate-800 bg-white dark:bg-[#0C1222] p-3.5">
                      <p className="text-xs text-slate-500 dark:text-slate-400">Confirmed</p>
                      <p className="mt-1 font-display text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                        {confirmedCount}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAvailableNow((prev) => !prev)}
                    className={`w-full min-h-[42px] px-4 rounded-2xl border text-xs font-semibold flex items-center justify-between cursor-pointer ${
                      availableNow
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-[#0A131A]/20 dark:border-white/15 bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <span>{availableNow ? 'Accepting 1-on-1 Bookings' : 'Bookings Paused'}</span>
                    <span className="tabular-nums">Rs {hourlyRate}/hr</span>
                  </button>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* TAB 2: COMBINED CLIENT REQUESTS & MESSAGES */}
        {activeTab === 'requests' && (
          <div className="space-y-6">
            {/* Sub-navigation switcher: Booking Requests | Client Messages */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
              <div className="inline-flex p-1 rounded-full bg-white/85 dark:bg-[#0D1426]/85 border border-[#0A131A]/20 dark:border-white/12 self-start">
                <button
                  type="button"
                  onClick={() => setRequestsSubTab('bookings')}
                  className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    requestsSubTab === 'bookings'
                      ? 'bg-lynqq-cta-gradient text-[#0A131A] shadow-xs'
                      : 'text-[#0A131A]/70 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white'
                  }`}
                >
                  Booking Requests {pendingCount > 0 ? `(${pendingCount})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setRequestsSubTab('messages')}
                  className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                    requestsSubTab === 'messages'
                      ? 'bg-lynqq-cta-gradient text-[#0A131A] shadow-xs'
                      : 'text-[#0A131A]/70 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white'
                  }`}
                >
                  Messages ({threads.length})
                </button>
              </div>

              {requestsSubTab === 'bookings' && (
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-[#0A131A]/50 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search clients or topics"
                    className="w-full min-h-[42px] pl-10 pr-4 rounded-full border border-[#0A131A]/35 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF]"
                  />
                </div>
              )}
            </div>

            {requestsSubTab === 'bookings' ? (
              <div className="space-y-5">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                  {(['All', 'Pending', 'Confirmed', 'Completed'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setRequestStatusFilter(status)}
                      className={`px-3.5 py-2 min-h-[38px] rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        requestStatusFilter === status
                          ? 'bg-[#0070FF] text-white border border-[#0070FF]'
                          : 'bg-white dark:bg-slate-900 border border-[#0A131A]/25 dark:border-slate-800 text-[#0A131A] dark:text-slate-300 hover:border-[#0A131A]/60 dark:hover:text-white dark:hover:bg-slate-800'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>

                <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="Client booking requests">
                  {filteredRequests.map((req) => (
                    <article
                      key={req.id}
                      className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-6 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none flex flex-col justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-11 h-11 rounded-2xl bg-lynqq-cta-gradient text-[#0A131A] font-display text-xs font-bold flex items-center justify-center shrink-0">
                              {req.clientInitials}
                            </span>
                            <div className="min-w-0">
                              <h2 className="font-display text-base font-bold text-[#0A131A] dark:text-white truncate">
                                {req.clientName}
                              </h2>
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {req.clientRole}
                              </p>
                            </div>
                          </div>
                          <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white tabular-nums">
                            Rs {req.fee}
                          </span>
                        </div>

                        <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <Clock className="w-3.5 h-3.5 text-[#0070FF] dark:text-[#66B2FF]" aria-hidden="true" />
                          <span>
                            {req.slot} · {req.durationMinutes} min · {req.status}
                          </span>
                        </div>

                        <p className="mt-2.5 text-sm text-[#0A131A] dark:text-slate-200 leading-relaxed">
                          {req.topic}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                        {req.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleUpdateRequestStatus(req.id, 'Confirmed')}
                              className="flex-1 min-h-[42px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-xs font-semibold hover:brightness-105 cursor-pointer"
                            >
                              Accept Booking
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeclineRequest(req.id)}
                              className="min-h-[42px] px-4 rounded-full border border-[#0A131A]/35 dark:border-slate-700 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                            >
                              Decline
                            </button>
                          </>
                        )}
                        {req.status === 'Confirmed' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateRequestStatus(req.id, 'Completed')}
                            className="flex-1 min-h-[42px] rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/20 cursor-pointer"
                          >
                            Mark Completed
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            openClientMessage(req.clientName, req.clientInitials, req.clientRole)
                          }
                          className="min-h-[42px] px-4 rounded-full border border-[#0A131A]/40 dark:border-slate-700 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] transition-colors cursor-pointer"
                        >
                          Message
                        </button>
                      </div>
                    </article>
                  ))}
                </section>
              </div>
            ) : (
              <section
                className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-3 sm:p-4 space-y-1.5"
                aria-label="Client Inbox"
              >
                <div className="flex items-center justify-between px-3 py-2">
                  <h2 className="font-display text-sm font-bold text-[#0A131A] dark:text-white">
                    Client Inbox
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {threads.length} {threads.length === 1 ? 'conversation' : 'conversations'}
                  </span>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                  {threads.map((thread) => {
                    const lastMessage = thread.messages[thread.messages.length - 1];
                    const linkedReq = requests.find(
                      (r) => r.clientName.toLowerCase() === thread.clientName.toLowerCase(),
                    );
                    return (
                      <button
                        key={thread.clientId}
                        type="button"
                        onClick={() => {
                          if (activeClientId !== thread.clientId) {
                            setMessageDraft('');
                          }
                          setActiveClientId(thread.clientId);
                          setShowChatOverlay(true);
                        }}
                        className="w-full min-h-[68px] px-3 py-3 rounded-2xl flex items-center gap-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer"
                      >
                        <span className="w-11 h-11 rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-xs font-bold flex items-center justify-center shrink-0">
                          {thread.clientInitials}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                              {thread.clientName}
                            </p>
                            {lastMessage && (
                              <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                                {lastMessage.timestamp}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            {lastMessage ? lastMessage.text : thread.clientRole}
                          </p>
                          {linkedReq && (
                            <p className="mt-1 text-[11px] font-medium text-[#0070FF] dark:text-[#66B2FF] truncate tabular-nums">
                              {linkedReq.status} · {linkedReq.slot} (Rs {linkedReq.fee})
                            </p>
                          )}
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* TAB 3: MENTOR WALLET (Split-notched card + 4 action tiles + transactions) */}
        {activeTab === 'earnings' && (() => {
          const visibleTransactions = showAllTransactions
            ? payoutHistory
            : payoutHistory.slice(0, 4);

          return (
            <section className="max-w-md mx-auto space-y-5" aria-label="Mentor wallet and earnings">
              {/* Split-Notched Pastel Gradient Balance Card */}
              <div className="relative aspect-[1.68/1] w-full select-none">
                <svg
                  viewBox="0 0 360 214"
                  className="absolute inset-0 w-full h-full drop-shadow-[0_14px_30px_rgba(10,19,26,0.18)] dark:drop-shadow-[0_14px_32px_rgba(0,0,0,0.5)]"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="walletNotchedGradient" x1="0%" y1="90%" x2="100%" y2="10%">
                      <stop offset="0%" stopColor="#F5FA8C" />
                      <stop offset="48%" stopColor="#92F4DF" />
                      <stop offset="100%" stopColor="#A6AEFF" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 28 2 L 204 2 C 218 2, 223 20, 228 20 C 233 20, 238 2, 252 2 L 332 2 A 26 26 0 0 1 358 28 L 358 186 A 26 26 0 0 1 332 212 L 252 212 C 238 212, 233 194, 228 194 C 223 194, 218 212, 204 212 L 28 212 A 26 26 0 0 1 2 186 L 2 28 A 26 26 0 0 1 28 2 Z"
                    fill="url(#walletNotchedGradient)"
                    stroke={isDark ? 'rgba(255,255,255,0.2)' : 'rgba(10,19,26,0.16)'}
                    strokeWidth="1.25"
                  />
                </svg>

                <div className="relative z-10 h-full flex">
                  {/* Left Section: Chip + Balance */}
                  <div className="w-[63%] flex flex-col justify-between p-5 sm:p-6">
                    {/* EMV Chip SVG */}
                    <svg viewBox="0 0 44 32" className="w-10 h-7.5" aria-hidden="true">
                      <rect
                        x="0.5"
                        y="0.5"
                        width="43"
                        height="31"
                        rx="6"
                        fill="#E5E9EC"
                        fillOpacity="0.9"
                        stroke="#0A131A"
                        strokeOpacity="0.35"
                      />
                      <path
                        d="M15 1 V31 M29 1 V31 M1 11 H15 M29 11 H43 M1 21 H15 M29 21 H43 M15 16 H29"
                        stroke="#0A131A"
                        strokeOpacity="0.32"
                        strokeWidth="1"
                        fill="none"
                      />
                    </svg>

                    <div>
                      <p className="text-xs font-medium text-[#0A131A]/75">
                        Your balance
                      </p>
                      <p className="mt-0.5 font-display text-2xl sm:text-[2rem] font-bold tracking-[-0.03em] text-[#0A131A] tabular-nums leading-none">
                        Rs {availableBalance.toLocaleString('en-US')}
                      </p>
                    </div>
                  </div>

                  {/* Right Section: Network + Masked Payout Ending */}
                  <button
                    type="button"
                    onClick={() => setShowAccountsScreen(true)}
                    aria-label="Switch payout method"
                    className="w-[37%] flex flex-col justify-between items-end p-5 sm:p-6 text-right cursor-pointer"
                  >
                    <span className="font-display text-xs sm:text-sm font-extrabold italic tracking-tight text-[#0A131A] whitespace-nowrap">
                      LYNQQ Wallet
                    </span>
                    <span className="font-display text-xs sm:text-sm font-semibold text-[#0A131A]/85 tracking-tight max-w-full truncate">
                      {mentorName}
                    </span>
                  </button>
                </div>
              </div>

              {/* 3 Rounded-Square Quick Action Tiles */}
              <div>
                <div className="grid grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setWithdrawSuccess('');
                      setShowWithdrawScreen(true);
                    }}
                    aria-label="Withdraw funds"
                    className="h-[66px] sm:h-[72px] rounded-[22px] bg-white text-[#0A131A] border border-[#0A131A]/15 shadow-[0_6px_18px_rgba(10,19,26,0.08)] flex items-center justify-center hover:scale-[1.02] active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    <ArrowUpRight className="w-6 h-6 stroke-[2]" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowEarningsScreen(true)}
                    aria-label="View earnings breakdown"
                    className="h-[66px] sm:h-[72px] rounded-[22px] border flex items-center justify-center transition-all cursor-pointer bg-[#0A131A]/90 dark:bg-white/[0.08] border-[#0A131A]/20 dark:border-white/[0.12] text-white hover:bg-[#0A131A] dark:hover:bg-white/[0.14]"
                  >
                    <ArrowDownToLine className="w-5 h-5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowAccountsScreen(true)}
                    aria-label="Manage bank accounts and payout methods"
                    className="h-[66px] sm:h-[72px] rounded-[22px] border flex items-center justify-center transition-all cursor-pointer bg-[#0A131A]/90 dark:bg-white/[0.08] border-[#0A131A]/20 dark:border-white/[0.12] text-white hover:bg-[#0A131A] dark:hover:bg-white/[0.14]"
                  >
                    <CreditCard className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5 mt-1.5 text-center text-[11px] font-medium text-[#0A131A]/70 dark:text-white/60">
                  <span>Withdraw</span>
                  <span>Earnings</span>
                  <span>Accounts</span>
                </div>
              </div>

              {withdrawSuccess && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-2 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                >
                  <span>{withdrawSuccess}</span>
                  <button
                    type="button"
                    onClick={() => setWithdrawSuccess('')}
                    aria-label="Dismiss notification"
                    className="p-0.5 hover:opacity-75 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}


              {/* Transactions List */}
              <div className="pt-1 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0A131A] dark:text-white">
                    Transactions
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowAllTransactions((prev) => !prev)}
                    className="text-xs font-semibold text-[#0070FF] dark:text-[#E8F87A] hover:underline cursor-pointer"
                  >
                    {showAllTransactions ? 'Show less' : 'View all'}
                  </button>
                </div>

                <div className="space-y-3">
                  {visibleTransactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="flex items-center justify-between gap-3 py-1"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="w-11 h-11 rounded-full bg-white/85 dark:bg-white/[0.08] border border-[#0A131A]/15 dark:border-white/[0.1] text-[#0A131A] dark:text-white flex items-center justify-center shrink-0">
                          {tx.type === 'session' ? (
                            <ArrowDownLeft className="w-4.5 h-4.5" aria-hidden="true" />
                          ) : (
                            <Building2 className="w-4.5 h-4.5" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                            {tx.title}
                          </p>
                          <p className="text-xs text-[#0A131A]/55 dark:text-slate-400 truncate">
                            {tx.date}
                          </p>
                        </div>
                      </div>

                      <span className="px-2.5 py-1 rounded-full bg-white/80 dark:bg-white/[0.08] border border-[#0A131A]/12 dark:border-white/[0.1] text-[11px] font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1.5 shrink-0 tabular-nums">
                        <span>{tx.status}</span>
                        <span
                          className={`w-2 h-2 rounded-full ${
                            tx.status === 'Settled' || tx.status === 'Completed'
                              ? 'bg-[#A6F750]'
                              : 'bg-amber-400'
                          }`}
                        />
                      </span>

                      <p
                        className={`font-display text-sm font-bold tabular-nums text-right shrink-0 min-w-[82px] ${
                          tx.type === 'session'
                            ? 'text-emerald-600 dark:text-[#92F4DF]'
                            : 'text-[#0A131A] dark:text-white'
                        }`}
                      >
                        {tx.type === 'session' ? '+' : '-'}Rs {tx.amount.toFixed(2)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          );
        })()}

        {/* TAB 4: MENTOR PROFILE (Mirrors Profile layout cleanly for Mentor role) */}
        {activeTab === 'profile' && (
          <section className="max-w-lg mx-auto space-y-5" aria-label="Mentor profile">
            {/* Hero Portrait Card + Overlapping Availability Pill */}
            <div className="relative pb-6">
              <div className="relative aspect-[1.06/1] w-full rounded-[28px] overflow-hidden border border-[#0A131A]/20 dark:border-white/15 bg-white/90 dark:bg-[#0A1020] shadow-[0_12px_32px_rgba(10,19,26,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
                {mentorPhoto ? (
                  <img
                    src={mentorPhoto}
                    alt={mentorName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-lynqq-cta-gradient flex items-center justify-center">
                    <span className="font-display text-5xl font-bold text-[#0A131A]">
                      {mentorInitials}
                    </span>
                  </div>
                )}

                <span className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full bg-[#0A131A]/65 backdrop-blur-md text-white text-[11px] font-semibold inline-flex items-center gap-1">
                  <BadgeCheck className="w-3.5 h-3.5 text-[#73EBFF]" aria-hidden="true" />
                  <span>Verified Mentor</span>
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setProfileSaveError('');
                    setShowEditProfile(true);
                  }}
                  aria-label="Edit mentor profile"
                  title="Edit mentor profile"
                  className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full bg-white/85 dark:bg-[#0A1020]/75 backdrop-blur-md border border-[#0A131A]/20 dark:border-white/20 text-[#0A131A] dark:text-white flex items-center justify-center hover:scale-105 transition-transform cursor-pointer shadow-xs"
                >
                  <Pencil className="w-4 h-4" aria-hidden="true" />
                </button>

                <div className="absolute inset-x-4 bottom-8 flex justify-center pointer-events-none">
                  <div className="max-w-full px-7 py-2 rounded-full bg-[#0A131A]/52 backdrop-blur-md border border-white/18 shadow-sm">
                    <h1 className="font-display text-2xl sm:text-[1.7rem] font-medium tracking-[-0.02em] text-white text-center truncate">
                      {mentorName}
                    </h1>
                  </div>
                </div>
              </div>

              {/* Centered Floating Availability & Rate Pill */}
              <div className="absolute left-1/2 -translate-x-1/2 bottom-0 z-10">
                <button
                  type="button"
                  onClick={() => setShowAvailabilityModal(true)}
                  className="min-h-[44px] pl-1.5 pr-5 py-1.5 rounded-full bg-white dark:bg-[#0E162B] border border-[#0A131A]/20 dark:border-white/18 shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] inline-flex items-center gap-2.5 text-xs font-semibold text-[#0A131A] dark:text-white hover:scale-[1.02] active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
                  </span>
                  <span>
                    Availability · {hourlyRate > 0 ? `Rs ${hourlyRate}/hr` : 'Set your rate'}
                  </span>
                </button>
              </div>
            </div>

            {/* Advisory identity from the approved application */}
            <div className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-5 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {mentorApplication?.sector && (
                  <span className="inline-flex items-center rounded-full bg-[#0070FF]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#0070FF] dark:text-[#73EBFF]">
                    {mentorApplication.sector}
                  </span>
                )}
                {mentorApplication?.experienceYears && (
                  <span className="inline-flex items-center rounded-full bg-[#0A131A]/[0.06] dark:bg-white/[0.08] px-2.5 py-0.5 text-[11px] font-semibold text-[#0A131A] dark:text-white">
                    {mentorApplication.experienceYears}
                  </span>
                )}
                {mentorApplication?.status === 'Approved' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                    <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                    Approved mentor
                  </span>
                )}
              </div>

              <p className="text-sm font-semibold text-[#0A131A] dark:text-white">
                {mentorRole}
              </p>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {mentorBio || 'Add a short advisory bio from Edit profile.'}
              </p>

              {mentorApplication && mentorApplication.expertise.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {mentorApplication.expertise.map((item) => (
                    <span
                      key={item}
                      className="rounded-full border border-[#0A131A]/15 dark:border-white/[0.12] px-2.5 py-1 text-[11px] font-medium text-[#0A131A]/80 dark:text-white/80"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}

              {mentorApplication && mentorApplication.availabilitySlots.length > 0 && (
                <p className="inline-flex items-start gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Available: {mentorApplication.availabilitySlots.join(' · ')}</span>
                </p>
              )}

              {mentorApplication?.portfolioUrl && (
                <a
                  href={mentorApplication.portfolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  View portfolio
                </a>
              )}

              {mentorApplicationError && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-300">
                  {mentorApplicationError}
                </p>
              )}
            </div>

            {/* 3-Column Mentor Metrics Row */}
            <div className="grid grid-cols-3 divide-x divide-[#0A131A]/15 dark:divide-white/15 pt-2 pb-1 text-center">
              <button
                type="button"
                onClick={() => setActiveTab('requests')}
                className="px-2 py-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {sessionCount}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Sessions</p>
              </button>

              <div className="px-2 py-1">
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {mentorApplication ? 'New' : '—'}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Rating</p>
              </div>

              <button
                type="button"
                onClick={() => setShowAvailabilityModal(true)}
                className="px-2 py-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {hourlyRate > 0 ? `Rs ${hourlyRate}` : '—'}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Hourly Rate</p>
              </button>
            </div>

            {/* Content Type Dropdown + 2-Col Mentor Content Grid */}
            <div className="space-y-3.5 pt-1">
              <div className="flex items-center justify-between gap-3 relative">
                <h2 className="font-display text-lg text-[#0A131A] dark:text-white">
                  {profileContentFilter === 'all' && (
                    <>
                      <span className="font-bold">Top</span>{' '}
                      <span className="font-normal">Content</span>
                    </>
                  )}
                  {profileContentFilter === 'insights' && (
                    <>
                      <span className="font-bold">Insights</span>{' '}
                      <span className="font-normal">&amp; Posts</span>
                    </>
                  )}
                  {profileContentFilter === 'videos' && (
                    <>
                      <span className="font-bold">Demo</span>{' '}
                      <span className="font-normal">Videos</span>
                    </>
                  )}
                </h2>

                <div className="relative">
                  {contentDropdownOpen && (
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setContentDropdownOpen(false)}
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => setContentDropdownOpen((prev) => !prev)}
                    aria-haspopup="listbox"
                    aria-expanded={contentDropdownOpen}
                    className="relative z-30 min-h-[38px] px-3.5 rounded-full bg-white/90 dark:bg-[#0D1426]/90 backdrop-blur-md border border-[#0A131A]/25 dark:border-white/15 text-xs font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1.5 hover:border-[#0070FF] dark:hover:border-[#73EBFF]/60 shadow-xs transition-colors cursor-pointer"
                  >
                    <span>
                      {profileContentFilter === 'all'
                        ? 'All Content'
                        : profileContentFilter === 'insights'
                          ? 'Insights & Posts'
                          : 'Demo Videos'}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        contentDropdownOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {contentDropdownOpen && (
                    <div
                      role="listbox"
                      aria-label="Filter mentor content"
                      className="absolute right-0 mt-2 w-48 rounded-2xl bg-white dark:bg-[#0D1426] border border-[#0A131A]/20 dark:border-white/15 shadow-xl p-1.5 z-30 space-y-0.5"
                    >
                      {(
                        [
                          {key: 'all', label: 'All Content'},
                          {key: 'insights', label: 'Insights & Posts'},
                          {key: 'videos', label: 'Demo Videos'},
                        ] as const
                      ).map((option) => {
                        const isSelected = profileContentFilter === option.key;
                        return (
                          <button
                            key={option.key}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setProfileContentFilter(option.key);
                              setContentDropdownOpen(false);
                            }}
                            className={`w-full min-h-[38px] px-3 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-lynqq-cta-gradient text-[#0A131A]'
                                : 'text-[#0A131A] dark:text-white/85 hover:bg-slate-100 dark:hover:bg-white/[0.08]'
                            }`}
                          >
                            <span>{option.label}</span>
                            {isSelected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {(profileContentFilter === 'all' || profileContentFilter === 'videos') &&
                  videos.map((video) => (
                    <button
                      key={video.id}
                      type="button"
                      onClick={() => {
                        setIsDemoPlaying(true);
                        setActiveDemoVideo(video);
                      }}
                      className="relative aspect-[3/4] rounded-[24px] overflow-hidden border border-[#0A131A]/20 dark:border-white/[0.14] shadow-[0_6px_22px_rgba(10,19,26,0.1)] dark:shadow-none text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                    >
                      <ExpertPortrait
                        variant="elena"
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-[#030408]/92 via-[#030408]/25 to-transparent"
                        aria-hidden="true"
                      />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#0A1020]/80 backdrop-blur-md text-[10px] font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1 tabular-nums">
                        <Video className="w-3 h-3 text-[#0070FF] dark:text-[#73EBFF]" aria-hidden="true" />
                        {video.duration}
                      </span>
                      <div className="absolute inset-x-3 bottom-3 flex flex-col items-center text-center gap-2.5">
                        <p className="font-display text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                          {video.title}
                        </p>
                        <span className="w-9 h-9 rounded-full bg-white/95 text-[#0A131A] flex items-center justify-center shadow-md group-hover:scale-110 transition-transform">
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  ))}

                {(profileContentFilter === 'all' || profileContentFilter === 'insights') &&
                  posts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveInsightModal(item)}
                      className="relative aspect-[3/4] rounded-[24px] overflow-hidden border border-[#0A131A]/20 dark:border-white/[0.14] shadow-[0_6px_22px_rgba(10,19,26,0.1)] dark:shadow-none text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                    >
                      <ExpertPortrait
                        variant={expertMap.get(item.expertId)?.portraitVariant || 'elena'}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <div
                        className="absolute inset-0 bg-gradient-to-t from-[#030408]/92 via-[#030408]/25 to-transparent"
                        aria-hidden="true"
                      />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-white/90 dark:bg-[#0A1020]/80 backdrop-blur-md text-[10px] font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1">
                        <FileText className="w-3 h-3 text-[#0070FF] dark:text-[#73EBFF]" aria-hidden="true" />
                        {item.readTime}
                      </span>
                      <div className="absolute inset-x-3 bottom-3 flex flex-col items-center text-center gap-2.5">
                        <p className="font-display text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                          {item.title}
                        </p>
                        <span className="px-3 py-1 rounded-full bg-white/95 text-[#0A131A] text-[10px] font-semibold shadow-md group-hover:scale-105 transition-transform">
                          Read Insight
                        </span>
                      </div>
                    </button>
                  ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#0A131A]/10 dark:border-white/10">
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] px-4 rounded-full border border-rose-500/35 bg-white/70 dark:bg-[#0A1020]/70 text-xs sm:text-sm font-semibold text-rose-600 dark:text-rose-300 inline-flex items-center justify-center gap-2 hover:bg-rose-500/10 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" />
                <span>Log out</span>
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Mobile Floating Rounded Glass Bottom Navigation Card */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pointer-events-none">
        <nav
          aria-label="Mentor mobile navigation"
          className="pointer-events-auto max-w-md mx-auto rounded-[28px] bg-transparent dark:bg-[#080E1E]/72 backdrop-blur-xl backdrop-saturate-150 border-0 px-2 py-1.5"
        >
          <div className="grid grid-cols-5 h-12 items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('feed')}
              aria-label="Home"
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${
                activeTab === 'feed'
                  ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                  : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
              }`}
            >
              <Home className={`w-5 h-5 ${activeTab === 'feed' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              aria-label="Client requests and messages"
              className={`relative flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${
                activeTab === 'requests'
                  ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                  : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
              }`}
            >
              <Users className={`w-5 h-5 ${activeTab === 'requests' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
              {pendingCount > 0 && (
                <span className="absolute top-2.5 right-[28%] w-2 h-2 rounded-full bg-[#0070FF]" />
              )}
            </button>

            <div className="flex items-center justify-center">
              <button
                type="button"
                onClick={() => setShowComposer(true)}
                aria-label="Publish insight or demo video"
                className={`w-11 h-11 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all cursor-pointer ${
                  isDark
                    ? 'shadow-[0_4px_18px_rgba(115,235,255,0.34)]'
                    : 'border border-[#0A131A]/35 shadow-[0_4px_14px_rgba(10,19,26,0.16)]'
                }`}
              >
                <SquarePen className="w-4.5 h-4.5 stroke-[2.2]" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('earnings')}
              aria-label="Earnings and withdrawals"
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${
                activeTab === 'earnings'
                  ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                  : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
              }`}
            >
              <Wallet className={`w-5 h-5 ${activeTab === 'earnings' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              aria-label="Profile"
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                  : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
              }`}
            >
              <User className={`w-5 h-5 ${activeTab === 'profile' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </div>

      {/* Publish Insight or Demo Video Modal */}
      {showComposer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/55 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mentor-composer-title"
        >
          <form
            onSubmit={handlePublish}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="mentor-composer-title" className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                Publish as Mentor
              </h2>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close composer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {(['insight', 'video'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setComposeType(mode)}
                  className={`min-h-[42px] rounded-2xl border text-xs font-semibold transition-colors cursor-pointer ${
                    composeType === mode
                      ? 'bg-lynqq-cta-gradient border-[#0A131A]/25 text-[#0A131A]'
                      : 'border-[#0A131A]/20 dark:border-slate-700 text-[#0A131A] dark:text-white'
                  }`}
                >
                  {mode === 'insight' ? 'Insight / Post' : 'Demo Consulting Video'}
                </button>
              ))}
            </div>

            {composeType === 'insight' ? (
              <div>
                <label htmlFor="mentor-sector" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Sector
                </label>
                <select
                  id="mentor-sector"
                  value={newSector}
                  onChange={(e) => setNewSector(e.target.value as Sector)}
                  className="w-full min-h-[44px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 text-sm bg-white dark:bg-slate-900 text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                >
                  <option value="Product & AI">Product &amp; AI</option>
                  <option value="Venture">Venture</option>
                  <option value="Design">Design</option>
                  <option value="Growth">Growth</option>
                </select>
              </div>
            ) : (
              <div>
                <label htmlFor="video-duration" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  Video Duration
                </label>
                <input
                  id="video-duration"
                  type="text"
                  value={newDuration}
                  onChange={(e) => setNewDuration(e.target.value)}
                  placeholder="e.g., 10:15"
                  className="w-full min-h-[44px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                />
              </div>
            )}

            <div>
              <label htmlFor="mentor-post-title" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Title
              </label>
              <input
                id="mentor-post-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder={
                  composeType === 'insight'
                    ? 'e.g., How to price your B2B AI workflow'
                    : 'e.g., Live Pricing Tier Audit Breakdown'
                }
                className="w-full min-h-[44px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
              />
            </div>

            <div>
              <label htmlFor="mentor-post-body" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {composeType === 'insight' ? 'Insight takeaway' : 'Video summary'}
              </label>
              <textarea
                id="mentor-post-body"
                required
                rows={4}
                value={newBody}
                onChange={(e) => setNewBody(e.target.value)}
                placeholder="Share clear frameworks or what clients learn in this session..."
                className="w-full p-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5 pb-safe sm:pb-0">
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="min-h-[44px] px-5 rounded-full border border-[#0A131A]/35 dark:border-slate-700 text-sm font-medium text-[#0A131A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-6 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
              >
                Publish
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Availability & Rate Settings Modal */}
      {showAvailabilityModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="availability-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="availability-title" className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                  Availability &amp; Hourly Rate
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Control when clients can book 1-on-1 consultations
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAvailabilityModal(false)}
                aria-label="Close availability settings"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label htmlFor="mentor-rate-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Hourly Rate (Rs)
              </label>
              <input
                id="mentor-rate-input"
                type="number"
                min={50}
                max={2000}
                step={10}
                value={hourlyRate}
                onChange={(e) => setHourlyRate(Number(e.target.value) || 0)}
                className="w-full min-h-[44px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-[#0A131A] dark:text-white tabular-nums focus:outline-none focus:border-[#0070FF]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Open Booking Slots
              </span>
              <div className="space-y-2">
                {ALL_SLOTS.map((slot) => {
                  const enabled = activeSlots.includes(slot);
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => toggleSlot(slot)}
                      className={`w-full min-h-[42px] px-4 rounded-2xl border text-left text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer ${
                        enabled
                          ? 'border-[#0070FF] bg-[#0070FF]/12 text-[#0070FF] dark:text-[#66B2FF]'
                          : 'border-[#0A131A]/20 dark:border-slate-700 text-[#0A131A] dark:text-slate-300'
                      }`}
                    >
                      <span>{slot}</span>
                      {enabled && <Check className="w-4 h-4" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAvailabilityModal(false)}
              className="w-full min-h-[46px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
            >
              Save Availability
            </button>
          </div>
        </div>
      )}

      {/* Edit Mentor Profile Modal */}
      {showEditProfile && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-mentor-title"
        >
          <form
            onSubmit={handleSaveMentorProfile}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="edit-mentor-title" className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                Edit Mentor Profile
              </h2>
              <button
                type="button"
                onClick={() => setShowEditProfile(false)}
                aria-label="Close edit mentor profile"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/15 shrink-0">
                {mentorPhoto ? (
                  <img src={mentorPhoto} alt={mentorName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full bg-lynqq-cta-gradient flex items-center justify-center">
                    <span className="font-display text-lg font-bold text-[#0A131A]">
                      {mentorInitials}
                    </span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPendingAvatarFile(file);
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setMentorPhoto(reader.result);
                      }
                    };
                    reader.readAsDataURL(file);
                  }}
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="min-h-[38px] px-4 rounded-full border border-[#0A131A]/35 dark:border-slate-700 text-xs font-semibold text-[#0A131A] dark:text-white inline-flex items-center gap-1.5 hover:border-[#0070FF] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Change Photo</span>
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="mentor-name-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                id="mentor-name-input"
                type="text"
                required
                value={mentorName}
                onChange={(e) => setMentorName(e.target.value)}
                className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mentor-title-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Position
                </label>
                <input
                  id="mentor-title-input"
                  type="text"
                  value={mentorTitle}
                  onChange={(e) => setMentorTitle(e.target.value)}
                  placeholder="Product Advisor"
                  className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                />
              </div>
              <div>
                <label htmlFor="mentor-company-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Company
                </label>
                <input
                  id="mentor-company-input"
                  type="text"
                  value={mentorCompany}
                  onChange={(e) => setMentorCompany(e.target.value)}
                  placeholder="Stripe"
                  className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="mentor-bio-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Advisory Bio
              </label>
              <textarea
                id="mentor-bio-input"
                rows={3}
                value={mentorBio}
                onChange={(e) => setMentorBio(e.target.value)}
                className="w-full p-3.5 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
              />
            </div>

            {profileSaveError && (
              <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-300">
                {profileSaveError}
              </p>
            )}

            <div className="flex items-center justify-between gap-2.5 pt-1 pb-safe sm:pb-0">
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[44px] px-4 rounded-full border border-[#0A131A]/30 dark:border-slate-700 text-xs font-semibold text-[#0A131A] dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="min-h-[44px] px-6 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSavingProfile ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Insight Detail Modal */}
      {activeInsightModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mentor-insight-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold text-[#0070FF] dark:text-[#66B2FF]">
                  {activeInsightModal.sector} · {activeInsightModal.readTime}
                </span>
                <h2 id="mentor-insight-title" className="mt-1 font-display text-lg font-bold text-[#0A131A] dark:text-white">
                  {activeInsightModal.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveInsightModal(null)}
                aria-label="Close insight"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeInsightModal.excerpt}
            </p>
          </div>
        </div>
      )}

      {/* Demo Video Player Modal */}
      {activeDemoVideo && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/65 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mentor-demo-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold text-[#0070FF] dark:text-[#66B2FF] tabular-nums">
                  Demo Consultation · {activeDemoVideo.duration} · {activeDemoVideo.views}
                </span>
                <h2 id="mentor-demo-title" className="mt-1 font-display text-lg font-bold text-[#0A131A] dark:text-white">
                  {activeDemoVideo.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveDemoVideo(null)}
                aria-label="Close demo video"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative aspect-video rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/12 bg-[#060C1D]">
              <ExpertPortrait variant="elena" className="w-full h-full object-cover opacity-85" />
              <div className="absolute inset-0 bg-gradient-to-t from-[#030408]/85 via-transparent to-[#030408]/25 flex flex-col justify-between p-3.5">
                <div className="flex items-center justify-between text-[11px] text-white/90">
                  <span className="px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-md font-medium">
                    {isDemoPlaying ? 'Playing Demo Session' : 'Paused'}
                  </span>
                  <span className="tabular-nums font-semibold">{activeDemoVideo.duration}</span>
                </div>

                <div className="flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => setIsDemoPlaying((prev) => !prev)}
                    aria-label={isDemoPlaying ? 'Pause demo video' : 'Play demo video'}
                    className="w-12 h-12 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shadow-lg hover:scale-105 transition-transform cursor-pointer"
                  >
                    {isDemoPlaying ? (
                      <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                    ) : (
                      <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                    )}
                  </button>
                </div>

                <div className="h-1.5 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className={`h-full bg-[#73EBFF] rounded-full transition-all duration-500 ${
                      isDemoPlaying ? 'w-2/3' : 'w-1/3'
                    }`}
                  />
                </div>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeDemoVideo.summary}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {activeDemoVideo.chapters.map((chapter) => (
                <span
                  key={chapter}
                  className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/90 text-[11px] font-medium text-[#0A131A] dark:text-slate-200 tabular-nums"
                >
                  {chapter}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      <WithdrawScreen
        isOpen={showWithdrawScreen}
        isModalOpen={showAddPayoutModal}
        mentorName={mentorName}
        mentorPhoto={mentorPhoto}
        availableBalance={availableBalance}
        payoutMethods={payoutMethods}
        selectedMethodId={payoutMethodId}
        onSelectMethod={(id) => setPayoutMethodId(id)}
        onOpenAddMethod={() => {
          setAddMethodError('');
          setShowAddPayoutModal(true);
        }}
        onClose={() => setShowWithdrawScreen(false)}
        onConfirmWithdraw={handleConfirmWithdraw}
      />

      <EarningsScreen
        isOpen={showEarningsScreen}
        sessionTransactions={payoutHistory.filter((tx) => tx.type === 'session')}
        onClose={() => setShowEarningsScreen(false)}
      />

      <AccountsScreen
        isOpen={showAccountsScreen}
        isModalOpen={showAddPayoutModal}
        mentorName={mentorName}
        payoutMethods={payoutMethods}
        selectedMethodId={payoutMethodId}
        onSelectMethod={(id) => setPayoutMethodId(id)}
        onRemoveMethod={handleRemovePayoutMethod}
        onOpenAddMethod={() => {
          setAddMethodError('');
          setShowAddPayoutModal(true);
        }}
        onClose={() => setShowAccountsScreen(false)}
      />

      {/* Add Bank Account / Payment Method Modal */}
      {showAddPayoutModal && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-payout-title"
        >
          <form
            onSubmit={handleAddPayoutMethod}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="add-payout-title" className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                  Add Payout Method
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Connect a bank account, instant debit card, or payout wallet
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddPayoutModal(false)}
                aria-label="Close add payout method"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  {key: 'bank', label: 'Bank (ACH)'},
                  {key: 'card', label: 'Debit Card'},
                  {key: 'wallet', label: 'Wallet'},
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setAddMethodError('');
                    setNewMethodKind(item.key);
                  }}
                  className={`min-h-[40px] rounded-2xl border text-xs font-semibold transition-colors cursor-pointer ${
                    newMethodKind === item.key
                      ? 'bg-lynqq-cta-gradient border-[#0A131A]/25 text-[#0A131A]'
                      : 'border-[#0A131A]/20 dark:border-slate-700 text-[#0A131A] dark:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {newMethodKind === 'bank' && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="bank-holder" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Account Holder Name
                  </label>
                  <input
                    id="bank-holder"
                    type="text"
                    required
                    value={bankHolderName}
                    onChange={(e) => setBankHolderName(e.target.value)}
                    className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="bank-name" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Bank Name
                    </label>
                    <input
                      id="bank-name"
                      type="text"
                      required
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g., Mercury, Chase"
                      className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="bank-type" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Account Type
                    </label>
                    <select
                      id="bank-type"
                      value={bankAccountType}
                      onChange={(e) => setBankAccountType(e.target.value as 'Checking' | 'Savings')}
                      className="w-full min-h-[42px] px-3 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                    >
                      <option value="Checking">Checking</option>
                      <option value="Savings">Savings</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="bank-routing" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      IFSC / Routing Code
                    </label>
                    <input
                      id="bank-routing"
                      type="text"
                      maxLength={14}
                      required
                      value={routingNumber}
                      onChange={(e) => setRoutingNumber(e.target.value)}
                      placeholder="IFSC or routing"
                      className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white tabular-nums focus:outline-none focus:border-[#0070FF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="bank-account" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Account Number
                    </label>
                    <input
                      id="bank-account"
                      type="text"
                      inputMode="numeric"
                      maxLength={17}
                      required
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="Account digits"
                      className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white tabular-nums focus:outline-none focus:border-[#0070FF]"
                    />
                  </div>
                </div>
              </div>
            )}

            {newMethodKind === 'card' && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="card-brand" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Card Network
                  </label>
                  <select
                    id="card-brand"
                    value={cardBrand}
                    onChange={(e) => setCardBrand(e.target.value as 'Visa' | 'Mastercard')}
                    className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                  >
                    <option value="Visa">Visa Debit</option>
                    <option value="Mastercard">Mastercard Debit</option>
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label htmlFor="card-number" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Debit Card Number
                    </label>
                    <input
                      id="card-number"
                      type="text"
                      inputMode="numeric"
                      maxLength={19}
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      placeholder="4000 1234 5678 9010"
                      className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white tabular-nums focus:outline-none focus:border-[#0070FF]"
                    />
                  </div>
                  <div>
                    <label htmlFor="card-expiry" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      Expiry
                    </label>
                    <input
                      id="card-expiry"
                      type="text"
                      maxLength={5}
                      required
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      placeholder="MM/YY"
                      className="w-full min-h-[42px] px-3 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white tabular-nums focus:outline-none focus:border-[#0070FF]"
                    />
                  </div>
                </div>
              </div>
            )}

            {newMethodKind === 'wallet' && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="wallet-provider" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Payout Provider
                  </label>
                  <select
                    id="wallet-provider"
                    value={walletProvider}
                    onChange={(e) =>
                      setWalletProvider(e.target.value as 'UPI' | 'PayPal' | 'Wise' | 'Payoneer')
                    }
                    className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                  >
                    <option value="UPI">UPI</option>
                    <option value="PayPal">PayPal</option>
                    <option value="Wise">Wise</option>
                    <option value="Payoneer">Payoneer</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="wallet-handle" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    {walletProvider === 'UPI' ? 'UPI ID' : 'Account Email or Handle'}
                  </label>
                  <input
                    id="wallet-handle"
                    type="text"
                    required
                    value={walletHandle}
                    onChange={(e) => setWalletHandle(e.target.value)}
                    placeholder={walletProvider === 'UPI' ? 'e.g., elena@okaxis' : 'e.g., elena@studio.co'}
                    className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                  />
                </div>
              </div>
            )}

            {addMethodError && (
              <p role="alert" className="text-xs font-medium text-rose-500">
                {addMethodError}
              </p>
            )}

            <div className="pt-1 flex items-center justify-end gap-2.5 pb-safe sm:pb-0">
              <button
                type="button"
                onClick={() => setShowAddPayoutModal(false)}
                className="min-h-[44px] px-5 rounded-full border border-[#0A131A]/35 dark:border-slate-700 text-sm font-medium text-[#0A131A] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-6 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
              >
                Save Method
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Overlay Chat Card Modal */}
      {showChatOverlay && activeThread && (() => {
        const linkedReq = requests.find(
          (r) => r.clientName.toLowerCase() === activeThread.clientName.toLowerCase(),
        );
        return (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/65 backdrop-blur-xs p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chat-overlay-title"
            onClick={() => setShowChatOverlay(false)}
          >
            <div
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-full bg-lynqq-cta-gradient text-[#0A131A] font-display text-xs font-bold flex items-center justify-center shrink-0">
                    {activeThread.clientInitials}
                  </span>
                  <div className="min-w-0">
                    <h3
                      id="chat-overlay-title"
                      className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate"
                    >
                      {activeThread.clientName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {activeThread.clientRole}
                      {linkedReq ? ` · ${linkedReq.slot} (Rs ${linkedReq.fee})` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {linkedReq && linkedReq.status === 'Pending' ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateRequestStatus(linkedReq.id, 'Confirmed')}
                      className="min-h-[38px] px-3.5 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] text-xs font-semibold hover:brightness-105 cursor-pointer whitespace-nowrap"
                    >
                      Accept Request
                    </button>
                  ) : linkedReq ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowChatOverlay(false);
                        setRequestsSubTab('bookings');
                      }}
                      className="min-h-[38px] px-3.5 rounded-full border border-[#0A131A]/30 dark:border-white/15 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] cursor-pointer whitespace-nowrap"
                    >
                      View Requests
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setShowChatOverlay(false)}
                    aria-label="Close chat"
                    className="min-h-[44px] min-w-[44px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto min-h-[240px]">
                {activeThread.messages.length === 0 ? (
                  <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-12">
                    Send {activeThread.clientName} session prep notes or follow-up resources.
                  </p>
                ) : (
                  activeThread.messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${msg.sender === 'me' ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          msg.sender === 'me'
                            ? 'bg-[#0070FF] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-[#0A131A] dark:text-slate-100'
                        }`}
                      >
                        {msg.text}
                      </div>
                      <span className="mt-1 text-[11px] text-slate-400 tabular-nums">
                        {msg.timestamp}
                      </span>
                    </div>
                  ))
                )}
                <div ref={chatMessagesEndRef} />
              </div>

              <form
                onSubmit={handleSendMessage}
                className="p-4 pb-safe sm:pb-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 bg-white dark:bg-[#0B1020]"
              >
                <input
                  type="text"
                  value={messageDraft}
                  onChange={(e) => setMessageDraft(e.target.value)}
                  placeholder={`Reply to ${activeThread.clientName}...`}
                  autoFocus
                  className="flex-1 min-h-[44px] px-4 rounded-full border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF]"
                />
                <button
                  type="submit"
                  aria-label="Send reply"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] flex items-center justify-center hover:brightness-105 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
