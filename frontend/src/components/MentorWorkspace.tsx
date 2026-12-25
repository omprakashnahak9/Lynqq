import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  FileImage,
  FileText,
  FileVideo,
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
  Share2,
  SquarePen,
  Star,
  Sun,
  Trash2,
  User,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  Expert,
  INITIAL_EXPERTS,
  InsightPost,
  Sector,
} from '../data/lynqqCatalog';
import type { ThemeMode } from '../App';
import type { AuthUser } from './AuthScreen';
import { ExpertAvatar, ExpertPortrait } from './ExpertPortrait';
import { LynqqLogo } from './LynqqLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { WithdrawScreen } from './WithdrawScreen';
import { EarningsScreen } from './EarningsScreen';
import { AccountsScreen } from './AccountsScreen';
import { PostMediaCarousel } from './PostMediaCarousel';
import { ProfilePostCard } from './ProfilePostCard';
import { useAuth } from '../auth/AuthContext';
import { ApiError, api } from '../lib/api';
import {
  addPostComment,
  createPost,
  deletePost,
  deletePostComment,
  editPostComment,
  fetchPostComments,
  fetchPosts,
  formatRelativeTime,
  formatVideoDuration,
  insightPostAuthor,
  isRealId,
  postAuthorToExpert,
  sharePost,
  toInsightPost,
  togglePostBookmark,
  togglePostLike,
  type Post,
} from '../lib/posts';
import type { ProfessionalApplication } from './ApplyProfessionalScreen';
import {
  acceptConsultation,
  cancelConsultation,
  completeConsultation,
  declineConsultation,
  formatSessionTime,
  isJoinWindowOpen,
  listConsultations,
  type Consultation,
} from '../lib/consultations';
import { MeetingRoom } from './MeetingRoom';
import { InstantConnectNotifications } from './InstantConnectNotifications';
import { RecordingPlayer } from './RecordingPlayer';
import { usePresenceSocket } from '../hooks/usePresenceSocket';
import { joinConsultation } from '../lib/consultations';
import { fetchMentorReviews, type MentorReviewsResult } from '../lib/mentors';
import {
  createPayoutMethod as apiCreatePayoutMethod,
  deletePayoutMethod as apiDeletePayoutMethod,
  fetchMyWithdrawals,
  fetchPayoutMethods,
  fetchWallet,
  requestWithdrawal,
  type PayoutMethodDto,
  type WalletSnapshot,
  type WithdrawalRequestDto,
} from '../lib/wallet';
import {
  fetchConversations,
  fetchMessages,
  markConversationRead,
  openConversation,
  sendChatMessage,
  type ChatMessage,
} from '../lib/messages';

type MentorTabKey = 'feed' | 'requests' | 'earnings' | 'profile';
type RequestsSubTab = 'bookings' | 'messages';
type MentorContentFilter = 'posts' | 'demos';
type ComposerMode = 'post' | 'demo';
type RequestStatusFilter = 'All' | 'Pending' | 'Confirmed' | 'Completed';

interface Attachment {
  id: string;
  file: File;
  type: 'image' | 'video';
  preview: string | null;
  purpose: 'feed' | 'profile';
  durationSeconds: number | null;
  metaError: string;
  isReading: boolean;
}

interface PayoutTransaction {
  id: string;
  type: 'session' | 'withdrawal';
  title: string;
  subtitle: string;
  amount: number;
  date: string;
  status: 'Settled' | 'Processing' | 'Completed' | 'Rejected';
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
  memberId: string;
  clientName: string;
  clientInitials: string;
  clientRole: string;
  topic: string;
  slot: string;
  scheduledAt: string;
  ratePerMinute: number;
  billedMinutes: number;
  fee: number;
  status: 'Pending' | 'Confirmed' | 'Completed';
  canJoin?: boolean;
}

interface ClientMessageItem {
  id: string;
  sender: 'me' | 'client';
  text: string;
  timestamp: string;
  read?: boolean;
}interface ClientThread {
  clientId: string;
  clientName: string;
  clientInitials: string;
  clientRole: string;
  messages: ClientMessageItem[];
  /** ISO time of the latest message, for latest-first list ordering. */
  lastActivityAt?: string;
}

interface MentorDemoVideo {
  id: string;
  title: string;
  duration: string;
  views: string;
  summary: string;
  chapters: string[];
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
}

function initialsForClient(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'M';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function consultationToRequest(consultation: Consultation): ClientRequest {
  const status: ClientRequest['status'] =
    consultation.status === 'pending'
      ? 'Pending'
      : consultation.status === 'completed'
        ? 'Completed'
        : 'Confirmed';
  return {
    id: consultation.id,
    memberId: consultation.member.id,
    clientName: consultation.member.name,
    clientInitials: initialsForClient(consultation.member.name),
    clientRole: 'LYNQQ member',
    topic: consultation.topic,
    slot: formatSessionTime(consultation.scheduledAt),
    scheduledAt: consultation.scheduledAt,
    ratePerMinute: consultation.ratePerMinute,
    billedMinutes: consultation.billedMinutes,
    // Mentor sees their net earning (after the 30% platform commission).
    fee: consultation.mentorEarning ?? consultation.charge,
    status,
    canJoin: consultation.canJoin && consultation.status !== 'completed',
  };
}

/** Major Indian banks offered in the payout-method bank dropdown. */
const INDIAN_BANKS = [
  'State Bank of India',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank',
  'Bank of Baroda',
  'Canara Bank',
  'Union Bank of India',
  'Indian Bank',
  'Bank of India',
  'Central Bank of India',
  'Indian Overseas Bank',
  'UCO Bank',
  'Punjab & Sind Bank',
  'Bank of Maharashtra',
  'IDBI Bank',
  'IndusInd Bank',
  'Yes Bank',
  'IDFC FIRST Bank',
  'RBL Bank',
  'Federal Bank',
  'Bandhan Bank',
  'Karur Vysya Bank',
  'City Union Bank',
  'Tamilnad Mercantile Bank',
  'South Indian Bank',
  'DCB Bank',
  'Jammu & Kashmir Bank',
  'Karnataka Bank',
  'Catholic Syrian Bank',
  'Dhanlaxmi Bank',
  'Other Bank',
] as const;

const INITIAL_PAYOUT_METHODS: PayoutMethod[] = [
  { id: 'ach', kind: 'bank', label: 'Bank Account (ACH ·••• 4821)', eta: '1–2 business days · Rs 0 fee' },
  { id: 'debit', kind: 'card', label: 'Instant Debit (Visa •••• 9014)', eta: 'Instant transfer · Rs 0 fee' },
  { id: 'stripe', kind: 'wallet', label: 'Stripe Connect Payouts', eta: 'Same-day settlement · Rs 0 fee' },
];

function toUiPayoutMethod(dto: PayoutMethodDto): PayoutMethod {
  return {
    id: dto.id,
    kind: dto.kind,
    label: dto.label,
    eta:
      dto.kind === 'bank'
        ? '1–2 business days · Rs 0 fee'
        : dto.kind === 'card'
          ? 'Instant transfer · Rs 0 fee'
          : 'Same-day settlement',
    custom: true,
  };
}

/**
 * Maps wallet + withdrawal records to mentor payout history rows.
 * Withdrawal rows come from the REAL withdrawal requests (their admin-
 * decided status), not from wallet transactions — deriving them from the
 * debit transaction left every withdrawal stuck on "Processing" forever.
 */
function walletSnapshotToPayouts(
  snapshot: WalletSnapshot,
  withdrawals: WithdrawalRequestDto[] = [],
): PayoutTransaction[] {
  const sessionRows: PayoutTransaction[] = snapshot.transactions
    .filter((tx) => tx.type === 'earning' && tx.amount > 0)
    .map((tx) => ({
      id: tx.id,
      type: 'session' as const,
      title: tx.title,
      subtitle: '1-on-1 session earning',
      amount: tx.amount,
      date: tx.date,
      status: 'Settled' as const,
    }));

  const withdrawalRows: PayoutTransaction[] = withdrawals.map((item) => ({
    id: item.id,
    type: 'withdrawal' as const,
    title: `Withdrawal to ${item.methodLabel}`,
    subtitle:
      item.status === 'approved'
        ? 'Approved by admin'
        : item.status === 'rejected'
          ? 'Rejected — refunded to wallet'
          : 'Awaiting admin approval',
    amount: item.amount,
    date: item.createdAt,
    status:
      item.status === 'approved'
        ? ('Completed' as const)
        : item.status === 'rejected'
          ? ('Rejected' as const)
          : ('Processing' as const),
  }));

  return [...withdrawalRows, ...sessionRows].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );
}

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
  // Debounced filtering value: typing stays instant, list re-filters after a pause.
  const [deferredSearchQuery, setDeferredSearchQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDeferredSearchQuery(searchQuery), 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Leaving a section resets search: otherwise a stale query carried into
  // Requests/Mentors kept the list filtered after navigating away and back.
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      prevTabRef.current = activeTab;
      setSearchQuery('');
      setDeferredSearchQuery('');
    }
  }, [activeTab]);
  const [requestStatusFilter, setRequestStatusFilter] = useState<RequestStatusFilter>('All');

  const [requests, setRequests] = useState<ClientRequest[]>([]);
  const [requestsStatus, setRequestsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [requestsError, setRequestsError] = useState('');
  const [meetingConsultation, setMeetingConsultation] = useState<Consultation | null>(null);
  const [meetingClock, setMeetingClock] = useState(() => Date.now());
  const [threads, setThreads] = useState<ClientThread[]>([]);
  const [activeClientId, setActiveClientId] = useState<string>('');
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [messageToast, setMessageToast] = useState<{ clientId: string; name: string; text: string } | null>(null);
  const conversationIdsRef = useRef<Record<string, string>>({});
  const activeClientIdRef = useRef<string>('');
  const [showChatOverlay, setShowChatOverlay] = useState(false);
  const [messageDraft, setMessageDraft] = useState('');
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null);

  // Earnings & Withdrawal state — balance/history come from the real wallet API.
  const [availableBalance, setAvailableBalance] = useState<number>(0);
  const [walletStatus, setWalletStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [walletError, setWalletError] = useState('');
  const [payoutMethods, setPayoutMethods] = useState<PayoutMethod[]>([]);
  const [payoutMethodId, setPayoutMethodId] = useState<string>('');

  // Server-backed payout destinations (bank details encrypted at rest);
  // loaded once so they survive reloads and are usable at withdrawal time.
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void fetchPayoutMethods()
      .then((result) => {
        if (cancelled) return;
        const mapped = result.payoutMethods.map(toUiPayoutMethod);
        setPayoutMethods(mapped);
        if (mapped[0]) setPayoutMethodId((current) => current || mapped[0].id);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const [withdrawSuccess, setWithdrawSuccess] = useState<string>('');
  const [payoutHistory, setPayoutHistory] = useState<PayoutTransaction[]>([]);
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
  const [savingMethod, setSavingMethod] = useState(false);
  const [newMethodKind, setNewMethodKind] = useState<'bank' | 'card' | 'wallet'>('bank');
  const [bankHolderName, setBankHolderName] = useState(() => user?.name || 'Elena Rostova');
  const [bankName, setBankName] = useState('');
  const [bankListOpen, setBankListOpen] = useState(false);
  const [bankAccountType, setBankAccountType] = useState<'Checking' | 'Savings'>('Checking');
  const [routingNumber, setRoutingNumber] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [cardBrand, setCardBrand] = useState<'Visa' | 'Mastercard'>('Visa');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [walletProvider, setWalletProvider] = useState<'UPI' | 'PayPal' | 'Wise' | 'Payoneer'>('UPI');
  const [walletHandle, setWalletHandle] = useState('');
  const [addMethodError, setAddMethodError] = useState('');

  const [posts, setPosts] = useState<InsightPost[]>([]);
  const [postAuthors, setPostAuthors] = useState<Record<string, Expert>>({});
  const [feedStatus, setFeedStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [feedError, setFeedError] = useState('');
  const [feedActionError, setFeedActionError] = useState('');
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentDraft, setEditCommentDraft] = useState('');
  const [engagementNotice, setEngagementNotice] = useState('');
  const [expandedDescriptions, setExpandedDescriptions] = useState<Set<string>>(new Set());

  // Compose modal (supports Insight Post OR Demo Video)
  const [showComposer, setShowComposer] = useState(false);
  const [composerMode, setComposerMode] = useState<ComposerMode>('post');
  const [showAttachmentEditor, setShowAttachmentEditor] = useState(false);
  const [currentAttachmentIndex, setCurrentAttachmentIndex] = useState(0);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newSector, setNewSector] = useState<Sector>('Product & AI');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [publishError, setPublishError] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  const likeInFlight = useRef<Set<string>>(new Set());
  const bookmarkInFlight = useRef<Set<string>>(new Set());
  const commentSubmitting = useRef(false);
  const consultationsRef = useRef<Map<string, Consultation>>(new Map());

  // Mentor profile & availability state — seeded from the signed-in account and
  // the approved professional application so the profile shows real data.
  const { updateProfile, uploadAvatar } = useAuth();
  const [mentorName, setMentorName] = useState(() => user?.name || '');
  const [mentorTitle, setMentorTitle] = useState(() => user?.title || '');
  const [mentorCompany, setMentorCompany] = useState(() => user?.company || '');
  const [mentorBio, setMentorBio] = useState(() => user?.bio || '');
  const [mentorPhoto, setMentorPhoto] = useState<string | null>(() => user?.avatarUrl || null);
  const [mentorApplication, setMentorApplication] = useState<ProfessionalApplication | null>(null);
  const [mentorRating, setMentorRating] = useState<MentorReviewsResult | null>(null);
  const [showOwnReviews, setShowOwnReviews] = useState(false);
  const [mentorRecordingViewer, setMentorRecordingViewer] = useState<{
    id: string;
    url: string;
  } | null>(null);

  // Own public rating (average of member feedback) for the profile stats row.
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    void fetchMentorReviews(user.id)
      .then((result) => {
        if (!cancelled) setMentorRating(result);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const [mentorApplicationError, setMentorApplicationError] = useState('');
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [profileSaveError, setProfileSaveError] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [perMinuteRate, setPerMinuteRate] = useState<number>(0);
  const [rateSaving, setRateSaving] = useState(false);
  const [rateError, setRateError] = useState('');
  const [availableNow, setAvailableNow] = useState<boolean>(() => user?.mentorAvailable !== false);
  const [availabilityError, setAvailabilityError] = useState('');

  const [profileContentFilter, setProfileContentFilter] = useState<MentorContentFilter>('posts');
  const [contentDropdownOpen, setContentDropdownOpen] = useState(false);
  const [showAvailabilityModal, setShowAvailabilityModal] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [activeInsightModal, setActiveInsightModal] = useState<InsightPost | null>(null);
  const [activeDemoVideo, setActiveDemoVideo] = useState<MentorDemoVideo | null>(null);
  const [isDemoPlaying, setIsDemoPlaying] = useState(true);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Presence socket - mentors need to connect to show as online and to
  // receive live consultation updates without refreshing.
  const { onConsultationUpdate, onWithdrawalUpdate, onPostEngagement, onMessageReceived, onMessagesRead, onSessionReminder } = usePresenceSocket();

  // Mirror the signed-in account into the editable profile form. Only re-run on
  // account changes so in-progress edits are never clobbered.
  useEffect(() => {
    setMentorName(user?.name ?? '');
    setMentorTitle(user?.title ?? '');
    setMentorCompany(user?.company ?? '');
    setMentorBio(user?.bio ?? '');
    setMentorPhoto(user?.avatarUrl ?? null);
    setAvailableNow(user?.mentorAvailable !== false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // The `user` prop is a login-time snapshot and goes stale after toggles;
  // always re-read the persisted availability when this workspace mounts.
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    api
      .get<{ user: AuthUser }>('/users/me')
      .then(({ user: fresh }) => {
        if (active) setAvailableNow(fresh.mentorAvailable !== false);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Cleanup attachment preview URLs when composer is closed
  useEffect(() => {
    if (!showComposer && attachments.length > 0) {
      // Clean up all preview URLs when composer closes
      attachments.forEach((attachment) => {
        if (attachment.preview) {
          URL.revokeObjectURL(attachment.preview);
        }
      });
      setAttachments([]);
    }
  }, [showComposer]);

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
      .get<{ application: ProfessionalApplication | null }>('/applications/me')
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
    setPerMinuteRate(
      mentorApplication.perMinuteRate ??
        (mentorApplication.perMinuteRatePaise
          ? mentorApplication.perMinuteRatePaise / 100
          : Number((mentorApplication.hourlyRate / 60).toFixed(2))),
    );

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

  useEffect(() => {
    if (showComposer) return;
    setPublishError('');
    setIsPublishing(false);
    setAttachments([]);
  }, [showComposer]);

  useEffect(() => {
    if (!showComposer) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isPublishing) {
        setShowComposer(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showComposer, isPublishing]);

  const mergePosts = useCallback((incoming: Post[]) => {
    if (incoming.length === 0) return;
    setPosts((prev) => {
      const byId = new Map(prev.map((post) => [post.id, post]));
      for (const post of incoming) byId.set(post.id, toInsightPost(post));
      return Array.from(byId.values()).sort((a, b) =>
        a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0,
      );
    });
    setPostAuthors((prev) => {
      const next = { ...prev };
      for (const post of incoming) next[post.author.id] = postAuthorToExpert(post.author);
      return next;
    });
  }, []);

  const loadPosts = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) return;
      if (!options?.silent) {
        setFeedStatus((prev) => (prev === 'ready' ? 'ready' : 'loading'));
      }
      setIsRefreshingFeed(true);
      setFeedError('');
      try {
        // Community feed: mentors see everyone's posts (like members), not
        // only their own — own-post actions are gated by expertId below.
        const { items, nextCursor: cursor } = await fetchPosts({ limit: 20 });
        setPosts(items.map(toInsightPost));
        setPostAuthors(
          Object.fromEntries(
            items.map((post) => [post.author.id, postAuthorToExpert(post.author)]),
          ),
        );
        setNextCursor(cursor);
        setFeedStatus('ready');
      } catch (error: unknown) {
        setFeedStatus('error');
        setFeedError(error instanceof Error ? error.message : 'Could not load insights.');
      } finally {
        setIsRefreshingFeed(false);
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (!user?.id) {
      setPosts([]);
      setPostAuthors({});
      setNextCursor(null);
      setFeedStatus('ready');
      return;
    }
    void loadPosts();
  }, [user?.id, loadPosts]);

  const loadMorePosts = useCallback(async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setFeedActionError('');
    try {
      const { items, nextCursor: cursor } = await fetchPosts({
        limit: 20,
        before: nextCursor,
      });
      mergePosts(items);
      setNextCursor(cursor);
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not load more insights.',
      );
    } finally {
      setIsLoadingMore(false);
    }
  }, [nextCursor, isLoadingMore, mergePosts]);

  const loadRequests = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) return;
      if (!options?.silent) {
        setRequestsStatus('loading');
        setRequestsError('');
      }
      try {
        const items = await listConsultations({ scope: 'mentor' });
        const active = items.filter(
          (item) => item.status !== 'declined' && item.status !== 'cancelled',
        );
        consultationsRef.current = new Map(active.map((item) => [item.id, item]));
        setRequests(active.map(consultationToRequest));
        setRequestsStatus('ready');
      } catch (error: unknown) {
        if (options?.silent) return;
        setRequestsStatus('error');
        setRequestsError(
          error instanceof Error ? error.message : 'Could not load booking requests.',
        );
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (!user?.id) return;
    void loadRequests();
  }, [user?.id, loadRequests]);

  /** Loads the mentor's real wallet balance and earning history. */
  const loadWallet = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) return;
      if (!options?.silent) {
        setWalletStatus('loading');
        setWalletError('');
      }
      try {
        const [snapshot, withdrawalsResult] = await Promise.all([
          fetchWallet(),
          fetchMyWithdrawals().catch(() => ({ withdrawals: [] as WithdrawalRequestDto[] })),
        ]);
        setAvailableBalance(snapshot.balance);
        setPayoutHistory(walletSnapshotToPayouts(snapshot, withdrawalsResult.withdrawals));
        setWalletStatus('ready');
        setWalletError('');
      } catch (error: unknown) {
        if (options?.silent) return;
        setWalletStatus('error');
        setWalletError(
          error instanceof Error ? error.message : 'Could not load your wallet.',
        );
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (!user?.id) return;
    void loadWallet();
  }, [user?.id, loadWallet]);

  // Refresh the wallet whenever the earnings tab is opened.
  useEffect(() => {
    if (activeTab === 'earnings') {
      void loadWallet({ silent: true });
    }
  }, [activeTab, loadWallet]);

  // Live updates: refresh booking requests as soon as the backend reports a
  // change for this mentor (new booking, cancellation, session ended,
  // recording ready, summary done) — no manual page refresh needed.
  useEffect(() => {
    onConsultationUpdate((data) => {
      void loadRequests({ silent: true });
      // A completed/ended session credits this mentor's wallet server-side.
      void loadWallet({ silent: true });
      // New demo clip from the last session: refresh profile demos live.
      if (data.type === 'demo-clip-ready') {
        void loadPosts({ silent: true });
      }
    });
    onWithdrawalUpdate((event) => {
      // Admin approved/rejected our withdrawal — balance/history changed.
      void loadWallet({ silent: true });
      if (event.status === 'approved') {
        setEngagementNotice('Your withdrawal was approved by the admin.');
      } else if (event.status === 'rejected') {
        setEngagementNotice('Your withdrawal was rejected — the amount is back in your wallet.');
      }
    });
  }, [loadRequests, loadWallet, onConsultationUpdate, onWithdrawalUpdate]);

  // Keeps the mentor's join buttons in sync with the room window.
  useEffect(() => {
    const timer = window.setInterval(() => setMeetingClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Demo consultations are profile-only videos. Feed videos stay in the feed,
  // so the profile gallery never shows posts that were published to everyone.
  const profileVideos = useMemo<MentorDemoVideo[]>(() => {
    return posts
      .filter((post) => post.kind === 'video' && post.videoPlacement === 'profile')
      .map((post) => ({
        id: post.id,
        title: post.title,
        duration: post.videoDuration || '—',
        views: post.timeLabel,
        summary: post.excerpt,
        chapters: [],
        videoUrl: post.videoUrl ?? null,
        thumbnailUrl: post.videoThumbnailUrl ?? null,
      }));
  }, [posts]);

  // Everything published from the composer goes to the "Posts" section, while
  // demo consultations stay exclusively in the demos section.
  const profilePosts = useMemo(
    () => posts.filter((post) => post.videoPlacement !== 'profile'),
    [posts],
  );

  const expertMap = useMemo(() => {
    const map = new Map<string, Expert>(INITIAL_EXPERTS.map((e) => [e.id, e]));
    Object.values(postAuthors).forEach((e) => map.set(e.id, e));
    return map;
  }, [postAuthors]);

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
    const q = deferredSearchQuery.trim().toLowerCase();
    // Latest session first (newest scheduledAt on top), newest activity to oldest.
    return requests
      .filter((req) => {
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
      })
      .sort(
        (a, b) =>
          new Date(b.scheduledAt).getTime() - new Date(a.scheduledAt).getTime() ||
          b.id.localeCompare(a.id),
      );
  }, [requests, activeTab, requestStatusFilter, deferredSearchQuery]);

  // Chat threads latest-first by last message activity.
  const sortedThreads = useMemo(
    () =>
      [...threads].sort(
        (a, b) =>
          new Date(b.lastActivityAt ?? 0).getTime() - new Date(a.lastActivityAt ?? 0).getTime(),
      ),
    [threads],
  );

  const filteredPosts = useMemo(
    () =>
      // Posts are not searched — the search bar filters requests/mentors only.
      posts.filter((post) => post.videoPlacement !== 'profile'),
    [posts],
  );

  const activeThread = useMemo(() => {
    return threads.find((t) => t.clientId === activeClientId) || threads[0];
  }, [threads, activeClientId]);

  const handleUpdateRequestStatus = async (
    requestId: string,
    nextStatus: 'Confirmed' | 'Completed',
  ) => {
    setRequestsError('');
    try {
      const updated =
        nextStatus === 'Confirmed'
          ? await acceptConsultation(requestId)
          : await completeConsultation(requestId);
      consultationsRef.current.set(updated.id, updated);

      if (nextStatus === 'Completed') {
        setRequests((prev) =>
          prev.map((req) => (req.id === requestId ? { ...req, status: 'Completed' } : req)),
        );
        // The server credits the metered earning on completion; reload the
        // real wallet instead of guessing the balance locally.
        void loadWallet({ silent: true });
      } else {
        setRequests((prev) =>
          prev.map((req) =>
            req.id === requestId
              ? { ...req, status: 'Confirmed', canJoin: updated.canJoin }
              : req,
          ),
        );
      }
    } catch (error: unknown) {
      setRequestsError(
        error instanceof Error ? error.message : 'Could not update the booking request.',
      );
    }
  };

  /** Online/offline toggle: persists to the server so member lists and
   * instant-connect reflect it immediately (not just local state). */
  const handleToggleAvailability = async () => {
    const next = !availableNow;
    setAvailableNow(next);
    setAvailabilityError('');
    try {
      const result = await api.patch<{ mentorAvailable: boolean; isOnline: boolean }>(
        '/applications/me/availability',
        { online: next },
      );
      setAvailableNow(result.mentorAvailable);
    } catch (error: unknown) {
      setAvailableNow(!next);
      setAvailabilityError(
        error instanceof Error ? error.message : 'Could not update your online status.',
      );
    }
  };

  /** Mentor cancels a confirmed upcoming session; the member is notified live. */
  const handleCancelRequest = async (requestId: string) => {
    if (!window.confirm('Cancel this session? The member will be notified immediately.')) return;
    setRequestsError('');
    try {
      await cancelConsultation(requestId);
      consultationsRef.current.delete(requestId);
      setRequests((prev) => prev.filter((req) => req.id !== requestId));
      void loadRequests({ silent: true });
    } catch (error: unknown) {
      setRequestsError(
        error instanceof Error ? error.message : 'Could not cancel this session.',
      );
    }
  };

  const handleSaveRate = async () => {
    if (!Number.isFinite(perMinuteRate) || perMinuteRate < 1) {
      setRateError('Set a per-minute charge of at least Rs 1.');
      return;
    }
    setRateSaving(true);
    setRateError('');
    try {
      const { application } = await api.patch<{ application: ProfessionalApplication }>(
        '/applications/me',
        {
          perMinuteRatePaise: Math.round(perMinuteRate * 100),
        },
      );
      setMentorApplication(application);
      setPerMinuteRate(
        application.perMinuteRate ??
          (application.perMinuteRatePaise
            ? Number((application.perMinuteRatePaise / 100).toFixed(2))
            : perMinuteRate),
      );
      setShowAvailabilityModal(false);
    } catch (error: unknown) {
      setRateError(
        error instanceof Error ? error.message : 'Could not save your rate. Please try again.',
      );
    } finally {
      setRateSaving(false);
    }
  };

  const handleDeclineRequest = async (requestId: string) => {
    setRequestsError('');
    try {
      await declineConsultation(requestId);
      consultationsRef.current.delete(requestId);
      setRequests((prev) => prev.filter((req) => req.id !== requestId));
    } catch (error: unknown) {
      setRequestsError(
        error instanceof Error ? error.message : 'Could not decline this request.',
      );
    }
  };

  const handleJoinRequest = (requestId: string) => {
    const consultation = consultationsRef.current.get(requestId);
    if (consultation) setMeetingConsultation(consultation);
  };

  const openClientMessage = (
    memberId: string,
    clientName: string,
    clientInitials: string,
    clientRole: string,
  ) => {
    if (activeClientId !== memberId) {
      setMessageDraft('');
    }
    setThreads((prev) =>
      prev.some((t) => t.clientId === memberId)
        ? prev
        : [{ clientId: memberId, clientName, clientInitials, clientRole, messages: [] }, ...prev],
    );
    setActiveClientId(memberId);
    setRequestsSubTab('messages');
    setActiveTab('requests');
    setShowChatOverlay(true);
    void ensureThreadLoaded(memberId);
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
      chatMessagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [showChatOverlay, activeThread?.messages.length]);

  const handleConfirmWithdraw = async (
    amount: number,
    method: PayoutMethod,
  ): Promise<string | null> => {
    try {
      // Server holds the funds and sends the request to the admin queue.
      await requestWithdrawal(amount, method.label, method.id);
    } catch (error: unknown) {
      return error instanceof Error ? error.message : 'Could not send the withdrawal request.';
    }
    setWithdrawSuccess(
      `Withdrawal request of Rs ${amount.toLocaleString('en-US')} sent to the admin for approval (${method.label}).`,
    );
    void loadWallet({ silent: true });
    return null;
  };

  const handleAddPayoutMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddMethodError('');

    // Client-side checks first (same rules the server enforces).
    if (newMethodKind === 'bank') {
      if (!bankHolderName.trim() || !bankName.trim()) {
        setAddMethodError('Enter the account holder and bank name.');
        return;
      }
      if (routingNumber.trim().length < 6) {
        setAddMethodError('Enter a valid IFSC or routing number (at least 6 characters).');
        return;
      }
      if (accountNumber.replace(/\D/g, '').length < 4) {
        setAddMethodError('Enter an account number (at least 4 digits).');
        return;
      }
    } else if (newMethodKind === 'card') {
      if (cardNumber.replace(/\D/g, '').length < 12) {
        setAddMethodError('Enter a valid debit card number.');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
        setAddMethodError('Enter card expiry in MM/YY format.');
        return;
      }
    } else if (!walletHandle.trim()) {
      setAddMethodError(`Enter your ${walletProvider} payout email or handle.`);
      return;
    }

    setSavingMethod(true);
    try {
      const result = await apiCreatePayoutMethod(
        newMethodKind === 'bank'
          ? {
              kind: 'bank',
              bankName: bankName.trim(),
              holderName: bankHolderName.trim(),
              ifsc: routingNumber.trim(),
              accountNumber: accountNumber.replace(/\D/g, ''),
            }
          : newMethodKind === 'card'
            ? {
                kind: 'card',
                cardBrand,
                cardNumber: cardNumber.replace(/\D/g, ''),
                cardExpiry: cardExpiry.trim(),
              }
            : {
                kind: 'wallet',
                walletProvider,
                walletHandle: walletHandle.trim(),
              },
      );
      const created = toUiPayoutMethod(result.payoutMethod);
      setPayoutMethods((prev) => [created, ...prev]);
      setPayoutMethodId(created.id);
      setWithdrawSuccess(`Added ${created.label} as your active payout method.`);
      setBankName('');
      setBankListOpen(false);
      setRoutingNumber('');
      setAccountNumber('');
      setCardNumber('');
      setCardExpiry('');
      setWalletHandle('');
      setShowAddPayoutModal(false);
    } catch (error) {
      setAddMethodError(
        error instanceof Error ? error.message : 'Could not save this payout method.',
      );
    } finally {
      setSavingMethod(false);
    }
  };

  const handleRemovePayoutMethod = (id: string) => {
    const previous = payoutMethods[payoutMethods.findIndex((m) => m.id === id)];
    setPayoutMethods((prev) => {
      if (prev.length <= 1) return prev;
      const next = prev.filter((m) => m.id !== id);
      if (payoutMethodId === id && next[0]) {
        setPayoutMethodId(next[0].id);
      }
      return next;
    });
    void apiDeletePayoutMethod(id).catch(() => {
      if (previous) setPayoutMethods((prev) => [previous, ...prev]);
    });
  };

  /* ------------------------------ real chat ------------------------------ */

  const mapChatMessage = useCallback(
    (msg: ChatMessage): ClientMessageItem => ({
      id: msg.id,
      sender: msg.senderId === user?.id ? 'me' : 'client',
      text: msg.body,
      timestamp: formatRelativeTime(msg.createdAt),
      read: msg.senderId === user?.id ? Boolean(msg.readAt) : undefined,
    }),
    [user?.id],
  );

  const rememberConversation = useCallback((clientId: string, conversationId: string) => {
    conversationIdsRef.current = { ...conversationIdsRef.current, [clientId]: conversationId };
  }, []);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { conversations } = await fetchConversations();
      setUnreadMessageCount(conversations.reduce((sum, c) => sum + c.unreadCount, 0));
      for (const c of conversations) rememberConversation(c.other.id, c.id);
      setThreads((prev) =>
        conversations.map((c) => {
          const existing = prev.find((t) => t.clientId === c.other.id);
          const preview: ClientMessageItem[] = c.lastMessagePreview
            ? [
                {
                  id: `preview-${c.id}`,
                  sender: 'client',
                  text: c.lastMessagePreview,
                  timestamp: c.lastMessageAt ? formatRelativeTime(c.lastMessageAt) : '',
                },
              ]
            : [];
          return {
            clientId: c.other.id,
            clientName: c.other.name,
            clientInitials: initialsForClient(c.other.name),
            clientRole: 'LYNQQ member',
            messages: existing && existing.messages.length > 0 ? existing.messages : preview,
            lastActivityAt: c.lastMessageAt ?? existing?.lastActivityAt,
          };
        }),
      );
    } catch {
      // Best-effort list load; sending surfaces errors inline.
    }
  }, [user?.id, rememberConversation]);

  useEffect(() => {
    if (!user?.id) return;
    void loadConversations();
  }, [user?.id, loadConversations]);

  useEffect(() => {
    activeClientIdRef.current = activeClientId;
  }, [activeClientId]);

  // Selecting a thread from the inbox list loads its real history.
  useEffect(() => {
    if (activeClientId && /^[a-f\d]{24}$/i.test(activeClientId)) {
      void ensureThreadLoaded(activeClientId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeClientId]);

  /** Opens (get-or-create) the server conversation and loads its history. */
  const ensureThreadLoaded = useCallback(
    async (clientId: string): Promise<string | null> => {
      try {
        const { conversation } = await openConversation(clientId);
        rememberConversation(clientId, conversation.id);
        const page = await fetchMessages(conversation.id, { limit: 50 });
        const mapped = page.items.map(mapChatMessage);
        setThreads((prev) => {
          const exists = prev.some((t) => t.clientId === clientId);
          return exists
            ? prev.map((t) => (t.clientId === clientId ? { ...t, messages: mapped } : t))
            : prev;
        });
        void markConversationRead(conversation.id)
          .then(() => loadConversations())
          .catch(() => undefined);
        return conversation.id;
      } catch {
        return conversationIdsRef.current[clientId] ?? null;
      }
    },
    [mapChatMessage, rememberConversation],
  );

  // Live incoming messages + read receipts for the mentor inbox.
  useEffect(() => {
    onMessageReceived(({ conversationId, message }) => {
      const clientId = Object.entries(conversationIdsRef.current).find(
        ([, id]) => id === conversationId,
      )?.[0];
      const incoming = mapChatMessage(message);
      if (clientId) {
        setThreads((prev) =>
          prev.map((t) =>
            t.clientId === clientId && !t.messages.some((m) => m.id === incoming.id)
              ? { ...t, messages: [...t.messages, incoming], lastActivityAt: message.createdAt }
              : t,
          ),
        );
        const isOwnMessage = message.senderId === user?.id;
        const inActiveChat =
          activeClientIdRef.current === clientId && document.visibilityState === 'visible';
        if (!isOwnMessage && inActiveChat) {
          void markConversationRead(conversationId)
            .then(() => loadConversations())
            .catch(() => undefined);
        } else if (!isOwnMessage) {
          setUnreadMessageCount((prev) => prev + 1);
          setMessageToast((prev) => {
            const thread = threads.find((t) => t.clientId === clientId);
            return { clientId, name: thread?.clientName ?? 'New message', text: message.body };
          });
          if (
            document.visibilityState === 'hidden' &&
            'Notification' in window &&
            Notification.permission === 'granted'
          ) {
            new Notification('New message on LYNQQ', { body: message.body, tag: conversationId });
          }
        }
      } else {
        void loadConversations();
      }
    });
    onMessagesRead(({ conversationId }) => {
      const clientId = Object.entries(conversationIdsRef.current).find(
        ([, id]) => id === conversationId,
      )?.[0];
      if (!clientId) return;
      setThreads((prev) =>
        prev.map((t) =>
          t.clientId === clientId
            ? {
                ...t,
                messages: t.messages.map((m) => (m.sender === 'me' ? { ...m, read: true } : m)),
              }
            : t,
        ),
      );
    });
  }, [loadConversations, mapChatMessage, onMessageReceived, onMessagesRead, user?.id, threads]);

  // Safety net: silently re-sync requests/conversations (and the open chat)
  // while the tab is visible, in case a socket event is ever missed.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadRequests({ silent: true });
      void loadConversations();
      if (showChatOverlay && activeClientId) {
        void ensureThreadLoaded(activeClientId);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loadRequests, loadConversations, ensureThreadLoaded, showChatOverlay, activeClientId]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = messageDraft.trim();
    if (!text || !activeThread) return;
    setMessageDraft('');
    try {
      const conversationId =
        conversationIdsRef.current[activeThread.clientId] ??
        (await ensureThreadLoaded(activeThread.clientId));
      if (!conversationId) throw new Error('Could not open this conversation.');
      const { message } = await sendChatMessage(conversationId, text);
      const mapped = mapChatMessage(message);
      setThreads((prev) =>
        prev.map((t) =>
          t.clientId === activeThread.clientId && !t.messages.some((m) => m.id === mapped.id)
            ? { ...t, messages: [...t.messages, mapped] }
            : t,
        ),
      );
    } catch (error: unknown) {
      setRequestsError(
        error instanceof Error ? error.message : 'Could not send your message.',
      );
      setMessageDraft(text);
    }
  };

  const toggleLike = async (postId: string) => {
    const previous = posts.find((post) => post.id === postId);
    if (!previous || likeInFlight.current.has(postId)) return;
    likeInFlight.current.add(postId);
    setFeedActionError('');

    const nextLiked = !previous.liked;
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId
          ? {
            ...post,
            liked: nextLiked,
            likes: Math.max(0, post.likes + (nextLiked ? 1 : -1)),
          }
          : post,
      ),
    );

    try {
      const result = await togglePostLike(postId);
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? { ...post, liked: result.liked, likes: result.likeCount }
            : post,
        ),
      );
    } catch (error: unknown) {
      setPosts((prev) => prev.map((post) => (post.id === postId ? previous : post)));
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not update the like.',
      );
    } finally {
      likeInFlight.current.delete(postId);
    }
  };

  const toggleBookmark = async (postId: string) => {
    const previous = posts.find((post) => post.id === postId);
    if (!previous || bookmarkInFlight.current.has(postId)) return;
    bookmarkInFlight.current.add(postId);
    setFeedActionError('');

    const nextBookmarked = !previous.bookmarked;
    setPosts((prev) =>
      prev.map((post) =>
        post.id === postId ? { ...post, bookmarked: nextBookmarked } : post,
      ),
    );

    try {
      const result = await togglePostBookmark(postId);
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId ? { ...post, bookmarked: result.bookmarked } : post,
        ),
      );
    } catch (error: unknown) {
      setPosts((prev) => prev.map((post) => (post.id === postId ? previous : post)));
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not update the bookmark.',
      );
    } finally {
      bookmarkInFlight.current.delete(postId);
    }
  };

  const handleAddComment = async (postId: string) => {
    const text = commentDraft.trim();
    if (!text || commentSubmitting.current) return;
    commentSubmitting.current = true;
    setFeedActionError('');

    try {
      const { comment } = await addPostComment(postId, text);
      setPosts((prev) =>
        prev.map((post) => {
          if (post.id !== postId) return post;
          // The realtime broadcast may have already inserted this comment.
          if (post.comments.some((c) => c.id === comment.id)) return post;
          return {
            ...post,
            comments: [
              ...post.comments,
              {
                id: comment.id,
                author: comment.author.name,
                authorId: comment.author.id,
                timeAgo: 'Just now',
                text: comment.body,
              },
            ],
          };
        }),
      );
      setCommentDraft('');
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not post your comment.',
      );
    } finally {
      commentSubmitting.current = false;
    }
  };

  const handleDeleteComment = async (postId: string, commentId: string) => {
    setFeedActionError('');
    try {
      await deletePostComment(postId, commentId);
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? { ...post, comments: post.comments.filter((comment) => comment.id !== commentId) }
            : post,
        ),
      );
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not delete the comment.',
      );
    }
  };

  const handleSharePost = async (post: InsightPost) => {
    setFeedActionError('');
    const shareUrl = `${window.location.origin}/?post=${post.id}`;
    let channel: 'native' | 'copy' | undefined;
    try {
      if (navigator.share) {
        await navigator.share({ title: post.title, text: post.excerpt, url: shareUrl });
        channel = 'native';
      } else {
        await navigator.clipboard.writeText(shareUrl);
        channel = 'copy';
        setEngagementNotice('Link copied to clipboard.');
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.name === 'AbortError') return;
      setFeedActionError('Could not share this post. Copy the link from your address bar instead.');
      return;
    }
    if (!channel || !isRealId(post.id)) return;
    const previousShares = post.shares ?? 0;
    setPosts((prev) =>
      prev.map((item) => (item.id === post.id ? { ...item, shares: previousShares + 1 } : item)),
    );
    try {
      const result = await sharePost(post.id, channel);
      setPosts((prev) =>
        prev.map((item) => (item.id === post.id ? { ...item, shares: result.shareCount } : item)),
      );
    } catch {
      setPosts((prev) =>
        prev.map((item) => (item.id === post.id ? { ...item, shares: previousShares } : item)),
      );
    }
  };

  const handleLoadEarlierComments = async (post: InsightPost) => {
    const first = post.comments[0];
    if (!first) return;
    setFeedActionError('');
    try {
      const page = await fetchPostComments(post.id, { before: first.id, limit: 20 });
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? {
                ...item,
                comments: [
                  ...page.items.map((comment) => ({
                    id: comment.id,
                    author: comment.author.name,
                    authorId: comment.author.id,
                    timeAgo: formatRelativeTime(comment.createdAt),
                    text: comment.body,
                    edited: Boolean(comment.editedAt),
                  })),
                  ...item.comments,
                ],
                hasMoreComments: page.nextCursor !== null,
                commentsCursor: page.nextCursor,
              }
            : item,
        ),
      );
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not load earlier comments.',
      );
    }
  };

  const handleEditComment = async (postId: string, commentId: string) => {
    const text = editCommentDraft.trim();
    if (!text) return;
    setFeedActionError('');
    try {
      const { comment } = await editPostComment(postId, commentId, text);
      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? {
                ...post,
                comments: post.comments.map((item) =>
                  item.id === commentId ? { ...item, text: comment.body, edited: true } : item,
                ),
              }
            : post,
        ),
      );
      setEditingCommentId(null);
      setEditCommentDraft('');
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not edit the comment.',
      );
    }
  };

  // Live engagement: counts update for EVERY viewer instantly; the author
  // additionally gets a toast. New comments appear live in open panels.
  useEffect(() => {
    onPostEngagement((event) => {
      const { postId, type, counts, comment, commentId, postAuthorId, actorId } = event;
      setPosts((prev) =>
        prev.map((post) => {
          if (post.id !== postId) return post;
          let next = post;
          if (counts) {
            next = {
              ...next,
              likes: counts.likeCount,
              commentCount: counts.commentCount,
              shares: counts.shareCount,
            };
          }
          if (type === 'comment' && comment && !next.comments.some((c) => c.id === comment.id)) {
            next = {
              ...next,
              comments: [
                ...next.comments,
                {
                  id: comment.id,
                  authorId: comment.author.id,
                  author: comment.author.name,
                  text: comment.body,
                  timeAgo: 'now',
                  edited: false,
                },
              ],
            };
          }
          if (type === 'comment-deleted' && commentId) {
            next = {
              ...next,
              comments: next.comments.filter((c) => c.id !== commentId),
            };
          }
          return next;
        }),
      );
      if (postAuthorId && postAuthorId === user?.id && actorId !== user?.id) {
        setEngagementNotice(
          type === 'like'
            ? 'Someone liked your post.'
            : type === 'comment'
              ? 'Someone commented on your post.'
              : type === 'share'
                ? 'Someone shared your post.'
                : type === 'bookmark'
                  ? 'Someone saved your post.'
                  : '',
        );
      }
    });
  }, [onPostEngagement, user?.id]);

  useEffect(() => {
    if (!engagementNotice) return;
    const timer = window.setTimeout(() => setEngagementNotice(''), 4000);
    return () => window.clearTimeout(timer);
  }, [engagementNotice]);

  // Scheduled-session reminders (15 min before / join window opens).
  useEffect(() => {
    onSessionReminder(({ kind }) => {
      setEngagementNotice(
        kind === 'join-window-open'
          ? 'A session room is now open — join from Booking Requests.'
          : 'A booked session starts in 15 minutes.',
      );
      void loadRequests({ silent: true });
    });
  }, [loadRequests, onSessionReminder]);

  useEffect(() => {
    if (!messageToast) return;
    const timer = window.setTimeout(() => setMessageToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [messageToast]);

  const handleDeletePost = async (postId: string) => {
    if (!window.confirm('Delete this post permanently? This cannot be undone.')) return;
    setFeedActionError('');
    try {
      await deletePost(postId);
      setPosts((prev) => prev.filter((post) => post.id !== postId));
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not delete the post.',
      );
    }
  };

  const openComposer = (mode: ComposerMode = 'post') => {
    setComposerMode(mode);
    setPublishError('');
    setShowComposer(true);
  };

  const handlePublish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isPublishing) return;

    const isDemoMode = composerMode === 'demo';
    const title = newTitle.trim();
    const body = newBody.trim();

    if (title.length < 3) {
      setPublishError('Add a title of at least 3 characters.');
      return;
    }
    if (body.length < 10) {
      setPublishError('Write at least 10 characters for the post.');
      return;
    }

    // Validate attachments
    if (attachments.length > 10) {
      setPublishError('You can upload up to 10 media items per post.');
      return;
    }

    for (const attachment of attachments) {
      if (attachment.isReading) {
        setPublishError('Wait for all media to finish loading before publishing.');
        return;
      }
      if (attachment.metaError) {
        setPublishError(attachment.metaError);
        return;
      }
    }

    // Separate images and videos
    const images = attachments.filter((a) => a.type === 'image').map((a) => a.file);
    const videos = attachments.filter((a) => a.type === 'video').map((a) => a.file);

    // Demo consultations are video-only and live on the mentor profile.
    if (isDemoMode && videos.length === 0) {
      setPublishError('Upload a demo consultation video to publish.');
      return;
    }

    setPublishError('');
    setIsPublishing(true);

    try {
      const hasVideos = videos.length > 0;
      const created = await createPost({
        title,
        body,
        sector: newSector,
        kind: hasVideos ? 'video' : 'insight',
        // Composer posts go to the public feed; demo videos stay on the profile.
        videoPlacement: isDemoMode ? 'profile' : 'feed',
        images: !isDemoMode && images.length > 0 ? images : undefined,
        videos: videos.length > 0 ? videos : undefined,
      });

      mergePosts([created]);
      if (isDemoMode) {
        // Keep the mentor on their profile and surface the new demo video.
        setProfileContentFilter('demos');
      } else {
        setActiveTab('feed');
      }
      setNewTitle('');
      setNewBody('');
      setAttachments([]);
      setComposerMode('post');
      setShowComposer(false);
    } catch (error: unknown) {
      // Check if it's an authentication error (401)
      if (error instanceof Error) {
        const isAuthError = error.message.includes('Invalid or expired') ||
          error.message.includes('token') ||
          error.message.includes('Unauthorized');

        if (isAuthError) {
          setPublishError(
            'Your session has expired. Please refresh the page or log in again to continue.'
          );
        } else {
          setPublishError(error.message);
        }
      } else {
        setPublishError('Could not publish your post.');
      }
    } finally {
      setIsPublishing(false);
    }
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
      className={`min-h-[100dvh] bg-fixed flex flex-col transition-colors duration-200 ${isDark ? 'bg-lynqq-hero-dark text-white' : 'bg-lynqq-hero-light text-[#0A131A]'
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
                { key: 'feed', label: 'Home' },
                { key: 'requests', label: `Requests & Chat${pendingCount ? ` (${pendingCount})` : ''}` },
                { key: 'earnings', label: 'Earnings' },
                { key: 'profile', label: 'Profile' },
              ] as const
            ).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${activeTab === item.key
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
              className={`min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${isDark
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
              onClick={() => openComposer('post')}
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
              className={`min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${isDark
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
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0 ${req.status === 'Pending'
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
                        {req.slot} · Rs {req.ratePerMinute}/min
                        {req.status === 'Completed'
                          ? ` · ${req.billedMinutes} min · Rs ${req.fee}`
                          : ''}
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
                          openClientMessage(req.memberId, req.clientName, req.clientInitials, req.clientRole)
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
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void loadPosts({ silent: true })}
                      disabled={isRefreshingFeed}
                      className="text-xs font-semibold text-slate-500 dark:text-slate-400 hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                    >
                      {isRefreshingFeed ? 'Refreshing…' : 'Refresh'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openComposer('post')}
                      className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline cursor-pointer"
                    >
                      + Share insight
                    </button>
                  </div>
                </div>

                {feedActionError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300"
                  >
                    {feedActionError}
                  </div>
                )}

                {engagementNotice && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                  >
                    {engagementNotice}
                  </div>
                )}

                {messageToast && (
                  <button
                    type="button"
                    role="status"
                    onClick={() => {
                      setMessageToast(null);
                      setActiveClientId(messageToast.clientId);
                      setRequestsSubTab('messages');
                      setActiveTab('requests');
                      setShowChatOverlay(true);
                    }}
                    className="fixed inset-x-4 bottom-24 z-[90] mx-auto max-w-md rounded-2xl border border-[#0070FF]/40 bg-[#0A131A] px-4 py-3 text-left text-xs font-medium text-white shadow-xl cursor-pointer sm:inset-x-auto sm:right-6 sm:bottom-6 sm:w-80"
                  >
                    <span className="block font-semibold">New message from {messageToast.name}</span>
                    <span className="mt-0.5 block truncate text-white/70">{messageToast.text}</span>
                  </button>
                )}

                {feedStatus === 'loading' && posts.length === 0 && (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-slate-800 bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Loading your published insights…
                  </div>
                )}

                {feedStatus === 'error' && posts.length === 0 && (
                  <div className="rounded-3xl border border-rose-500/25 bg-rose-500/5 p-6 text-center space-y-3">
                    <p className="text-sm text-rose-600 dark:text-rose-300">
                      {feedError || 'Could not load insights right now.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadPosts()}
                      className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                    >
                      Try again
                    </button>
                  </div>
                )}

                {filteredPosts.map((post) => {
                  const author = expertMap.get(post.expertId) ?? insightPostAuthor(post);
                  const isExpanded = expandedPostId === post.id;

                  return (
                    <article
                      key={post.id}
                      className="rounded-3xl border border-[#0A131A]/20 dark:border-white/10 bg-white dark:bg-[#0B1020] p-5 sm:p-6 shadow-sm hover:shadow-[0_8px_24px_rgba(10,19,26,0.08)] dark:hover:shadow-none transition-all duration-200 space-y-4 group"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/10">
                            <ExpertAvatar
                              variant={author.portraitVariant}
                              avatarUrl={author.avatarUrl}
                              alt={author.name}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate">
                                {post.expertId === 'exp-1' ? mentorName : author.name}
                              </span>
                              {post.authorVerified && (
                                <BadgeCheck className="w-3.5 h-3.5 text-[#0070FF] shrink-0" aria-hidden="true" />
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {post.expertId === 'exp-1' ? mentorRole : `${author.role}${author.company && author.company !== 'Independent' ? ` · ${author.company}` : ''}`}
                            </p>
                          </div>
                        </div>

                        <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0 pt-0.5">
                          {post.timeLabel}
                        </span>
                      </div>

                      <div>
                        <h3 className="font-display text-base font-bold text-[#0A131A] dark:text-white leading-tight">
                          {post.title}
                        </h3>
                        <div className="mt-1.5 text-sm text-[#0A131A]/90 dark:text-slate-200 leading-relaxed">
                          <p className="whitespace-pre-wrap">
                            {(() => {
                              const isExpanded = expandedDescriptions.has(post.id);
                              const maxLength = 300;
                              const needsTruncation = post.excerpt.length > maxLength;

                              if (!needsTruncation || isExpanded) {
                                return post.excerpt;
                              }

                              // Find last space before maxLength to avoid cutting words
                              const truncateAt = post.excerpt.lastIndexOf(' ', maxLength);
                              const truncated = post.excerpt.slice(0, truncateAt > 0 ? truncateAt : maxLength);
                              return `${truncated}...`;
                            })()}
                          </p>
                          {post.excerpt.length > 300 && (
                            <button
                              onClick={() => {
                                setExpandedDescriptions((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(post.id)) {
                                    next.delete(post.id);
                                  } else {
                                    next.add(post.id);
                                  }
                                  return next;
                                });
                              }}
                              className="mt-1 text-sm font-medium text-[#6366f1] hover:text-[#4f46e5] dark:text-[#818cf8] dark:hover:text-[#a5b4fc] transition-colors"
                            >
                              {expandedDescriptions.has(post.id) ? 'Show less' : 'Show more'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Media: carousel for multiple items, or legacy single media */}
                      {post.mediaUrls && post.mediaUrls.length > 0 ? (
                        <PostMediaCarousel
                          mediaUrls={post.mediaUrls}
                          mediaTypes={post.mediaTypes ?? []}
                          mediaThumbnails={post.mediaThumbnails ?? []}
                          mediaDurations={post.mediaDurations ?? []}
                          altText={post.title}
                          autoplayVideos={true}
                          className="rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/10"
                        />
                      ) : (
                        <div className="relative rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/10 bg-black">
                          {post.kind === 'video' && post.videoUrl ? (
                            <video
                              ref={(el) => {
                                if (!el) return;
                                const observer = new IntersectionObserver(
                                  (entries) => {
                                    entries.forEach((entry) => {
                                      if (entry.isIntersecting) {
                                        el.play().catch(() => { });
                                      } else {
                                        el.pause();
                                      }
                                    });
                                  },
                                  { threshold: 0.5 }
                                );
                                observer.observe(el);
                                return () => observer.disconnect();
                              }}
                              src={post.videoUrl}
                              poster={post.videoThumbnailUrl ?? undefined}
                              controls
                              playsInline
                              muted
                              loop
                              preload="metadata"
                              className="w-full max-h-[400px] object-cover"
                            />
                          ) : post.imageUrl ? (
                            <img
                              src={post.imageUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="w-full max-h-[400px] object-cover"
                            />
                          ) : null}
                        </div>
                      )}

                      {post.kind === 'video' && !post.videoUrl && post.videoDuration && (
                        <div className="rounded-2xl border border-[#0A131A]/15 dark:border-white/10 bg-[#0B1020]/50 p-4 flex items-center gap-3.5">
                          <span className="w-10 h-10 rounded-full bg-[#0070FF]/10 text-[#0070FF] dark:text-[#66B2FF] flex items-center justify-center shrink-0">
                            <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#0A131A] dark:text-white">
                              Video
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {post.videoPlacement === 'profile' ? 'Demo consultation' : 'Published from your mentor studio'}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-[#0A131A]/5 dark:bg-white/10 text-[11px] font-semibold tabular-nums text-[#0A131A] dark:text-white">
                            {post.videoDuration}
                          </span>
                        </div>
                      )}

                      <div className="pt-1 border-t border-[#0A131A]/10 dark:border-white/10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => toggleLike(post.id)}
                            className={`min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium tabular-nums transition-colors cursor-pointer ${post.liked
                              ? 'bg-[#0070FF]/15 text-[#0070FF] dark:text-[#66B2FF]'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-[#0A131A]/5 dark:hover:bg-white/5'
                              }`}
                          >
                            <Heart className={`w-4 h-4 ${post.liked ? 'fill-current' : ''}`} aria-hidden="true" />
                            <span>{post.likes}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedPostId(isExpanded ? null : post.id)}
                            className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-[#0A131A]/5 dark:hover:bg-white/5 tabular-nums transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" aria-hidden="true" />
                            <span>{post.commentCount ?? post.comments.length}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSharePost(post)}
                            aria-label="Share post"
                            className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-[#0A131A]/5 dark:hover:bg-white/5 tabular-nums transition-colors cursor-pointer"
                          >
                            <Share2 className="w-4 h-4" aria-hidden="true" />
                            <span>{post.shares ?? 0}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {post.expertId === user?.id && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePost(post.id)}
                              aria-label="Delete post"
                              className="min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => toggleBookmark(post.id)}
                            aria-label={post.bookmarked ? 'Remove bookmark' : 'Save post'}
                            className={`min-h-[38px] min-w-[38px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${post.bookmarked
                              ? 'text-[#0070FF] dark:text-[#66B2FF] bg-[#0070FF]/15'
                              : 'text-slate-500 dark:text-slate-400 hover:bg-[#0A131A]/5 dark:hover:bg-white/5'
                              }`}
                          >
                            <Bookmark className={`w-4 h-4 ${post.bookmarked ? 'fill-current' : ''}`} />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-3 border-t border-[#0A131A]/10 dark:border-white/10 space-y-3">
                          {post.hasMoreComments && (
                            <button
                              type="button"
                              onClick={() => void handleLoadEarlierComments(post)}
                              className="text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:underline cursor-pointer"
                            >
                              Load earlier comments
                            </button>
                          )}
                          {post.comments.map((comment) => (
                            <div key={comment.id} className="rounded-2xl bg-[#0A131A]/5 dark:bg-white/5 px-4 py-3 text-sm">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                                    <span className="font-semibold text-[#0A131A] dark:text-white">{comment.author}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{comment.timeAgo}</span>
                                    {comment.edited && <span>(edited)</span>}
                                  </div>
                                  {editingCommentId === comment.id ? (
                                    <div className="mt-2 flex items-center gap-2">
                                      <input
                                        type="text"
                                        value={editCommentDraft}
                                        onChange={(e) => setEditCommentDraft(e.target.value)}
                                        className="flex-1 min-h-[36px] px-3 rounded-full border border-[#0A131A]/20 dark:border-white/10 bg-white dark:bg-[#0C152B] text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => void handleEditComment(post.id, comment.id)}
                                        className="min-h-[36px] px-3.5 rounded-full bg-[#0A131A] dark:bg-white text-white dark:text-[#0A131A] text-xs font-semibold hover:opacity-90 cursor-pointer"
                                      >
                                        Save
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingCommentId(null)}
                                        className="min-h-[36px] px-3 text-xs font-medium text-slate-500 dark:text-slate-400 cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  ) : (
                                    <p className="mt-1 text-slate-700 dark:text-slate-300">{comment.text}</p>
                                  )}
                                </div>
                                {comment.authorId && comment.authorId === user?.id && editingCommentId !== comment.id && (
                                  <div className="flex items-center shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingCommentId(comment.id);
                                        setEditCommentDraft(comment.text);
                                      }}
                                      aria-label="Edit comment"
                                      className="min-h-[30px] min-w-[30px] rounded-full flex items-center justify-center text-slate-400 hover:text-[#0070FF] hover:bg-[#0070FF]/10 cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteComment(post.id, comment.id)}
                                      aria-label="Delete comment"
                                      className="min-h-[30px] min-w-[30px] rounded-full flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          ))}
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder="Reply as mentor..."
                              className="flex-1 min-h-[42px] px-4 rounded-full border border-[#0A131A]/20 dark:border-white/10 bg-white dark:bg-[#0C152B] text-sm text-[#0A131A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF]"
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

                {filteredPosts.length === 0 && feedStatus !== 'loading' && (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-slate-800 p-8 text-center space-y-3">
                    <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                      {posts.length === 0 ? 'No posts in the community feed yet' : 'No insights match your search'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {posts.length === 0
                        ? 'Be the first to share a framework, teardown, or demo consultation with the community.'
                        : 'Try a different search term.'}
                    </p>
                    {posts.length === 0 && (
                      <button
                        type="button"
                        onClick={() => openComposer('post')}
                        className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                      >
                        Create the first insight
                      </button>
                    )}
                  </div>
                )}

                {nextCursor && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => void loadMorePosts()}
                      disabled={isLoadingMore}
                      className="min-h-[42px] px-6 rounded-full border border-[#0A131A]/30 dark:border-white/15 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {isLoadingMore ? 'Loading…' : 'Load more insights'}
                    </button>
                  </div>
                )}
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
                    onClick={() => void handleToggleAvailability()}
                    aria-pressed={availableNow}
                    className={`w-full min-h-[42px] px-4 rounded-2xl border text-xs font-semibold flex items-center justify-between cursor-pointer ${availableNow
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'border-[#0A131A]/20 dark:border-white/15 bg-slate-100 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                  >
                    <span>{availableNow ? 'Accepting 1-on-1 Bookings' : 'Bookings Paused'}</span>
                    <span className="tabular-nums">Rs {perMinuteRate}/min</span>
                  </button>
                  {availabilityError && (
                    <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                      {availabilityError}
                    </p>
                  )}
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
                  className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-all cursor-pointer ${requestsSubTab === 'bookings'
                    ? 'bg-lynqq-cta-gradient text-[#0A131A] shadow-xs'
                    : 'text-[#0A131A]/70 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white'
                    }`}
                >
                  Booking Requests {pendingCount > 0 ? `(${pendingCount})` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setRequestsSubTab('messages')}
                  className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-all cursor-pointer ${requestsSubTab === 'messages'
                    ? 'bg-lynqq-cta-gradient text-[#0A131A] shadow-xs'
                    : 'text-[#0A131A]/70 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white'
                    }`}
                >
                  Messages ({threads.length})
                  {unreadMessageCount > 0 && (
                    <span className="ml-1 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums align-middle">
                      {unreadMessageCount > 9 ? '9+' : unreadMessageCount}
                    </span>
                  )}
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
                      className={`px-3.5 py-2 min-h-[38px] rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${requestStatusFilter === status
                        ? 'bg-[#0070FF] text-white border border-[#0070FF]'
                        : 'bg-white dark:bg-slate-900 border border-[#0A131A]/25 dark:border-slate-800 text-[#0A131A] dark:text-slate-300 hover:border-[#0A131A]/60 dark:hover:text-white dark:hover:bg-slate-800'
                        }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>

                {requestsError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-300"
                  >
                    {requestsError}
                  </div>
                )}

                {requestsStatus === 'loading' && requests.length === 0 && (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-slate-800 bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Loading booking requests…
                  </div>
                )}

                {requestsStatus === 'ready' && filteredRequests.length === 0 && (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-slate-800 bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    No booking requests match this view yet.
                  </div>
                )}

                <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="Client booking requests">
                  {filteredRequests.map((req) => {
                    const linked = consultationsRef.current.get(req.id);
                    const canJoin = linked
                      ? isJoinWindowOpen(linked, meetingClock)
                      : req.canJoin;
                    return (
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
                              Rs {req.ratePerMinute}/min
                            </span>
                          </div>

                          <div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-[#0070FF] dark:text-[#66B2FF]" aria-hidden="true" />
                            <span>
                              {req.slot} · {req.status}
                              {req.status === 'Completed'
                                ? ` · ${req.billedMinutes} min · Rs ${req.fee}`
                                : ''}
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
                            <>
                              {canJoin && (
                                <button
                                  type="button"
                                  onClick={() => handleJoinRequest(req.id)}
                                  className="flex-1 min-h-[42px] rounded-full bg-[#0070FF] text-white text-xs font-semibold hover:brightness-110 cursor-pointer inline-flex items-center justify-center gap-1.5"
                                >
                                  <Video className="w-3.5 h-3.5" aria-hidden="true" />
                                  Join Room
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleUpdateRequestStatus(req.id, 'Completed')}
                                className="flex-1 min-h-[42px] rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/20 cursor-pointer"
                              >
                                Mark Completed
                              </button>
                              {!canJoin && (
                                <button
                                  type="button"
                                  onClick={() => void handleCancelRequest(req.id)}
                                  className="min-h-[42px] px-4 rounded-full border border-rose-500/35 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                                >
                                  Cancel session
                                </button>
                              )}
                            </>
                          )}
                          {linked?.recording.status === 'ready' && linked.recording.url && (
                            <button
                              type="button"
                              onClick={() =>
                                setMentorRecordingViewer({ id: linked.id, url: linked.recording.url! })
                              }
                              className="min-h-[42px] px-4 rounded-full border border-[#0070FF]/40 text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:bg-[#0070FF]/10 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Video className="h-3.5 w-3.5" aria-hidden="true" />
                              Recording
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              openClientMessage(req.memberId, req.clientName, req.clientInitials, req.clientRole)
                            }
                            className="min-h-[42px] px-4 rounded-full border border-[#0A131A]/40 dark:border-slate-700 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] transition-colors cursor-pointer"
                          >
                            Message
                          </button>
                        </div>
                      </article>
                    );
                  })}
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
                  {sortedThreads.map((thread) => {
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
                        {walletStatus === 'loading' ? 'Rs …' : `Rs ${availableBalance.toLocaleString('en-US')}`}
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


              {/* Payout methods (server-backed; details encrypted at rest) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base sm:text-lg font-bold text-[#0A131A] dark:text-white">
                    Payout methods
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setAddMethodError('');
                      setShowAddPayoutModal(true);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#0070FF] px-3.5 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add bank / card
                  </button>
                </div>
                {payoutMethods.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No payout method yet. Add your bank account or UPI ID so withdrawals can be paid out.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {payoutMethods.map((method) => (
                      <div
                        key={method.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-[#0A131A]/12 dark:border-white/10 bg-white/80 dark:bg-white/[0.04] px-4 py-3"
                      >
                        <button
                          type="button"
                          onClick={() => setPayoutMethodId(method.id)}
                          aria-pressed={payoutMethodId === method.id}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                        >
                          <span
                            className={`h-2.5 w-2.5 shrink-0 rounded-full border-2 ${
                              payoutMethodId === method.id
                                ? 'border-[#0070FF] bg-[#0070FF]'
                                : 'border-slate-400 bg-transparent'
                            }`}
                            aria-hidden="true"
                          />
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-[#0A131A] dark:text-white">
                              {method.label}
                            </span>
                            <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                              {method.eta}
                              {payoutMethodId === method.id ? ' · Active' : ''}
                            </span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemovePayoutMethod(method.id)}
                          aria-label={`Remove ${method.label}`}
                          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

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

                {walletStatus === 'error' && walletError && (
                  <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                    {walletError}
                  </p>
                )}
                {walletStatus === 'ready' && visibleTransactions.length === 0 && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No session earnings yet. Completed 1-on-1 sessions will appear here.
                  </p>
                )}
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
                          className={`w-2 h-2 rounded-full ${tx.status === 'Settled' || tx.status === 'Completed'
                            ? 'bg-[#A6F750]'
                            : tx.status === 'Rejected'
                              ? 'bg-rose-500'
                              : 'bg-amber-400'
                            }`}
                        />
                      </span>

                      <p
                        className={`font-display text-sm font-bold tabular-nums text-right shrink-0 min-w-[82px] ${tx.type === 'session'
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

              {/* Centered Floating Availability & Rate Pill + online/offline toggle */}
              <div className="absolute left-1/2 -translate-x-1/2 bottom-0 z-10 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowAvailabilityModal(true)}
                  className="min-h-[44px] pl-1.5 pr-5 py-1.5 rounded-full bg-white dark:bg-[#0E162B] border border-[#0A131A]/20 dark:border-white/18 shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] inline-flex items-center gap-2.5 text-xs font-semibold text-[#0A131A] dark:text-white hover:scale-[1.02] active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
                  </span>
                  <span>
                    Availability · {perMinuteRate > 0 ? `Rs ${perMinuteRate}/min` : 'Set your rate'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleAvailability()}
                  aria-pressed={availableNow}
                  aria-label={availableNow ? 'You are online. Tap to go offline.' : 'You are offline. Tap to go online.'}
                  title={availableNow ? 'Online — tap to go offline' : 'Offline — tap to go online'}
                  className={`min-h-[44px] px-3.5 py-1.5 rounded-full border shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer ${
                    availableNow
                      ? 'bg-white dark:bg-[#0E162B] border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                      : 'bg-white dark:bg-[#0E162B] border-[#0A131A]/20 dark:border-white/18 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <span
                    className={`relative flex h-2.5 w-2.5 ${
                      availableNow ? '' : 'opacity-70'
                    }`}
                    aria-hidden="true"
                  >
                    {availableNow && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                        availableNow ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
                      }`}
                    />
                  </span>
                  {availableNow ? 'Online' : 'Offline'}
                </button>
              </div>
            </div>

            {availabilityError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {availabilityError}
              </p>
            )}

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

              {mentorApplication && (
                <p className="inline-flex items-start gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Instant sessions only — toggle Online to accept calls.</span>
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

              <button
                type="button"
                onClick={() => {
                  if (mentorRating && mentorRating.ratingsCount > 0) setShowOwnReviews(true);
                }}
                disabled={!mentorRating || mentorRating.ratingsCount === 0}
                className="px-2 py-1 rounded-2xl hover:opacity-80 transition-opacity cursor-pointer disabled:cursor-default"
                aria-label={
                  mentorRating && mentorRating.ratingsCount > 0
                    ? 'View your reviews'
                    : 'No ratings yet'
                }
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums inline-flex items-center gap-1 justify-center">
                  {mentorRating && mentorRating.ratingsCount > 0 ? (
                    <>
                      <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                      {mentorRating.averageRating.toFixed(1)}
                    </>
                  ) : (
                    '—'
                  )}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">
                  Rating{mentorRating && mentorRating.ratingsCount > 0 ? ` · ${mentorRating.ratingsCount}` : ''}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setShowAvailabilityModal(true)}
                className="px-2 py-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {perMinuteRate > 0 ? `Rs ${perMinuteRate}` : '—'}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Per Minute</p>
              </button>
            </div>

            {/* Own reviews overlay (opened from the Rating stat) */}
            {showOwnReviews && mentorRating && (
              <div
                className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
                role="dialog"
                aria-modal="true"
                aria-label="Your reviews"
                onClick={() => setShowOwnReviews(false)}
              >
                <div
                  className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-white/10 p-5 shadow-xl"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                        Your reviews
                      </h2>
                      <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
                        <Star className="h-4 w-4 fill-amber-400 text-amber-400" aria-hidden="true" />
                        <span className="font-semibold tabular-nums">
                          {mentorRating.averageRating.toFixed(1)}
                        </span>
                        · {mentorRating.ratingsCount}{' '}
                        {mentorRating.ratingsCount === 1 ? 'rating' : 'ratings'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowOwnReviews(false)}
                      aria-label="Close reviews"
                      className="w-10 h-10 shrink-0 rounded-full border border-[#0A131A]/20 dark:border-white/15 flex items-center justify-center text-[#0A131A] dark:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-4 space-y-3">
                    {mentorRating.reviews.map((review) => (
                      <article
                        key={review.id}
                        className="rounded-2xl border border-[#0A131A]/12 dark:border-white/10 bg-slate-50 dark:bg-white/[0.04] p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0A131A] dark:text-white">
                            {review.memberName}
                          </p>
                          <span
                            className="flex items-center gap-0.5 shrink-0"
                            aria-label={`${review.rating} of 5 stars`}
                          >
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`h-3.5 w-3.5 ${
                                  star <= review.rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-slate-300 dark:text-white/25'
                                }`}
                                aria-hidden="true"
                              />
                            ))}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
                          Session · {formatSessionTime(review.sessionAt ?? review.createdAt)}
                        </p>
                        {review.comment && (
                          <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                            {review.comment}
                          </p>
                        )}
                      </article>
                    ))}
                    {mentorRating.reviews.length === 0 && (
                      <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                        No reviews yet.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Content Type Dropdown + 2-Col Mentor Content Grid */}
            <div className="space-y-3.5 pt-1">
              <div className="flex items-center justify-between gap-3 relative">
                <h2 className="font-display text-lg text-[#0A131A] dark:text-white">
                  {profileContentFilter === 'posts' ? (
                    <span className="font-bold">Posts</span>
                  ) : (
                    <span className="font-bold">Demo Consulting Videos</span>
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
                      {profileContentFilter === 'posts' ? 'Posts' : 'Demo Consulting Videos'}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${contentDropdownOpen ? 'rotate-180' : ''
                        }`}
                      aria-hidden="true"
                    />
                  </button>

                  {contentDropdownOpen && (
                    <div
                      role="listbox"
                      aria-label="Filter mentor content"
                      className="absolute right-0 mt-2 w-52 rounded-2xl bg-white dark:bg-[#0D1426] border border-[#0A131A]/20 dark:border-white/15 shadow-xl p-1.5 z-30 space-y-0.5"
                    >
                      {(
                        [
                          { key: 'posts', label: 'Posts' },
                          { key: 'demos', label: 'Demo Consulting Videos' },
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
                            className={`w-full min-h-[38px] px-3 rounded-xl text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${isSelected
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

              <div className={profileContentFilter === 'posts' ? 'space-y-4' : 'grid grid-cols-2 gap-3.5'}>
                {/* Demo Consulting Videos: card-sized upload tile + uploaded demos */}
                {profileContentFilter === 'demos' && (
                  <>
                    <button
                      type="button"
                      onClick={() => openComposer('demo')}
                      className="relative aspect-[3/4] rounded-[24px] overflow-hidden border-2 border-dashed border-[#0070FF]/45 dark:border-[#73EBFF]/35 bg-[#0070FF]/[0.05] dark:bg-[#73EBFF]/[0.05] text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] flex flex-col items-center justify-center gap-3 px-4 text-center transition-colors hover:border-[#0070FF] dark:hover:border-[#73EBFF] hover:bg-[#0070FF]/[0.09] dark:hover:bg-[#73EBFF]/[0.09]"
                    >
                      <span className="w-14 h-14 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shadow-[0_6px_18px_rgba(0,112,255,0.28)] group-hover:scale-110 transition-transform">
                        <Plus className="w-6 h-6 stroke-[2.4]" aria-hidden="true" />
                      </span>
                      <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white">
                        Add demo video
                      </span>
                      <span className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                        Upload a 1–2 min clip
                        <br />
                        MP4, WebM, MOV · max 60 MB
                      </span>
                    </button>

                    {profileVideos.map((video) => (
                      <button
                        key={video.id}
                        type="button"
                        onClick={() => {
                          setIsDemoPlaying(true);
                          setActiveDemoVideo(video);
                        }}
                        className="relative aspect-[3/4] rounded-[24px] overflow-hidden border border-[#0A131A]/20 dark:border-white/[0.14] shadow-[0_6px_22px_rgba(10,19,26,0.1)] dark:shadow-none text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                      >
                        {video.thumbnailUrl ? (
                          <img
                            src={video.thumbnailUrl}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        ) : (
                          <ExpertAvatar
                            variant="elena"
                            avatarUrl={mentorPhoto}
                            alt={mentorName}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        )}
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

                    {profileVideos.length === 0 && (
                      <div className="aspect-[3/4] rounded-[24px] border border-[#0A131A]/12 dark:border-white/10 flex flex-col items-center justify-center gap-2 px-4 text-center">
                        <Video className="w-7 h-7 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                        <p className="text-xs font-semibold text-[#0A131A] dark:text-white">
                          No demo videos yet
                        </p>
                        <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                          Your uploaded demo consultations will appear here.
                        </p>
                      </div>
                    )}
                  </>
                )}

                {/* Posts: LinkedIn-style activity cards for everything published from the composer */}
                {profileContentFilter === 'posts' && (
                  <>
                    {profilePosts.map((item) => {
                      const author = expertMap.get(item.expertId) ?? insightPostAuthor(item);
                      const isOwner = item.expertId === 'exp-1';
                      return (
                        <ProfilePostCard
                          key={item.id}
                          post={item}
                          author={author}
                          authorName={isOwner ? mentorName : undefined}
                          authorRole={isOwner ? mentorRole : undefined}
                          isOwner={isOwner}
                          onLike={() => toggleLike(item.id)}
                          onOpen={() => setActiveInsightModal(item)}
                          onDelete={() => {
                            void handleDeletePost(item.id);
                          }}
                        />
                      );
                    })}

                    {profilePosts.length === 0 && (
                      <div className="rounded-2xl border border-dashed border-[#0A131A]/20 px-5 py-10 text-center dark:border-white/15">
                        <SquarePen className="mx-auto w-7 h-7 text-slate-400 dark:text-slate-500" aria-hidden="true" />
                        <p className="mt-3 text-sm font-semibold text-[#0A131A] dark:text-white">
                          No posts yet
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          Use Publish to share an insight with the community.
                        </p>
                        <button
                          type="button"
                          onClick={() => openComposer('post')}
                          className="mt-4 min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                        >
                          Create a post
                        </button>
                      </div>
                    )}
                  </>
                )}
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
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'feed'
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
              className={`relative flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'requests'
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
                onClick={() => openComposer('post')}
                aria-label="Publish insight or demo video"
                className={`w-11 h-11 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center hover:brightness-105 active:scale-95 transition-all cursor-pointer ${isDark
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
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'earnings'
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
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'profile'
                ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
                }`}
            >
              <User className={`w-5 h-5 ${activeTab === 'profile' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </div>

      {/* Publish Insight or Demo Video Modal - LinkedIn Style */}
      {showComposer && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-sm p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowComposer(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="mentor-composer-title"
        >
          <div className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#0B1020] shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {user?.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name || 'User'}
                    className="w-12 h-12 rounded-full object-cover"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#0070FF] to-[#00C2FF] flex items-center justify-center">
                    <User className="w-6 h-6 text-white" />
                  </div>
                )}
                <div>
                  <h2 id="mentor-composer-title" className="font-semibold text-[#0A131A] dark:text-white">
                    {user?.name || 'Mentor'}
                  </h2>
                  <div className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1">
                    <span>
                      {composerMode === 'demo'
                        ? 'Demo consultation · Profile only'
                        : 'Post to Anyone'}
                    </span>
                    <ChevronDown className="w-3 h-3" />
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowComposer(false)}
                className="min-h-[36px] min-w-[36px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close composer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content Area */}
            <form onSubmit={handlePublish} className="flex-1 overflow-y-auto">
              <div className="px-6 py-4 space-y-4">
                {composerMode === 'demo' && (
                  <div className="flex items-start gap-3 rounded-xl border border-[#0070FF]/25 bg-[#0070FF]/8 px-4 py-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0070FF]/15 text-[#0070FF] dark:text-[#73EBFF]">
                      <Video className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-[#0A131A] dark:text-white">
                        Add a demo consultation video
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        Upload one short clip (up to 2 minutes). It appears in the Demo Consulting
                        Videos section of your profile, not on the public feed.
                      </p>
                    </div>
                  </div>
                )}

                {/* Sector Selector - Minimal */}
                <select
                  value={newSector}
                  onChange={(e) => setNewSector(e.target.value as Sector)}
                  className="text-sm px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                >
                  <option value="Product & AI">Product &amp; AI</option>
                  <option value="Venture">Venture</option>
                  <option value="Design">Design</option>
                  <option value="Growth">Growth</option>
                </select>

                {/* Title Input */}
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={composerMode === 'demo' ? 'Demo title...' : 'Post title...'}
                  className="w-full text-lg font-semibold px-0 py-2 bg-transparent border-none text-[#0A131A] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none"
                />

                {/* Body Textarea */}
                <textarea
                  required
                  rows={8}
                  maxLength={4000}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder={
                    composerMode === 'demo'
                      ? 'What will clients learn from this demo session?'
                      : 'Share your thoughts...'
                  }
                  className="w-full px-0 py-2 bg-transparent border-none text-[#0A131A] dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none resize-none"
                />

                {/* Attachment Previews (Small Thumbnails) */}
                {attachments.length > 0 && (
                  <div className="grid grid-cols-2 gap-2 pt-2">
                    {attachments.map((attachment) => {
                      const isVideo = attachment.type === 'video';
                      return (
                        <div
                          key={attachment.id}
                          className="relative aspect-video rounded-lg overflow-hidden bg-slate-100 dark:bg-slate-800 group cursor-pointer"
                          onClick={() => {
                            const index = attachments.findIndex(a => a.id === attachment.id);
                            setCurrentAttachmentIndex(index >= 0 ? index : 0);
                            setShowAttachmentEditor(true);
                          }}
                        >
                          {attachment.preview ? (
                            isVideo ? (
                              <>
                                <video
                                  src={attachment.preview}
                                  className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                                  <Video className="w-8 h-8 text-white" />
                                </div>
                              </>
                            ) : (
                              <img
                                src={attachment.preview}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            )
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              {isVideo ? (
                                <Video className="w-8 h-8 text-slate-400" />
                              ) : (
                                <FileImage className="w-8 h-8 text-slate-400" />
                              )}
                            </div>
                          )}
                          {attachment.metaError && (
                            <div className="absolute inset-0 bg-rose-500/90 flex items-center justify-center p-2">
                              <p className="text-xs text-white text-center">{attachment.metaError}</p>
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const removed = attachments.find((a) => a.id === attachment.id);
                              if (removed?.preview) {
                                URL.revokeObjectURL(removed.preview);
                              }
                              setAttachments((prev) => prev.filter((a) => a.id !== attachment.id));
                            }}
                            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/60 hover:bg-black/80 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="w-4 h-4 text-white" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {publishError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-400"
                  >
                    <p>{publishError}</p>
                    {publishError.includes('session has expired') && (
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="mt-2 px-4 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors"
                      >
                        Refresh Page
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Hidden File Input */}
              <input
                ref={attachmentInputRef}
                type="file"
                accept={
                  composerMode === 'demo'
                    ? 'video/mp4,video/webm,video/quicktime'
                    : 'image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime'
                }
                multiple
                className="sr-only"
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? []);
                  event.target.value = '';
                  if (files.length === 0) return;
                  setPublishError('');

                  for (const file of files) {
                    if (composerMode === 'demo' && !file.type.startsWith('video/')) {
                      setPublishError('Demo consultations only accept video files.');
                      continue;
                    }
                    if (file.type.startsWith('image/')) {
                      if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(file.type)) {
                        setPublishError('Images must be JPEG, PNG, or WebP.');
                        continue;
                      }
                      if (file.size > 6 * 1024 * 1024) {
                        setPublishError('Images must be 6 MB or smaller.');
                        continue;
                      }
                      const preview = URL.createObjectURL(file);
                      setAttachments((prev) => [
                        ...prev,
                        {
                          id: crypto.randomUUID(),
                          file,
                          type: 'image',
                          preview,
                          purpose: composerMode === 'demo' ? 'profile' : 'feed',
                          durationSeconds: null,
                          metaError: '',
                          isReading: false,
                        },
                      ]);
                      // Auto-open editor after adding files
                      setTimeout(() => setShowAttachmentEditor(true), 100);
                    } else if (file.type.startsWith('video/')) {
                      if (
                        !['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)
                      ) {
                        setPublishError('Videos must be MP4, WebM, or MOV.');
                        continue;
                      }
                      if (file.size > 60 * 1024 * 1024) {
                        setPublishError('Videos must be 60 MB or smaller.');
                        continue;
                      }

                      // Probe video duration and create preview
                      const videoPreview = URL.createObjectURL(file);
                      const videoEl = document.createElement('video');
                      videoEl.preload = 'metadata';
                      videoEl.src = videoPreview;
                      const attachmentId = crypto.randomUUID();

                      const handleLoaded = () => {
                        videoEl.removeEventListener('loadedmetadata', handleLoaded);
                        const duration = videoEl.duration;
                        if (duration > 120.5) {
                          setAttachments((prev) =>
                            prev.map((a) =>
                              a.id === attachmentId
                                ? { ...a, metaError: 'Video must be 2 minutes or shorter.', isReading: false }
                                : a,
                            ),
                          );
                        } else {
                          setAttachments((prev) =>
                            prev.map((a) =>
                              a.id === attachmentId
                                ? {
                                  ...a,
                                  durationSeconds: duration,
                                  metaError: '',
                                  isReading: false,
                                }
                                : a,
                            ),
                          );
                        }
                      };
                      videoEl.addEventListener('loadedmetadata', handleLoaded);

                      setAttachments((prev) => [
                        ...prev,
                        {
                          id: attachmentId,
                          file,
                          type: 'video',
                          preview: videoPreview,
                          purpose: composerMode === 'demo' ? 'profile' : 'feed',
                          durationSeconds: null,
                          metaError: '',
                          isReading: true,
                        },
                      ]);
                      // Auto-open editor after adding files
                      setTimeout(() => setShowAttachmentEditor(true), 100);
                    }
                  }
                }}
              />

              {/* Bottom Toolbar */}
              <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-1">
                  {composerMode === 'post' && (
                    <button
                      type="button"
                      onClick={() => attachmentInputRef.current?.click()}
                      className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                      title="Add image"
                    >
                      <FileImage className="w-5 h-5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => attachmentInputRef.current?.click()}
                    className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                    title={composerMode === 'demo' ? 'Add demo video' : 'Add video'}
                  >
                    <Video className="w-5 h-5" />
                  </button>
                  {composerMode === 'post' && (
                    <button
                      type="button"
                      className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                      title="Add document"
                    >
                      <FileText className="w-5 h-5" />
                    </button>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={
                    isPublishing ||
                    !newTitle.trim() ||
                    !newBody.trim() ||
                    (composerMode === 'demo' &&
                      !attachments.some((attachment) => attachment.type === 'video'))
                  }
                  className="px-6 py-2 rounded-full bg-[#0070FF] hover:bg-[#0060DD] disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors"
                >
                  {isPublishing
                    ? composerMode === 'demo'
                      ? 'Publishing…'
                      : 'Posting…'
                    : composerMode === 'demo'
                      ? 'Publish demo'
                      : 'Post'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Attachment Editor Modal - LinkedIn Style */}
      {showAttachmentEditor && attachments.length > 0 && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAttachmentEditor(false);
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="attachment-editor-title"
        >
          <div className="w-full max-w-7xl h-[95vh] rounded-xl bg-white dark:bg-[#1a1a1a] shadow-2xl flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-700">
              <h2 id="attachment-editor-title" className="text-base font-semibold text-[#0A131A] dark:text-white">
                Editor
              </h2>
              <button
                type="button"
                onClick={() => setShowAttachmentEditor(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content Area */}
            <div className="flex-1 flex overflow-hidden">
              {/* Left: Large Preview */}
              <div className="flex-1 flex flex-col items-center justify-center bg-[#f8f9fa] dark:bg-[#0d0d0d] p-12">
                {attachments[currentAttachmentIndex] && (
                  <>
                    <div className="w-full h-full flex items-center justify-center">
                      {attachments[currentAttachmentIndex].type === 'video' && attachments[currentAttachmentIndex].preview ? (
                        <video
                          src={attachments[currentAttachmentIndex].preview}
                          controls
                          className="max-w-[400px] max-h-[400px] w-auto h-auto object-contain shadow-xl rounded-lg"
                        />
                      ) : attachments[currentAttachmentIndex].preview ? (
                        <img
                          src={attachments[currentAttachmentIndex].preview}
                          alt=""
                          className="max-w-[400px] max-h-[400px] w-auto h-auto object-contain shadow-xl rounded-lg"
                        />
                      ) : (
                        <div className="w-96 h-96 flex items-center justify-center bg-slate-200 dark:bg-slate-800 rounded-lg">
                          {attachments[currentAttachmentIndex].type === 'video' ? (
                            <Video className="w-16 h-16 text-slate-400" />
                          ) : (
                            <FileImage className="w-16 h-16 text-slate-400" />
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom Edit Toolbar (under preview) */}
                    <div className="flex items-center gap-4 mt-6">
                      <button
                        type="button"
                        className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                        title="Draw"
                      >
                        <Pencil className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                        title="Tag person"
                      >
                        <User className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors"
                        title="Add text"
                      >
                        <FileText className="w-5 h-5" />
                      </button>
                    </div>
                  </>
                )}
              </div>

              {/* Right: Thumbnail Sidebar */}
              <div className="w-72 border-l border-slate-200 dark:border-slate-700 bg-white dark:bg-[#1a1a1a] flex flex-col">
                {/* Counter */}
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-700">
                  <p className="text-sm text-slate-600 dark:text-slate-400 text-center">
                    {currentAttachmentIndex + 1} of {attachments.length}
                  </p>
                </div>

                {/* Thumbnail List */}
                <div className="flex-1 overflow-y-auto p-4">
                  <div className="space-y-3">
                    {attachments.map((attachment, index) => {
                      const isVideo = attachment.type === 'video';
                      const isActive = index === currentAttachmentIndex;
                      const isDragging = draggedIndex === index;

                      return (
                        <div
                          key={attachment.id}
                          draggable
                          onDragStart={(e) => {
                            setDraggedIndex(index);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (draggedIndex !== null && draggedIndex !== index) {
                              // Reorder attachments
                              const newAttachments = [...attachments];
                              const [movedItem] = newAttachments.splice(draggedIndex, 1);
                              newAttachments.splice(index, 0, movedItem);
                              setAttachments(newAttachments);

                              // Update current index if needed
                              if (currentAttachmentIndex === draggedIndex) {
                                setCurrentAttachmentIndex(index);
                              } else if (draggedIndex < currentAttachmentIndex && index >= currentAttachmentIndex) {
                                setCurrentAttachmentIndex(currentAttachmentIndex - 1);
                              } else if (draggedIndex > currentAttachmentIndex && index <= currentAttachmentIndex) {
                                setCurrentAttachmentIndex(currentAttachmentIndex + 1);
                              }
                            }
                            setDraggedIndex(null);
                          }}
                          onDragEnd={() => setDraggedIndex(null)}
                          onClick={() => setCurrentAttachmentIndex(index)}
                          className={`relative aspect-square rounded-lg overflow-hidden cursor-move transition-all ${isDragging ? 'opacity-50 scale-95' : ''
                            } ${isActive
                              ? 'ring-2 ring-[#0070FF] ring-offset-2 dark:ring-offset-[#1a1a1a]'
                              : 'hover:ring-2 hover:ring-slate-300 dark:hover:ring-slate-600'
                            }`}
                        >
                          {attachment.preview ? (
                            isVideo ? (
                              <>
                                <video
                                  src={attachment.preview}
                                  className="w-full h-full object-contain bg-black"
                                />
                                <div className="absolute inset-0 flex items-center justify-center bg-black/20 pointer-events-none">
                                  <Video className="w-8 h-8 text-white" />
                                </div>
                              </>
                            ) : (
                              <img
                                src={attachment.preview}
                                alt=""
                                className="w-full h-full object-contain bg-slate-50 dark:bg-slate-900"
                              />
                            )
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-slate-100 dark:bg-slate-800">
                              {isVideo ? (
                                <Video className="w-8 h-8 text-slate-400" />
                              ) : (
                                <FileImage className="w-8 h-8 text-slate-400" />
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Action Buttons in Sidebar */}
                <div className="p-4 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    className="flex-1 p-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors flex items-center justify-center"
                    title="Duplicate"
                  >
                    <FileText className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const removed = attachments[currentAttachmentIndex];
                      if (removed?.preview) {
                        URL.revokeObjectURL(removed.preview);
                      }
                      const newAttachments = attachments.filter((_, i) => i !== currentAttachmentIndex);
                      setAttachments(newAttachments);

                      // Adjust current index
                      if (newAttachments.length === 0) {
                        setShowAttachmentEditor(false);
                        setCurrentAttachmentIndex(0);
                      } else if (currentAttachmentIndex >= newAttachments.length) {
                        setCurrentAttachmentIndex(newAttachments.length - 1);
                      }
                    }}
                    className="flex-1 p-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors flex items-center justify-center"
                    title="Delete"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => attachmentInputRef.current?.click()}
                    className="flex-1 p-3 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 transition-colors flex items-center justify-center"
                    title="Add more"
                  >
                    <Plus className="w-6 h-6" />
                  </button>
                </div>
              </div>
            </div>

            {/* Bottom Footer */}
            <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-3 bg-white dark:bg-[#1a1a1a]">
              <button
                type="button"
                onClick={() => setShowAttachmentEditor(false)}
                className="px-6 py-2.5 rounded-full border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 font-semibold text-sm hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                Back
              </button>
              <button
                type="button"
                onClick={() => setShowAttachmentEditor(false)}
                className="px-7 py-2.5 rounded-full bg-[#0070FF] hover:bg-[#0060DD] text-white font-semibold text-sm transition-colors shadow-sm"
              >
                Next
              </button>
            </div>
          </div>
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
                  Availability &amp; Per-Minute Rate
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Set your live rate. Members are charged for every started minute.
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
                Per-Minute Charge (Rs)
              </label>
              <input
                id="mentor-rate-input"
                type="number"
                min={1}
                max={1000}
                step={0.5}
                value={perMinuteRate}
                onChange={(e) => {
                  setPerMinuteRate(Number(e.target.value) || 0);
                  setRateError('');
                }}
                className="w-full min-h-[44px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-[#0A131A] dark:text-white tabular-nums focus:outline-none focus:border-[#0070FF]"
              />
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                ≈ Rs {Math.round(perMinuteRate * 60)}/hr · billing stops when the member leaves
              </p>
            </div>

            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              LYNQQ is instant-only: when you are online, members can connect with you right
              away. Use the Online toggle to pause or resume.
            </p>

            {rateError && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {rateError}
              </p>
            )}

            <button
              type="button"
              onClick={() => void handleSaveRate()}
              disabled={rateSaving}
              className="w-full min-h-[46px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {rateSaving ? 'Saving…' : 'Save Rate'}
            </button>
          </div>
        </div>
      )
      }

      {/* Edit Mentor Profile Modal */}
      {
        showEditProfile && (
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
        )
      }

      {/* Insight Detail Modal */}
      {
        activeInsightModal && (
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
              {activeInsightModal.mediaUrls && activeInsightModal.mediaUrls.length > 0 ? (
                <PostMediaCarousel
                  mediaUrls={activeInsightModal.mediaUrls}
                  mediaTypes={activeInsightModal.mediaTypes ?? []}
                  mediaThumbnails={activeInsightModal.mediaThumbnails ?? []}
                  mediaDurations={activeInsightModal.mediaDurations ?? []}
                  altText={activeInsightModal.title}
                  className="rounded-2xl overflow-hidden border border-[#0A131A]/12 dark:border-white/10"
                />
              ) : activeInsightModal.videoUrl ? (
                <video
                  src={activeInsightModal.videoUrl}
                  poster={activeInsightModal.videoThumbnailUrl || undefined}
                  controls
                  playsInline
                  className="w-full max-h-72 rounded-2xl bg-black object-contain"
                />
              ) : activeInsightModal.imageUrl ? (
                <img
                  src={activeInsightModal.imageUrl}
                  alt=""
                  className="w-full max-h-72 rounded-2xl object-contain bg-slate-100 dark:bg-slate-900"
                />
              ) : null}
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {activeInsightModal.excerpt}
              </p>
            </div>
          </div>
        )
      }

      {/* Demo Video Player Modal */}
      {
        activeDemoVideo && (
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
                {activeDemoVideo.videoUrl ? (
                  <video
                    src={activeDemoVideo.videoUrl}
                    poster={activeDemoVideo.thumbnailUrl ?? undefined}
                    controls
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <>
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
                          className={`h-full bg-[#73EBFF] rounded-full transition-all duration-500 ${isDemoPlaying ? 'w-2/3' : 'w-1/3'
                            }`}
                        />
                      </div>
                    </div>
                  </>
                )}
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
        )
      }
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
      {
        showAddPayoutModal && (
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
                    { key: 'bank', label: 'Bank (ACH)' },
                    { key: 'card', label: 'Debit Card' },
                    { key: 'wallet', label: 'Wallet' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setAddMethodError('');
                      setNewMethodKind(item.key);
                    }}
                    className={`min-h-[40px] rounded-2xl border text-xs font-semibold transition-colors cursor-pointer ${newMethodKind === item.key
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
                      <div className="relative">
                        <input
                          id="bank-name"
                          type="text"
                          required
                          autoComplete="off"
                          value={bankName}
                          onChange={(e) => {
                            setBankName(e.target.value);
                            setBankListOpen(true);
                          }}
                          onFocus={() => setBankListOpen(true)}
                          onBlur={() =>
                            window.setTimeout(() => setBankListOpen(false), 150)
                          }
                          placeholder="Type or select your bank"
                          className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                        />
                        {bankListOpen &&
                          (() => {
                            const query = bankName.trim().toLowerCase();
                            const suggestions = INDIAN_BANKS.filter(
                              (bank) =>
                                bank !== 'Other Bank' &&
                                (!query || bank.toLowerCase().includes(query)),
                            );
                            if (suggestions.length === 0) return null;
                            return (
                              <ul
                                className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-2xl border border-[#0A131A]/20 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg"
                                aria-label="Bank suggestions"
                              >
                                {suggestions.map((bank) => (
                                  <li key={bank}>
                                    <button
                                      type="button"
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        setBankName(bank);
                                        setBankListOpen(false);
                                      }}
                                      className="w-full px-4 py-2 text-left text-sm text-[#0A131A] dark:text-white hover:bg-[#0070FF]/10 dark:hover:bg-white/10 cursor-pointer"
                                    >
                                      {bank}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            );
                          })()}
                      </div>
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
                  disabled={savingMethod}
                  className="min-h-[44px] px-6 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {savingMethod ? 'Saving…' : 'Save Method'}
                </button>
              </div>
            </form>
          </div>
        )
      }
      {/* Overlay Chat Card Modal */}
      {
        showChatOverlay && activeThread && (() => {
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
                          className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${msg.sender === 'me'
                            ? 'bg-[#0070FF] text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-[#0A131A] dark:text-slate-100'
                            }`}
                        >
                          {msg.text}
                        </div>
                        <span className="mt-1 text-[11px] text-slate-400 tabular-nums">
                          {msg.timestamp}
                          {msg.sender === 'me' ? (msg.read ? ' · Read' : ' · Sent') : ''}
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
        })()
      }

      {meetingConsultation && user?.id && (
        <MeetingRoom
          consultation={meetingConsultation}
          userId={user.id}
          userName={mentorName}
          isMentor
          onClose={() => {
            setMeetingConsultation(null);
            void loadRequests();
          }}
          onEnded={(updated) => {
            consultationsRef.current.set(updated.id, updated);
            setRequests((prev) =>
              prev.map((req) =>
                req.id === updated.id
                  ? { ...req, status: 'Completed', canJoin: false }
                  : req,
              ),
            );
          }}
        />
      )}

      {/* Session recording player (streaming, watermarked, no download) */}
      {mentorRecordingViewer && (
        <RecordingPlayer
          consultationId={mentorRecordingViewer.id}
          initialUrl={mentorRecordingViewer.url}
          userEmail={user?.email}
          onClose={() => setMentorRecordingViewer(null)}
          onRefreshed={(url) =>
            setMentorRecordingViewer((prev) => (prev ? { ...prev, url } : prev))
          }
        />
      )}

      {/* Instant Connect Notifications */}
      {user?.id && (
        <InstantConnectNotifications
          onJoinCall={async (consultationId, roomId, iceServers) => {
            // Fetch the consultation and open meeting room
            const consultations = Array.from(consultationsRef.current.values());
            const consultation = consultations.find(c => c.id === consultationId);
            if (consultation) {
              setMeetingConsultation(consultation);
            } else {
              // Reload consultations if not found
              await loadRequests();
            }
          }}
        />
      )}

    </div >
  );
};

