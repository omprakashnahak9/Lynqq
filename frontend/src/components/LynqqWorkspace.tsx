import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BadgeCheck,
  Bell,
  BellRing,
  Briefcase,
  Calendar,
  Bookmark,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Heart,
  Home,
  Loader2,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  Moon,
  Pause,
  Pencil,
  Play,
  Search,
  Share2,
  Send,
  Star,
  Sun,
  User,
  Users,
  Video,
  Wallet,
  X,
} from 'lucide-react';
import {
  ConversationThread,
  Expert,
  InsightPost,
  MessageItem,
  Sector,
} from '../data/lynqqCatalog';
import type { ThemeMode } from '../App';
import type { AuthUser } from './AuthScreen';
import type { OnboardingProfile } from './PostSignupOnboarding';
import { ExpertAvatar } from './ExpertPortrait';
import { LynqqLogo } from './LynqqLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { PostMediaCarousel } from './PostMediaCarousel';
import { ProfilePostCard } from './ProfilePostCard';
import {
  ApplyProfessionalScreen,
  type ProfessionalApplication,
} from './ApplyProfessionalScreen';
import { ApiError, api } from '../lib/api';
import {
  addPostComment,
  deletePostComment,
  editPostComment,
  fetchPostComments,
  fetchPosts,
  formatRelativeTime,
  insightPostAuthor,
  isRealId,
  postAuthorToExpert,
  sharePost,
  toInsightPost,
  togglePostBookmark,
  togglePostLike,
  type Post,
} from '../lib/posts';
import {
  fetchFollowingMentors,
  fetchMentorReviews,
  fetchMentors,
  fetchMyNotifyMentors,
  followMentor as apiFollowMentor,
  mentorToExpert,
  subscribeMentorNotify,
  unfollowMentor as apiUnfollowMentor,
  unsubscribeMentorNotify,
  type MentorReviewsResult,
} from '../lib/mentors';
import {
  fetchConversations,
  fetchMessages,
  markConversationRead,
  openConversation,
  sendChatMessage,
  type ChatMessage,
  type ConversationSummary,
} from '../lib/messages';
import {
  createWalletOrder,
  fetchWallet,
  verifyWalletTopUp,
  type WalletSnapshot,
} from '../lib/wallet';
import {
  bookConsultation,
  cancelConsultation,
  consultationStatusLabel,
  formatSessionTime,
  getConsultation,
  isJoinWindowOpen,
  listConsultations,
  type Consultation,
} from '../lib/consultations';
import { MeetingRoom } from './MeetingRoom';
import { SessionFeedbackForm } from './SessionFeedbackForm';
import { RecordingPlayer } from './RecordingPlayer';
import { openRazorpayCheckout } from '../lib/razorpay';
import { AddMoneyScreen } from './AddMoneyScreen';
import { UserWalletPanel, type WalletTransaction } from './UserWalletPanel';
import { WalletSupportScreen } from './WalletSupportScreen';
import { BookConsultationModal } from './BookConsultationModal';
import { usePresenceSocket } from '../hooks/usePresenceSocket';
import { joinConsultation } from '../lib/consultations';

type TabKey = 'feed' | 'experts' | 'messages' | 'wallet' | 'profile';

interface WalletState {
  balance: number;
  transactions: WalletTransaction[];
}

const mapWalletSnapshot = (snapshot: WalletSnapshot): WalletState => ({
  balance: snapshot.balance,
  transactions: snapshot.transactions,
});

type ProfileContentFilter = 'posts' | 'demos' | 'reviews';

/** The published per-minute rate, converting legacy hourly pricing if needed. */
function perMinuteRate(expert: Expert): number {
  if (expert.ratePerMinute && expert.ratePerMinute > 0) return expert.ratePerMinute;
  return expert.ratePerHour > 0 ? Number((expert.ratePerHour / 60).toFixed(2)) : 0;
}

interface DemoConsultingVideo {
  id: string;
  expertId: string;
  title: string;
  duration: string;
  views: string;
  summary: string;
  chapters: string[];
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
}

const SECTORS: Array<'All' | Sector> = ['All', 'Product & AI', 'Venture', 'Design', 'Growth'];

interface LynqqWorkspaceProps {
  user: AuthUser | null;
  onboardingProfile?: OnboardingProfile | null;
  onBackToWelcome: () => void;
  onSignOut: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const LynqqWorkspace: React.FC<LynqqWorkspaceProps> = ({
  user,
  onboardingProfile,
  onBackToWelcome,
  onSignOut,
  theme,
  onToggleTheme,
}) => {
  const isDark = theme === 'dark';
  const [activeTab, setActiveTab] = useState<TabKey>('feed');
  const [sectorFilter, setSectorFilter] = useState<'All' | Sector>('All');
  const [searchQuery, setSearchQuery] = useState('');
  // Debounced copy used for filtering: typing updates instantly, but the
  // (expensive) list filtering only re-runs after a short pause — no API
  // calls per keystroke and no full-UI churn while typing.
  const [deferredSearchQuery, setDeferredSearchQuery] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setDeferredSearchQuery(searchQuery), 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // Leaving a section resets search (+ sector filter): otherwise a stale
  // query from the feed carried into Mentors and hid everyone but matches.
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      prevTabRef.current = activeTab;
      setSearchQuery('');
      setDeferredSearchQuery('');
      setSectorFilter('All');
    }
  }, [activeTab]);

  const [experts, setExperts] = useState<Expert[]>([]);
  const [mentorsStatus, setMentorsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [followedIds, setFollowedIds] = useState<string[]>([]);
  const [posts, setPosts] = useState<InsightPost[]>([]);
  const [postAuthors, setPostAuthors] = useState<Record<string, Expert>>({});
  const [feedStatus, setFeedStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [feedError, setFeedError] = useState('');
  const [feedActionError, setFeedActionError] = useState('');
  const [isRefreshingFeed, setIsRefreshingFeed] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [savedStatus, setSavedStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [conversationIds, setConversationIds] = useState<Record<string, string>>({});
  const [unreadMessageCount, setUnreadMessageCount] = useState(0);
  const [messageToast, setMessageToast] = useState<{ expertId: string; text: string } | null>(null);
  const conversationIdsRef = useRef<Record<string, string>>({});
  const activeThreadExpertIdRef = useRef<string>('');
  const [activeThreadExpertId, setActiveThreadExpertId] = useState<string>('exp-1');
  const [showChatOverlay, setShowChatOverlay] = useState(false);
  const chatMessagesEndRef = useRef<HTMLDivElement | null>(null);
  const [sessions, setSessions] = useState<Consultation[]>([]);
  const [sessionsStatus, setSessionsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sessionError, setSessionError] = useState('');
  const [meetingConsultation, setMeetingConsultation] = useState<Consultation | null>(null);
  const [recordingViewer, setRecordingViewer] = useState<{ id: string; url: string } | null>(null);
  const [meetingClock, setMeetingClock] = useState(() => Date.now());
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentDraft, setEditCommentDraft] = useState('');
  const [engagementNotice, setEngagementNotice] = useState('');
  const [instantWaiting, setInstantWaiting] = useState<{ mentorName: string; consultationId: string } | null>(null);
  // Post-decision overlays: accepted shows while we auto-join the meeting;
  // declined stays until the member taps Close.
  const [instantAccepted, setInstantAccepted] = useState<{ mentorName: string; error?: string } | null>(null);
  const [instantDeclined, setInstantDeclined] = useState<{ message: string } | null>(null);
  // Session awaiting the member's compulsory feedback (from the sessions list).
  const [feedbackSession, setFeedbackSession] = useState<Consultation | null>(null);
  const [sessionNotice, setSessionNotice] = useState('');
  const [notifyMentorIds, setNotifyMentorIds] = useState<Set<string>>(new Set());
  const [mentorFreeToastId, setMentorFreeToastId] = useState<string | null>(null);
  const [sessionReminder, setSessionReminder] = useState<{
    consultationId: string;
    kind: 'starting-soon' | 'join-window-open';
    status: string;
  } | null>(null);

  const sessionsRef = useRef<Consultation[]>([]);
  const instantWaitingRef = useRef<{ mentorName: string; consultationId: string } | null>(null);
  const [instantSecondsLeft, setInstantSecondsLeft] = useState(300);
  const [expandedDescriptions, setExpandedDescriptions] = useState<Set<string>>(new Set());

  const [selectedExpert, setSelectedExpert] = useState<Expert | null>(null);

  // Lock background scroll while the mentor profile overlay is open;
  // otherwise the home screen scrolls behind it on wheel/touch.
  useEffect(() => {
    if (!selectedExpert) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousRootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousRootOverflow;
    };
  }, [selectedExpert]);

  const [bookingExpert, setBookingExpert] = useState<Expert | null>(null);

  const [bookingTopic, setBookingTopic] = useState('');

  const [messageDraft, setMessageDraft] = useState('');

  // Member wallet is server-backed so Razorpay credits and session spends
  // survive reloads and cannot be edited from devtools.
  const [wallet, setWallet] = useState<WalletState>({ balance: 0, transactions: [] });
  const [walletStatus, setWalletStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [walletError, setWalletError] = useState('');
  const [showAddMoney, setShowAddMoney] = useState(false);
  const [showWalletSupport, setShowWalletSupport] = useState(false);
  const [showAllWalletTransactions, setShowAllWalletTransactions] = useState(false);
  const [walletNotice, setWalletNotice] = useState('');
  const [bookingError, setBookingError] = useState('');
  const [bookingSubmitting, setBookingSubmitting] = useState(false);

  // New booking modal state
  const [bookingMentor, setBookingMentor] = useState<Expert | null>(null);

  // Presence socket for instant connect
  const {
    sendInstantConnectRequest,
    onInstantConnectAccepted,
    onInstantConnectDeclined,
    onConsultationUpdate,
    onMentorPresenceUpdate,
    onPostEngagement,
    onMessageReceived,
    onMessagesRead,
    onSessionReminder,
    onMentorAvailable
  } = usePresenceSocket();

  // Profile state
  const [profileName, setProfileName] = useState(() => user?.name || 'Alex Morgan');
  const [profileRole, setProfileRole] = useState(
    () => onboardingProfile?.role || 'Entrepreneur / Founder',
  );
  const [profileLocation, setProfileLocation] = useState(
    () => onboardingProfile?.location || 'San Francisco, CA',
  );
  const [profileBio, setProfileBio] = useState(
    () =>
      `Connecting with verified founders, product advisors, and investors on LYNQQ${onboardingProfile?.topics?.length
        ? ` around ${onboardingProfile.topics.slice(0, 2).join(' & ')}`
        : ''
      }.`,
  );
  const [profilePhoto, setProfilePhoto] = useState<string | null>(
    () => onboardingProfile?.photoDataUrl || user?.avatarUrl || null,
  );
  // Returning users have no onboardingProfile in this session — fall back
  // to the server avatar instead of showing no photo.
  useEffect(() => {
    if (!profilePhoto && user?.avatarUrl) setProfilePhoto(user.avatarUrl);
  }, [user?.avatarUrl, profilePhoto]);
  const [profileSection, setProfileSection] = useState<'sessions' | 'saved' | 'following'>('sessions');
  const [profileContentFilter, setProfileContentFilter] = useState<ProfileContentFilter>('posts');
  const [mentorReviews, setMentorReviews] = useState<MentorReviewsResult | null>(null);
  const [mentorReviewsLoading, setMentorReviewsLoading] = useState(false);

  // Load public reviews whenever the profile's Reviews tab is opened.
  // Depend on the mentor ID only: depending on the selectedExpert object
  // meant every directory sync replaced the object mid-flight and cancelled
  // the fetch, leaving the tab stuck on the empty state.
  const selectedExpertId = selectedExpert?.id;
  useEffect(() => {
    if (!selectedExpertId || profileContentFilter !== 'reviews') return;
    let cancelled = false;
    setMentorReviewsLoading(true);
    void fetchMentorReviews(selectedExpertId)
      .then((result) => {
        if (!cancelled) setMentorReviews(result);
      })
      .catch(() => {
        if (!cancelled) setMentorReviews(null);
      })
      .finally(() => {
        if (!cancelled) setMentorReviewsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedExpertId, profileContentFilter]);
  const [contentDropdownOpen, setContentDropdownOpen] = useState(false);
  const [showBookPicker, setShowBookPicker] = useState(false);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [showApplyProfessionalModal, setShowApplyProfessionalModal] = useState(false);
  const [professionalApplication, setProfessionalApplication] =
    useState<ProfessionalApplication | null>(null);
  const [professionalApplicationError, setProfessionalApplicationError] = useState<string | null>(
    null,
  );
  const [activeProfileInsight, setActiveProfileInsight] = useState<InsightPost | null>(null);
  const [activeDemoVideo, setActiveDemoVideo] = useState<DemoConsultingVideo | null>(null);
  const [isDemoPlaying, setIsDemoPlaying] = useState(true);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const likeInFlight = useRef<Set<string>>(new Set());
  const bookmarkInFlight = useRef<Set<string>>(new Set());
  const commentSubmitting = useRef(false);

  const profileInitials = useMemo(() => {
    const parts = profileName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'U';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [profileName]);

  const loadMentors = useCallback(async (options?: { silent?: boolean }) => {
    if (!options?.silent) setMentorsStatus('loading');
    try {
      const mentors = await fetchMentors();
      setExperts(mentors.map(mentorToExpert));
      setMentorsStatus('ready');
    } catch {
      if (!options?.silent) setMentorsStatus('error');
    }
  }, []);

  // Live: a mentor toggling online/offline or entering/leaving a meeting
  // updates their card instantly.
  useEffect(() => {
    onMentorPresenceUpdate(({ mentorId, isOnline, isInMeeting }) => {
      const merge = (expert: Expert): Expert => {
        const nextOnline = isOnline ?? expert.isOnline ?? false;
        const nextInMeeting = isInMeeting ?? expert.isInMeeting ?? false;
        return {
          ...expert,
          isOnline: nextOnline,
          isInMeeting: nextInMeeting,
          availableNow: nextOnline && !nextInMeeting,
        };
      };
      setExperts((prev) => prev.map((expert) => (expert.id === mentorId ? merge(expert) : expert)));
      setSelectedExpert((prev) => (prev && prev.id === mentorId ? merge(prev) : prev));
    });
    onMentorAvailable(({ mentorId }) => {
      setNotifyMentorIds((prev) => {
        const next = new Set(prev);
        next.delete(mentorId);
        return next;
      });
      setMentorFreeToastId(mentorId);
      void loadMentors({ silent: true });
    });
  }, [loadMentors, onMentorPresenceUpdate, onMentorAvailable]);

  // Keep an open mentor profile in sync with the directory: following (or
  // any mentor-side change) refreshes `experts`, but the profile renders a
  // snapshot object — without this the followers count only updated after
  // a full page refresh.
  useEffect(() => {
    setSelectedExpert((prev) => {
      if (!prev) return prev;
      const live = experts.find((expert) => expert.id === prev.id);
      if (!live || live === prev) return prev;
      if (
        live.followersCount === prev.followersCount &&
        live.sessionsCompleted === prev.sessionsCompleted &&
        live.postCount === prev.postCount &&
        live.isOnline === prev.isOnline &&
        live.isInMeeting === prev.isInMeeting &&
        live.availableNow === prev.availableNow
      ) {
        return prev;
      }
      return live;
    });
  }, [experts]);

  // "Notify me when free" subscriptions for busy mentors.
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    fetchMyNotifyMentors()
      .then(({ mentorIds }) => {
        if (active) setNotifyMentorIds(new Set(mentorIds));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!mentorFreeToastId) return;
    const timer = window.setTimeout(() => setMentorFreeToastId(null), 10000);
    return () => window.clearTimeout(timer);
  }, [mentorFreeToastId]);

  const handleToggleNotifyMentor = async (expert: Expert) => {
    const subscribed = notifyMentorIds.has(expert.id);
    setNotifyMentorIds((prev) => {
      const next = new Set(prev);
      if (subscribed) next.delete(expert.id);
      else next.add(expert.id);
      return next;
    });
    try {
      if (subscribed) await unsubscribeMentorNotify(expert.id);
      else await subscribeMentorNotify(expert.id);
    } catch (error: unknown) {
      setNotifyMentorIds((prev) => {
        const next = new Set(prev);
        if (subscribed) next.add(expert.id);
        else next.delete(expert.id);
        return next;
      });
      setSessionNotice(
        error instanceof Error ? error.message : 'Could not update your notification preference.',
      );
    }
  };

  useEffect(() => {
    if (!user?.id) return;
    void loadMentors();
  }, [user?.id, loadMentors]);

  const loadSessions = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) return;
      if (!options?.silent) {
        setSessionsStatus('loading');
        setSessionError('');
      }
      try {
        const items = await listConsultations({ scope: 'member' });
        setSessions(items);
        setSessionsStatus('ready');
      } catch (error: unknown) {
        if (options?.silent) return;
        setSessionsStatus('error');
        setSessionError(
          error instanceof Error ? error.message : 'Could not load your consultations.',
        );
      }
    },
    [user?.id],
  );

  useEffect(() => {
    if (!user?.id) return;
    void loadSessions();
  }, [user?.id, loadSessions]);

  // Keeps join buttons in sync with the room window without a reload.
  useEffect(() => {
    const timer = window.setInterval(() => setMeetingClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const upcomingSessions = useMemo(
    () =>
      sessions
        .filter((session) =>
          ['pending', 'accepted', 'in_progress'].includes(session.status),
        )
        .slice(0, 2),
    [sessions],
  );

  const loadWallet = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) {
        setWallet({ balance: 0, transactions: [] });
        setWalletStatus('error');
        setWalletError('Sign in to use your wallet.');
        return;
      }
      if (!options?.silent) {
        setWalletStatus('loading');
        setWalletError('');
      }
      try {
        const snapshot = await fetchWallet();
        setWallet(mapWalletSnapshot(snapshot));
        setWalletStatus('ready');
      } catch (error: unknown) {
        if (options?.silent) return;
        setWalletStatus('error');
        setWalletError(
          error instanceof Error ? error.message : 'Could not load your wallet right now.',
        );
      }
    },
    [user?.id],
  );

  useEffect(() => {
    void loadWallet();
  }, [loadWallet]);

  // Clears the waiting loader exactly once (decline can arrive via both the
  // instant-connect event and consultation-updated — never alert twice).
  const clearInstantWaiting = useCallback((consultationId?: string): boolean => {
    if (consultationId && instantWaitingRef.current?.consultationId !== consultationId) return false;
    if (!instantWaitingRef.current && !consultationId) return false;
    instantWaitingRef.current = null;
    setInstantWaiting(null);
    return true;
  }, []);

  // Mentor accepted: show the "adding you to the meeting" overlay, then
  // auto-join. Retry briefly on 409 in case we beat the acceptance write.
  const joinAfterAccept = useCallback(async (consultationId: string, mentorName: string) => {
    setInstantAccepted({ mentorName });
    try {
      let joinData;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        try {
          joinData = await joinConsultation(consultationId);
          break;
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 409 || attempt === 3) throw error;
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
      }
      if (joinData) {
        setMeetingConsultation(joinData.consultation);
        setInstantAccepted(null);
      }
    } catch (error) {
      console.error('Failed to join consultation:', (error instanceof Error ? error.message : String(error)));
      setInstantAccepted({
        mentorName,
        error: 'The mentor accepted, but joining the meeting failed. Please try joining again from your sessions.',
      });
    }
  }, []);

  // Setup instant connect handlers
  useEffect(() => {
    onInstantConnectAccepted((data) => {
      const mentorName = instantWaitingRef.current?.mentorName ?? 'The mentor';
      clearInstantWaiting(data.requestId);
      void joinAfterAccept(data.requestId, mentorName);
    });

    onInstantConnectDeclined((data) => {
      if (!clearInstantWaiting(data.requestId)) return;
      setInstantDeclined({
        message:
          data.reason === 'expired'
            ? 'The mentor did not respond within 5 minutes, so your instant request expired. Please try again later.'
            : data.reason === 'error'
              ? 'The mentor is not online right now. Please try again later or choose another mentor.'
              : 'The mentor declined your instant request. Please try scheduling for later or choose another mentor.',
      });
    });
  }, [clearInstantWaiting, joinAfterAccept, onInstantConnectAccepted, onInstantConnectDeclined]);

  // Instant-connect waiting countdown (server auto-declines at zero).
  useEffect(() => {
    if (!instantWaiting) return;
    setInstantSecondsLeft(300);
    const timer = window.setInterval(() => {
      setInstantSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [instantWaiting]);

  const handleCancelInstantWaiting = async () => {
    if (!instantWaiting) return;
    const consultationId = instantWaiting.consultationId;
    clearInstantWaiting(consultationId);
    try {
      await cancelConsultation(consultationId);
      void loadSessions({ silent: true });
    } catch {
      // Already resolved by the mentor/expiry — nothing left to cancel.
    }
  };

  // Live updates: when the backend reports a consultation change for this
  // member (accepted, ended, recording ready, summary done, ...), refresh
  // sessions and wallet immediately instead of waiting for a page reload.
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    onConsultationUpdate((data) => {
      // A new demo clip for this mentor: refresh counts + profile content live.
      if (data.type === 'demo-clip-ready') {
        void loadMentors({ silent: true });
        if (data.mentorId) {
          void fetchPosts({ author: data.mentorId, limit: 50 })
            .then(({ items }) => mergePosts(items))
            .catch(() => undefined);
        }
      }
      // Mentors can also decline/cancel from the requests list (REST), which
      // arrives here rather than as an instant-connect event — the waiting
      // loader must not stay stuck in that case.
      if (data.type === 'accepted') {
        // Instant request accepted via the requests list (REST) rather than
        // the instant-connect socket event: same overlay + auto-join flow.
        const mentorName = instantWaitingRef.current?.mentorName ?? 'The mentor';
        if (clearInstantWaiting(data.consultationId)) {
          void joinAfterAccept(data.consultationId, mentorName);
        }
      } else if (data.type === 'declined' || data.type === 'cancelled') {
        const wasWaiting = clearInstantWaiting(data.consultationId);
        if (wasWaiting) {
          setInstantDeclined({
            message:
              data.type === 'cancelled'
                ? 'Your instant request was cancelled.'
                : 'The mentor declined your instant request. Please try scheduling for later or choose another mentor.',
          });
        } else if (data.actorId !== user?.id) {
          // Regular booking (or a confirmed session the mentor cancelled):
          // tell the member visibly instead of silently flipping the status.
          const session = sessionsRef.current.find((s) => s.id === data.consultationId);
          setSessionNotice(
            data.type === 'cancelled'
              ? `The mentor cancelled your session${session ? `: ${session.topic}` : ''}.`
              : `The mentor declined your session request${session ? `: ${session.topic}` : ''}.`,
          );
        }
      }
      void loadSessions({ silent: true });
      void loadWallet({ silent: true });
    });
  }, [clearInstantWaiting, joinAfterAccept, loadSessions, loadWallet, onConsultationUpdate, user?.id]);

  useEffect(() => {
    if (!sessionNotice) return;
    const timer = window.setTimeout(() => setSessionNotice(''), 8000);
    return () => window.clearTimeout(timer);
  }, [sessionNotice]);

  // Scheduled-session reminders: 15 min before start, and when the join
  // window opens. The latter carries a Join action when already accepted.
  useEffect(() => {
    onSessionReminder(({ consultationId, kind, status }) => {
      setSessionReminder({ consultationId, kind, status });
      void loadSessions({ silent: true });
    });
  }, [loadSessions, onSessionReminder]);

  useEffect(() => {
    if (!sessionReminder) return;
    const timer = window.setTimeout(() => setSessionReminder(null), 30000);
    return () => window.clearTimeout(timer);
  }, [sessionReminder]);

  const handleJoinReminderSession = async (consultationId: string) => {
    setSessionReminder(null);
    try {
      const joinData = await joinConsultation(consultationId);
      setMeetingConsultation(joinData.consultation);
    } catch (error: unknown) {
      setSessionNotice(
        error instanceof Error ? error.message : 'Could not join the session yet.',
      );
      void loadSessions({ silent: true });
    }
  };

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

  const loadFeed = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!user?.id) return;
      if (!options?.silent) {
        setFeedStatus((prev) => (prev === 'ready' ? 'ready' : 'loading'));
      }
      setIsRefreshingFeed(true);
      setFeedError('');
      try {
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

  const loadMore = useCallback(async () => {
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

  useEffect(() => {
    if (!user?.id) {
      setPosts([]);
      setPostAuthors({});
      setNextCursor(null);
      setFeedStatus('ready');
      return;
    }
    void loadFeed();
  }, [user?.id, loadFeed]);

  useEffect(() => {
    if (!user?.id) return;
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        feedStatus === 'ready' &&
        activeTab === 'feed'
      ) {
        void loadFeed({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [user?.id, feedStatus, activeTab, loadFeed]);

  const loadSavedPosts = useCallback(async () => {
    if (!user?.id) return;
    setSavedStatus('loading');
    try {
      const { items } = await fetchPosts({ saved: true, limit: 50 });
      mergePosts(items);
      setSavedStatus('ready');
    } catch {
      setSavedStatus('error');
    }
  }, [user?.id, mergePosts]);

  useEffect(() => {
    if (activeTab !== 'profile' || profileSection !== 'saved' || !user?.id) return;
    void loadSavedPosts();
  }, [activeTab, profileSection, user?.id, loadSavedPosts]);

  useEffect(() => {
    if (!selectedExpert || !isRealId(selectedExpert.id)) return;
    let active = true;
    fetchPosts({ author: selectedExpert.id, limit: 50 })
      .then(({ items }) => {
        if (active) mergePosts(items);
      })
      .catch(() => {
        // Best-effort enrichment for the mentor profile overlay.
      });
    return () => {
      active = false;
    };
  }, [selectedExpert?.id, mergePosts]);

  const bookmarkedPosts = useMemo(
    () => posts.filter((post) => post.bookmarked && post.videoPlacement !== 'profile'),
    [posts],
  );

  const followedExperts = useMemo(
    () => experts.filter((expert) => followedIds.includes(expert.id)),
    [experts, followedIds],
  );

  useEffect(() => {
    setProfileContentFilter('posts');
    setContentDropdownOpen(false);
  }, [selectedExpert?.id]);

  useEffect(() => {
    if (!selectedExpert) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' &&
        !bookingExpert &&
        !activeDemoVideo &&
        !activeProfileInsight &&
        !showChatOverlay
      ) {
        setSelectedExpert(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedExpert, bookingExpert, activeDemoVideo, activeProfileInsight, showChatOverlay]);

  useEffect(() => {
    if (!showApplyProfessionalModal) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowApplyProfessionalModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showApplyProfessionalModal]);

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setProfessionalApplication(null);
      setProfessionalApplicationError(null);
      return () => {
        active = false;
      };
    }

    api
      .get<{ application: ProfessionalApplication | null }>('/applications/me')
      .then(({ application }) => {
        if (active) {
          setProfessionalApplication(application);
          setProfessionalApplicationError(null);
        }
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) {
          setProfessionalApplication(null);
          setProfessionalApplicationError(null);
          return;
        }
        setProfessionalApplicationError(
          error instanceof Error ? error.message : 'Could not load your application.',
        );
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  const expertMap = useMemo(() => {
    const map = new Map<string, Expert>();
    experts.forEach((e) => map.set(e.id, e));
    Object.values(postAuthors).forEach((e) => map.set(e.id, e));
    return map;
  }, [experts, postAuthors]);

  // Search applies ONLY to mentors (name/role/company/expertise), locally
  // against the already-loaded directory — never an API call per keystroke.
  const filteredExperts = useMemo(() => {
    const q = deferredSearchQuery.trim().toLowerCase();
    return experts.filter((expert) => {
      const matchesSector =
        activeTab === 'experts' && sectorFilter !== 'All' ? expert.sector === sectorFilter : true;
      const matchesQuery =
        !q ||
        expert.name.toLowerCase().includes(q) ||
        expert.role.toLowerCase().includes(q) ||
        expert.company.toLowerCase().includes(q) ||
        expert.expertise.some((item) => item.toLowerCase().includes(q));
      return matchesSector && matchesQuery;
    });
  }, [experts, activeTab, sectorFilter, deferredSearchQuery]);

  // Rank mentors for the single-row "Top-rated specialists" showcase on Home:
  // highest star rating first, then completed sessions, followers, and posts.
  const topRankedExperts = useMemo(() => {
    const parseRating = (value: string) => {
      const n = Number.parseFloat(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    return [...filteredExperts]
      .sort((a, b) => {
        const ratingDiff = parseRating(b.rating) - parseRating(a.rating);
        if (ratingDiff !== 0) return ratingDiff;
        const sessionsDiff = (b.sessionsCompleted ?? 0) - (a.sessionsCompleted ?? 0);
        if (sessionsDiff !== 0) return sessionsDiff;
        const followersDiff = (b.followersCount ?? 0) - (a.followersCount ?? 0);
        if (followersDiff !== 0) return followersDiff;
        return (b.postCount ?? 0) - (a.postCount ?? 0);
      })
      .slice(0, 5);
  }, [filteredExperts]);

  const filteredPosts = useMemo(
    () =>
      // Posts are not searched — the search bar is mentor-only by design.
      posts.filter((post) => post.videoPlacement !== 'profile'),
    [posts],
  );

  const activeThread = useMemo(() => {
    return (
      threads.find((t) => t.expertId === activeThreadExpertId) || {
        expertId: activeThreadExpertId,
        messages: [],
      }
    );
  }, [threads, activeThreadExpertId]);

  // Restore followed mentors from the server (survives reloads/devices).
  useEffect(() => {
    let cancelled = false;
    void fetchFollowingMentors()
      .then((result) => {
        if (!cancelled) setFollowedIds(result.mentorIds);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleFollow = (expertId: string) => {
    const isFollowing = followedIds.includes(expertId);
    const delta = isFollowing ? -1 : 1;
    // Optimistic updates (button state + followers count move instantly);
    // both roll back if the API call fails, and a directory refetch after
    // success reconciles with the server truth.
    const applyDelta = (change: number) => {
      setExperts((prev) =>
        prev.map((expert) =>
          expert.id === expertId
            ? { ...expert, followersCount: Math.max(0, (expert.followersCount ?? 0) + change) }
            : expert,
        ),
      );
    };
    setFollowedIds((prev) =>
      prev.includes(expertId) ? prev.filter((id) => id !== expertId) : [...prev, expertId],
    );
    applyDelta(delta);
    const request = isFollowing ? apiUnfollowMentor(expertId) : apiFollowMentor(expertId);
    // No refetch on success: the optimistic ±1 is already the correct count.
    // Full directory counts reconcile on the next normal load/poll.
    void request.catch(() => {
      setFollowedIds((prev) =>
        prev.includes(expertId) ? prev.filter((id) => id !== expertId) : [...prev, expertId],
      );
      applyDelta(-delta);
    });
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
        error instanceof Error ? error.message : 'Could not update your like.',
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
        error instanceof Error ? error.message : 'Could not update your saved insights.',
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
    const shareData = { title: post.title, text: post.excerpt, url: shareUrl };
    let channel: 'native' | 'copy' | undefined;
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        channel = 'native';
      } else {
        await navigator.clipboard.writeText(shareUrl);
        channel = 'copy';
        setEngagementNotice('Link copied to clipboard.');
      }
    } catch (error: unknown) {
      // User dismissed the native sheet, or clipboard is unavailable.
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
      const isMine = postAuthorId ? postAuthorId === user?.id : false;
      if (isMine && actorId !== user?.id) {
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

  useEffect(() => {
    if (!messageToast) return;
    const timer = window.setTimeout(() => setMessageToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [messageToast]);

  // Deep link from a shared post (?post=<id>): once the feed has loaded,
  // scroll that post into view and open its comments.
  const deepLinkScrolledRef = useRef(false);
  useEffect(() => {
    if (deepLinkScrolledRef.current) return;
    const targetId = new URLSearchParams(window.location.search).get('post');
    if (!targetId || !posts.some((post) => post.id === targetId)) return;
    deepLinkScrolledRef.current = true;
    setExpandedPostId(targetId);
    document
      .getElementById(`post-${targetId}`)
      ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [posts]);

  const openBooking = (expert: Expert) => {
    if (expert.isInMeeting) {
      setSessionNotice(`${expert.name} is in a meeting right now. Tap Notify me to get told when they're free.`);
      return;
    }
    setSelectedExpert(null);
    setBookingExpert(expert);
    setBookingTopic('');
    setBookingError('');
  };

  // Instant-only booking: create the session now and send the request; the
  // mentor has 5 minutes to accept (waiting loader handles the rest).
  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingExpert || bookingSubmitting) return;

    const ratePerMinute = perMinuteRate(bookingExpert);
    if (ratePerMinute <= 0) {
      setBookingError('This mentor has not published a rate yet.');
      return;
    }
    if (wallet.balance < ratePerMinute) {
      setBookingError(
        `Add Rs ${(ratePerMinute - wallet.balance).toLocaleString('en-US')} to start a session at Rs ${ratePerMinute}/min.`,
      );
      return;
    }

    const expert = bookingExpert;
    setBookingSubmitting(true);
    setBookingError('');
    try {
      const created = await bookConsultation({
        mentorId: expert.id,
        topic: bookingTopic.trim() || '1-on-1 Advisory & Idea Validation',
        scheduledAt: new Date(),
        instant: true,
      });
      setSessions((prev) => [created, ...prev]);
      setSessionsStatus('ready');
      setBookingExpert(null);
      const waiting = { mentorName: expert.name, consultationId: created.id };
      instantWaitingRef.current = waiting;
      setInstantWaiting(waiting);
      sendInstantConnectRequest(expert.id, created.id);
    } catch (error: unknown) {
      if (error instanceof ApiError) {
        const shortfall = error.details?.shortfall;
        if (typeof shortfall === 'number') {
          setBookingError(
            `Insufficient wallet balance. Add Rs ${shortfall.toLocaleString('en-US')} to confirm this session.`,
          );
        } else {
          setBookingError(error.message);
        }
      } else {
        setBookingError('Could not complete the booking. Please try again.');
      }
      void loadWallet();
    } finally {
      setBookingSubmitting(false);
    }
  };

  const handleJoinSession = (session: Consultation) => {
    setMeetingConsultation(session);
  };

  const handleCancelSession = async (session: Consultation) => {
    setSessionError('');
    try {
      const updated = await cancelConsultation(session.id);
      setSessions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      void loadWallet();
    } catch (error: unknown) {
      setSessionError(
        error instanceof Error ? error.message : 'Could not cancel this session.',
      );
    }
  };

  // Instant playback: stream the signed URL directly instead of downloading
  // the whole file as a blob first (the old flow took a very long time to
  // even open the player). The player refreshes the signed URL on error.
  const handlePlayRecording = (session: Consultation) => {
    if (!session.recording.url) return;
    setSessionError('');
    setRecordingViewer({ id: session.id, url: session.recording.url });
  };

  const handleAddMoney = async (amount: number): Promise<void> => {
    if (!Number.isFinite(amount) || amount <= 0) return;

    const order = await createWalletOrder(amount);
    const payment = await openRazorpayCheckout({
      keyId: order.keyId,
      amount: order.amount,
      currency: order.currency,
      orderId: order.orderId,
      userName: profileName,
      userEmail: user?.email,
      // Phone collected at signup (E.164) — autofills Razorpay's contact step.
      userContact: user?.phone ?? undefined,
    });

    let snapshot;
    try {
      snapshot = await verifyWalletTopUp({
        orderId: payment.razorpay_order_id,
        paymentId: payment.razorpay_payment_id,
        signature: payment.razorpay_signature,
      });
    } catch (error: unknown) {
      const reason = error instanceof Error ? error.message : 'Verification failed.';
      throw new Error(
        `Payment was received but the wallet could not be verified (${reason}). Contact customer care with payment id ${payment.razorpay_payment_id}.`,
      );
    }

    setWallet(mapWalletSnapshot(snapshot));
    setWalletStatus('ready');
    setWalletNotice(`Rs ${order.amount.toLocaleString('en-US')} added to your wallet.`);
    setBookingError('');
  };

  /* ------------------------------ real chat ------------------------------ */

  const mapChatMessage = useCallback(
    (msg: ChatMessage): MessageItem => ({
      id: msg.id,
      sender: msg.senderId === user?.id ? 'me' : 'expert',
      text: msg.body,
      timestamp: formatRelativeTime(msg.createdAt),
      read: msg.senderId === user?.id ? Boolean(msg.readAt) : undefined,
    }),
    [user?.id],
  );

  const rememberConversation = useCallback((expertId: string, conversationId: string) => {
    conversationIdsRef.current = { ...conversationIdsRef.current, [expertId]: conversationId };
    setConversationIds(conversationIdsRef.current);
  }, []);

  const loadConversations = useCallback(async () => {
    if (!user?.id) return;
    try {
      const { conversations } = await fetchConversations();
      setUnreadMessageCount(conversations.reduce((sum, c) => sum + c.unreadCount, 0));
      for (const c of conversations) rememberConversation(c.other.id, c.id);
      setThreads((prev) =>
        conversations.map((c) => {
          const existing = prev.find((t) => t.expertId === c.other.id);
          const preview: MessageItem[] = c.lastMessagePreview
            ? [
                {
                  id: `preview-${c.id}`,
                  sender: 'expert',
                  text: c.lastMessagePreview,
                  timestamp: c.lastMessageAt ? formatRelativeTime(c.lastMessageAt) : '',
                },
              ]
            : [];
          return {
            expertId: c.other.id,
            messages: existing && existing.messages.length > 0 ? existing.messages : preview,
          };
        }),
      );
    } catch {
      // Chat list is best-effort on load; sending surfaces errors inline.
    }
  }, [user?.id, rememberConversation]);

  useEffect(() => {
    if (!user?.id) return;
    void loadConversations();
  }, [user?.id, loadConversations]);

  useEffect(() => {
    activeThreadExpertIdRef.current = activeThreadExpertId;
  }, [activeThreadExpertId]);

  // Selecting a thread from the inbox list loads its real history.
  useEffect(() => {
    if (activeThreadExpertId && /^[a-f\d]{24}$/i.test(activeThreadExpertId)) {
      void ensureThreadLoaded(activeThreadExpertId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeThreadExpertId]);

  /** Opens (get-or-create) the server conversation and loads its history. */
  const ensureThreadLoaded = useCallback(
    async (expertId: string): Promise<string | null> => {
      try {
        const { conversation } = await openConversation(expertId);
        rememberConversation(expertId, conversation.id);
        const page = await fetchMessages(conversation.id, { limit: 50 });
        setThreads((prev) => {
          const mapped = page.items.map(mapChatMessage);
          const exists = prev.some((t) => t.expertId === expertId);
          return exists
            ? prev.map((t) => (t.expertId === expertId ? { ...t, messages: mapped } : t))
            : [...prev, { expertId, messages: mapped }];
        });
        void markConversationRead(conversation.id)
          .then(() => loadConversations())
          .catch(() => undefined);
        return conversation.id;
      } catch {
        return conversationIdsRef.current[expertId] ?? null;
      }
    },
    [mapChatMessage, rememberConversation],
  );

  // Live incoming messages: append to the matching thread (and mark read when
  // that chat is on screen); read receipts flip my ticks to read.
  useEffect(() => {
    onMessageReceived(({ conversationId, message }) => {
      const expertId = Object.entries(conversationIdsRef.current).find(
        ([, id]) => id === conversationId,
      )?.[0];
      const incoming = mapChatMessage(message);
      if (expertId) {
        setThreads((prev) => {
          const exists = prev.some((t) => t.expertId === expertId);
          const thread = exists
            ? prev.map((t) =>
                t.expertId === expertId && !t.messages.some((m) => m.id === incoming.id)
                  ? { ...t, messages: [...t.messages, incoming] }
                  : t,
              )
            : [...prev, { expertId, messages: [incoming] }];
          return thread;
        });
        const isOwnMessage = message.senderId === user?.id;
        const inActiveChat =
          activeThreadExpertIdRef.current === expertId && document.visibilityState === 'visible';
        if (!isOwnMessage && inActiveChat) {
          void markConversationRead(conversationId)
            .then(() => loadConversations())
            .catch(() => undefined);
        } else if (!isOwnMessage) {
          setUnreadMessageCount((prev) => prev + 1);
          setMessageToast({ expertId, text: message.body });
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
      const expertId = Object.entries(conversationIdsRef.current).find(
        ([, id]) => id === conversationId,
      )?.[0];
      if (!expertId) return;
      setThreads((prev) =>
        prev.map((t) =>
          t.expertId === expertId
            ? {
                ...t,
                messages: t.messages.map((m) => (m.sender === 'me' ? { ...m, read: true } : m)),
              }
            : t,
        ),
      );
    });
  }, [loadConversations, mapChatMessage, onMessageReceived, onMessagesRead, user?.id]);

  // Safety net: silently re-sync while the tab is visible in case a socket
  // event is ever missed (sessions, wallet, mentors, conversations, chat).
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadSessions({ silent: true });
      void loadWallet({ silent: true });
      void loadMentors({ silent: true });
      void loadConversations();
      if (showChatOverlay && activeThreadExpertId) {
        void ensureThreadLoaded(activeThreadExpertId);
      }
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [loadSessions, loadWallet, loadMentors, loadConversations, ensureThreadLoaded, showChatOverlay, activeThreadExpertId]);

  const openDirectMessage = (expertId: string) => {
    setSelectedExpert(null);
    setThreads((prev) => {
      if (prev.some((t) => t.expertId === expertId)) return prev;
      return [...prev, { expertId, messages: [] }];
    });
    if (activeThreadExpertId !== expertId) {
      setMessageDraft('');
    }
    setActiveThreadExpertId(expertId);
    setActiveTab('messages');
    setShowChatOverlay(true);
    void ensureThreadLoaded(expertId);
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
  }, [showChatOverlay, activeThread.messages.length]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = messageDraft.trim();
    if (!text) return;
    setMessageDraft('');
    try {
      const conversationId =
        conversationIdsRef.current[activeThreadExpertId] ??
        (await ensureThreadLoaded(activeThreadExpertId));
      if (!conversationId) throw new Error('Could not open this conversation.');
      const { message } = await sendChatMessage(conversationId, text);
      const mapped = mapChatMessage(message);
      setThreads((prev) =>
        prev.map((t) =>
          t.expertId === activeThreadExpertId && !t.messages.some((m) => m.id === mapped.id)
            ? { ...t, messages: [...t.messages, mapped] }
            : t,
        ),
      );
    } catch (error: unknown) {
      setFeedActionError(
        error instanceof Error ? error.message : 'Could not send your message.',
      );
      setMessageDraft(text);
    }
  };

  return (
    <div
      className={`min-h-[100dvh] bg-fixed flex flex-col transition-colors duration-200 ${isDark ? 'bg-lynqq-hero-dark text-white' : 'bg-lynqq-hero-light text-[#0A131A]'
        }`}
    >
      {/* Slim Top Bar */}
      <header className="relative z-30 bg-transparent">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-13 md:h-15 flex items-center justify-between gap-6">
          {/* Zone 1: Brand */}
          <button
            type="button"
            onClick={onBackToWelcome}
            aria-label="Return to LYNQQ welcome screen"
            className="flex items-center whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] rounded-lg px-1 py-1"
            title="Return to Welcome screen"
          >
            <LynqqLogo className="h-5 sm:h-6 w-auto text-[#0A131A] dark:text-white" decorative />
          </button>

          {/* Zone 2: Desktop Nav */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {(
              [
                { key: 'feed', label: 'Home' },
                { key: 'experts', label: 'Specialists' },
                { key: 'messages', label: 'Messages' },
                { key: 'wallet', label: 'Wallet' },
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

          {/* Zone 3: Theme + Install + Desktop Share Insight */}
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
        {/* TAB 1: HOME (Matches reference layout: Avatar + Search Bar, Top-rated specialists carousel, What's new feed) */}
        {activeTab === 'feed' && (
          <div className="space-y-6">
            {/* Reference Top Row: Full-width Search Bar */}
            <div className="relative w-full">
              <Search
                className="w-4 h-4 text-slate-400 dark:text-slate-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search mentors by name, role, company or expertise..."
                aria-label="Search mentors"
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

            {/* Section 1: Top-rated specialists */}
            <section aria-label="Top-rated specialists">
              <div className="flex items-center justify-between gap-4 mb-3.5">
                <h1 className="font-display text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                  Top-rated specialists
                </h1>
                <button
                  type="button"
                  onClick={() => setActiveTab('experts')}
                  className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline cursor-pointer whitespace-nowrap"
                >
                  See all
                </button>
              </div>

              {topRankedExperts.length === 0 ? (
                <div className="rounded-2xl border border-[#0A131A]/15 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No specialists match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="flex gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory lg:grid lg:grid-cols-5 lg:overflow-visible">
                  {topRankedExperts.map((expert) => (
                    <button
                      key={expert.id}
                      type="button"
                      onClick={() => setSelectedExpert(expert)}
                      className="w-[144px] sm:w-[162px] lg:w-auto shrink-0 snap-start text-left group cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF] rounded-2xl"
                    >
                      {/* Square Rounded Portrait Card */}
                      <div className="relative aspect-square w-full rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/10 shadow-[0_2px_10px_rgba(10,19,26,0.05)] dark:shadow-none">
                        <ExpertAvatar
                          variant={expert.portraitVariant}
                          avatarUrl={expert.avatarUrl}
                          alt={expert.name}
                          className="w-full h-full transition-transform duration-200 group-hover:scale-[1.03]"
                        />

                        {expert.availableNow && (
                          <span
                            title="Available for booking"
                            className="absolute top-2.5 right-2.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#090D18]"
                          />
                        )}

                        {expert.isNew && (
                          <span className="absolute bottom-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#0070FF] text-white text-[11px] font-semibold shadow-xs">
                            New
                          </span>
                        )}
                      </div>

                      {/* Name + Rating + Role */}
                      <div className="mt-2 flex items-center justify-between gap-1.5">
                        <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate">
                          {expert.firstName}
                        </span>
                        {expert.rating ? (
                          <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-[#0A131A] dark:text-white tabular-nums shrink-0">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                            {expert.rating}
                          </span>
                        ) : typeof expert.postCount === 'number' ? (
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                            {expert.postCount} {expert.postCount === 1 ? 'post' : 'posts'}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {expert.role}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            {/* Section 2: What's new? + Desktop Right Rail */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-1">
              <section className="lg:col-span-8 space-y-5" aria-label="What's new feed">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-lg sm:text-xl font-bold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                    What&apos;s new?
                  </h2>
                  <button
                    type="button"
                    onClick={() => void loadFeed({ silent: true })}
                    disabled={isRefreshingFeed}
                    className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
                  >
                    {isRefreshingFeed ? 'Refreshing…' : 'Refresh'}
                  </button>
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



                {feedStatus === 'loading' && posts.length === 0 && (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-slate-800 bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Loading the latest insights…
                  </div>
                )}

                {feedStatus === 'error' && posts.length === 0 && (
                  <div className="rounded-3xl border border-rose-500/25 bg-rose-500/5 p-6 text-center space-y-3">
                    <p className="text-sm text-rose-600 dark:text-rose-300">
                      {feedError || 'Could not load insights right now.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadFeed()}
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
                      id={`post-${post.id}`}
                      className="rounded-3xl border border-[#0A131A]/20 dark:border-white/10 bg-white dark:bg-[#0B1020] p-5 sm:p-6 shadow-sm hover:shadow-[0_8px_24px_rgba(10,19,26,0.08)] dark:hover:shadow-none transition-all duration-200 space-y-4 group cursor-pointer"
                    >
                      {/* Post Author Row */}
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedExpert(author)}
                          className="flex items-center gap-3 min-w-0 text-left"
                        >
                          <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/10">
                            <ExpertAvatar
                              variant={author.portraitVariant}
                              avatarUrl={author.avatarUrl}
                              alt={author.name}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white group-hover:underline truncate">
                                {author.name}
                              </span>
                              {author.verified && (
                                <BadgeCheck className="w-3.5 h-3.5 text-[#0070FF] shrink-0" aria-label="Verified expert" />
                              )}
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {author.role} {author.company && author.company !== 'Independent' ? `· ${author.company}` : ''}
                            </p>
                          </div>
                        </button>

                        <span className="text-xs text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap shrink-0 pt-0.5">
                          {post.timeLabel}
                        </span>
                      </div>

                      {/* Post Copy */}
                      <div className="mt-1.5 text-sm sm:text-[15px] text-[#0A131A]/90 dark:text-slate-200 leading-relaxed">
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
                              {post.videoPlacement === 'profile' ? 'Demo consultation' : `Published by ${author.name}`}
                            </p>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-[#0A131A]/5 dark:bg-white/10 text-[11px] font-semibold tabular-nums text-[#0A131A] dark:text-white">
                            {post.videoDuration}
                          </span>
                        </div>
                      )}

                      {/* Post Action Footer */}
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
                            onClick={(e) => {
                              e.stopPropagation();
                              setExpandedPostId(isExpanded ? null : post.id);
                            }}
                            className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-[#0A131A]/5 dark:hover:bg-white/5 tabular-nums transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-4 h-4" aria-hidden="true" />
                            <span>{post.commentCount ?? post.comments.length}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleSharePost(post);
                            }}
                            aria-label="Share post"
                            className="min-h-[38px] px-3 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-[#0A131A]/5 dark:hover:bg-white/5 tabular-nums transition-colors cursor-pointer"
                          >
                            <Share2 className="w-4 h-4" aria-hidden="true" />
                            <span>{post.shares ?? 0}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDirectMessage(author.id);
                            }}
                            className="min-h-[38px] px-3 rounded-full text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-[#0A131A]/5 dark:hover:bg-white/5 hover:text-[#0A131A] dark:hover:text-white transition-colors cursor-pointer"
                          >
                            Message
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openBooking(author);
                            }}
                            className="min-h-[38px] px-3.5 rounded-full border border-[#0A131A]/35 dark:border-slate-700 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] transition-colors cursor-pointer"
                          >
                            Book 1:1
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleBookmark(post.id);
                            }}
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
                          <div className="flex items-center gap-2 pt-1">
                            <input
                              type="text"
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder="Add a thoughtful reply..."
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
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-slate-800 p-8 text-center">
                    <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                      {posts.length === 0 ? 'No insights have been published yet' : 'No updates match your filter'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {posts.length === 0
                        ? 'Approved mentors publish their frameworks and demo consultations here.'
                        : 'Try clearing the search bar or switching back to All sectors.'}
                    </p>
                  </div>
                )}

                {nextCursor && (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => void loadMore()}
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
                <div className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-6 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                      Upcoming 1-on-1s
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        setProfileSection('sessions');
                        setActiveTab('profile');
                      }}
                      className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>

                  <div className="mt-4 space-y-3">
                    {upcomingSessions.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        No upcoming sessions yet. Book a mentor to get started.
                      </p>
                    ) : (
                      upcomingSessions.map((session) => {
                        const expert = expertMap.get(session.mentor.id);
                        return (
                          <div
                            key={session.id}
                            className="rounded-2xl border border-[#0A131A]/15 dark:border-slate-800 bg-white dark:bg-[#0C1222] p-3.5"
                          >
                            <p className="text-xs font-semibold text-[#0070FF] dark:text-[#66B2FF] tabular-nums">
                              {formatSessionTime(session.scheduledAt)} · Rs {session.ratePerMinute}/min
                            </p>
                            <p className="mt-1 font-display text-sm font-bold text-[#0A131A] dark:text-white">
                              {session.topic}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              With {expert?.name ?? session.mentor.name}
                            </p>
                            {isJoinWindowOpen(session, meetingClock) && (
                              <button
                                type="button"
                                onClick={() => handleJoinSession(session)}
                                className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#0070FF] px-4 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                              >
                                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                Join room
                              </button>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </aside>
            </div>
          </div>
        )}

        {/* TAB 2: SPECIALISTS DIRECTORY */}
        {activeTab === 'experts' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                {SECTORS.map((sector) => (
                  <button
                    key={sector}
                    type="button"
                    onClick={() => setSectorFilter(sector)}
                    className={`px-3.5 py-2 min-h-[40px] rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${sectorFilter === sector
                      ? 'bg-[#0070FF] text-white border border-[#0070FF]'
                      : 'bg-white dark:bg-slate-900 border border-[#0A131A]/25 dark:border-slate-800 text-[#0A131A] dark:text-slate-300 hover:border-[#0A131A]/60 dark:hover:text-white dark:hover:bg-slate-800'
                      }`}
                  >
                    {sector}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#0A131A]/50 dark:text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search mentors by name, role or expertise"
                  className="w-full min-h-[42px] pl-10 pr-4 rounded-full border border-[#0A131A]/35 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF]"
                />
              </div>
            </div>

            <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="Verified specialists directory">
              {filteredExperts.map((expert) => {
                const isFollowing = followedIds.includes(expert.id);
                return (
                  <article
                    key={expert.id}
                    className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-6 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none flex flex-col justify-between gap-5"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-4">
                        <button
                          type="button"
                          onClick={() => setSelectedExpert(expert)}
                          className="flex items-center gap-3.5 min-w-0 text-left group cursor-pointer"
                        >
                          <div className="w-12 h-12 rounded-2xl overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/10">
                            <ExpertAvatar
                              variant={expert.portraitVariant}
                              avatarUrl={expert.avatarUrl}
                              alt={expert.name}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h2 className="font-display text-base font-bold text-[#0A131A] dark:text-white group-hover:underline truncate">
                                {expert.name}
                              </h2>
                              <BadgeCheck className="w-4 h-4 text-[#0070FF] shrink-0" aria-label="Verified" />
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {expert.role} · {expert.company}
                            </p>
                          </div>
                        </button>
                        <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white tabular-nums whitespace-nowrap">
                          {expert.ratePerHour > 0
                            ? `Rs ${perMinuteRate(expert)}/min`
                            : 'Rate on request'}
                        </span>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="font-medium text-[#0070FF] dark:text-[#66B2FF]">{expert.sector}</span>
                        {expert.experienceYears ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{expert.experienceYears}</span>
                          </>
                        ) : expert.sessionsCompleted > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{expert.sessionsCompleted} sessions</span>
                          </>
                        ) : null}
                        {typeof expert.postCount === 'number' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              {expert.postCount} {expert.postCount === 1 ? 'post' : 'posts'}
                            </span>
                          </>
                        )}
                        {expert.rating && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5">
                              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                              {expert.rating}
                            </span>
                          </>
                        )}
                      </div>

                      <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{expert.bio}</p>

                      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                        Focus: {expert.expertise.join(' · ')}
                      </p>
                    </div>

                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                      {expert.isInMeeting ? (
                        <button
                          type="button"
                          onClick={() => void handleToggleNotifyMentor(expert)}
                          aria-pressed={notifyMentorIds.has(expert.id)}
                          className="flex-1 min-h-[44px] rounded-full border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-amber-500/20 transition-all cursor-pointer"
                        >
                          {notifyMentorIds.has(expert.id) ? (
                            <BellRing className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <Bell className="h-4 w-4" aria-hidden="true" />
                          )}
                          {notifyMentorIds.has(expert.id) ? 'Notify on · In a meeting now' : 'Notify me when free'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setBookingMentor(expert)}
                          className="flex-1 min-h-[44px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-xs font-semibold hover:brightness-105 transition-all cursor-pointer"
                        >
                          Book 1-on-1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => openDirectMessage(expert.id)}
                        className="min-h-[44px] px-4 rounded-full border border-[#0A131A]/40 dark:border-slate-700 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] transition-colors cursor-pointer"
                      >
                        Message
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleFollow(expert.id)}
                        className={`min-h-[44px] px-4 rounded-full text-xs font-semibold transition-colors cursor-pointer ${isFollowing
                          ? 'bg-[#0070FF]/15 border border-[#0070FF]/35 text-[#0070FF] dark:text-[#66B2FF]'
                          : 'bg-slate-100 dark:bg-slate-800 border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-700'
                          }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  </article>
                );
              })}

              {mentorsStatus === 'loading' && experts.length === 0 && (
                <div className="md:col-span-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
                  <p className="font-display text-base font-semibold text-[#0A131A] dark:text-white">
                    Loading verified specialists…
                  </p>
                </div>
              )}

              {mentorsStatus === 'error' && experts.length === 0 && (
                <div className="md:col-span-2 rounded-3xl border border-rose-500/25 bg-rose-500/5 p-10 text-center space-y-4">
                  <p className="font-display text-base font-semibold text-rose-600 dark:text-rose-300">
                    Could not load specialists
                  </p>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Check your connection and try again.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadMentors()}
                    className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                  >
                    Try again
                  </button>
                </div>
              )}

              {mentorsStatus === 'ready' && experts.length === 0 && (
                <div className="md:col-span-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
                  <p className="font-display text-base font-semibold text-[#0A131A] dark:text-white">
                    No verified specialists yet
                  </p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Approved mentor profiles will appear here automatically.
                  </p>
                </div>
              )}

              {experts.length > 0 && filteredExperts.length === 0 && (
                <div className="md:col-span-2 rounded-3xl border border-slate-200/80 dark:border-slate-800 p-10 text-center">
                  <p className="font-display text-base font-semibold text-[#0A131A] dark:text-white">
                    No specialists match your filter
                  </p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Try clearing your search or selecting All sectors.
                  </p>
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: DIRECT MESSAGES */}
        {activeTab === 'messages' && (
          <section
            className="rounded-3xl border border-[#0A131A]/25 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-3 sm:p-4 space-y-1.5"
            aria-label="Direct messaging"
          >
            <div className="flex items-center justify-between px-3 py-2">
              <h2 className="font-display text-sm font-bold text-[#0A131A] dark:text-white">
                Direct Messages
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {experts.length} {experts.length === 1 ? 'advisor' : 'advisors'}
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {experts.map((expert) => {
                const thread = threads.find((t) => t.expertId === expert.id);
                const lastMessage = thread?.messages[thread.messages.length - 1];

                return (
                  <button
                    key={expert.id}
                    type="button"
                    onClick={() => {
                      if (activeThreadExpertId !== expert.id) {
                        setMessageDraft('');
                      }
                      setActiveThreadExpertId(expert.id);
                      setShowChatOverlay(true);
                    }}
                    className="w-full min-h-[68px] px-3 py-3 rounded-2xl flex items-center gap-3.5 text-left transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/10">
                      <ExpertAvatar variant={expert.portraitVariant} avatarUrl={expert.avatarUrl} alt={expert.name} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                            {expert.name}
                          </p>
                          <BadgeCheck className="w-3.5 h-3.5 text-[#0070FF] shrink-0" aria-hidden="true" />
                        </div>
                        {lastMessage && (
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {lastMessage.timestamp}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                        {lastMessage ? lastMessage.text : `${expert.role} · Rs ${perMinuteRate(expert)}/min`}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 4: MEMBER WALLET (Top up balance and review session spend) */}
        {activeTab === 'wallet' && (
          <UserWalletPanel
            isDark={isDark}
            userName={profileName}
            balance={wallet.balance}
            transactions={wallet.transactions}
            showAllTransactions={showAllWalletTransactions}
            notice={walletNotice}
            status={walletStatus}
            error={walletError}
            onRetry={() => void loadWallet()}
            onDismissNotice={() => setWalletNotice('')}
            onAddMoney={() => setShowAddMoney(true)}
            onToggleTransactions={() => setShowAllWalletTransactions((prev) => !prev)}
            onContactSupport={() => setShowWalletSupport(true)}
          />
        )}

        {/* TAB 5: MEMBER PROFILE (User-tailored identity, consultations, saved insights, following) */}
        {activeTab === 'profile' && (
          <section
            className="max-w-lg mx-auto space-y-5"
            aria-label="Member profile"
          >
            {/* User Identity Card */}
            <div className="relative rounded-[28px] border border-[#0A131A]/20 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-6 shadow-[0_8px_26px_rgba(10,19,26,0.08)] dark:shadow-none space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-20 h-20 rounded-3xl overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/15 bg-lynqq-cta-gradient flex items-center justify-center shadow-sm">
                    {profilePhoto ? (
                      <img
                        src={profilePhoto}
                        alt={profileName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-2xl font-bold text-[#0A131A] tracking-tight">
                        {profileInitials}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[#0070FF]/12 text-[#0070FF] dark:text-[#73EBFF] text-[11px] font-semibold">
                        Member
                      </span>
                      {professionalApplication && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-semibold">
                          <Clock className="w-3 h-3" aria-hidden="true" />
                          {professionalApplication.status}
                        </span>
                      )}
                    </div>
                    <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold tracking-tight text-[#0A131A] dark:text-white truncate">
                      {profileName}
                    </h1>
                    <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 truncate">
                      {profileRole}
                    </p>
                    {profileLocation && (
                      <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400 truncate max-w-full">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{profileLocation}</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {profileBio}
              </p>

              {professionalApplication && (
                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-200 truncate">
                      Mentor Application · {professionalApplication.sector} (Rs{' '}
                      {professionalApplication.perMinuteRate ??
                        (
                          (professionalApplication.perMinuteRatePaise
                            ? professionalApplication.perMinuteRatePaise / 100
                            : professionalApplication.hourlyRate / 60)
                        ).toFixed(2)}
                      /min)
                    </p>
                    <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 truncate">
                      Submitted {professionalApplication.submittedAt} · {professionalApplication.documents.length} documents attached
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowApplyProfessionalModal(true)}
                    className="text-xs font-semibold text-amber-800 dark:text-amber-200 underline shrink-0 cursor-pointer"
                  >
                    View
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowApplyProfessionalModal(true)}
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
                >
                  <Briefcase className="w-4 h-4" aria-hidden="true" />
                  <span>{professionalApplication ? 'Application Pending' : 'Apply as Professional'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEditProfile(true)}
                  className="min-h-[44px] px-4 rounded-full border border-[#0A131A]/30 dark:border-white/15 text-xs sm:text-sm font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] transition-colors cursor-pointer"
                >
                  Edit Profile
                </button>
              </div>
            </div>

            {/* 3-Column User Metrics Row with Hairline Dividers */}
            <div className="grid grid-cols-3 divide-x divide-[#0A131A]/15 dark:divide-white/15 py-1 text-center">
              <button
                type="button"
                onClick={() => setProfileSection('sessions')}
                className="px-2 py-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {sessions.length}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Consultations</p>
              </button>

              <button
                type="button"
                onClick={() => setProfileSection('saved')}
                className="px-2 py-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {bookmarkedPosts.length}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Saved</p>
              </button>

              <button
                type="button"
                onClick={() => setProfileSection('following')}
                className="px-2 py-1 hover:opacity-80 transition-opacity cursor-pointer"
              >
                <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                  {followedExperts.length}
                </p>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Following</p>
              </button>
            </div>

            {/* Segmented Switcher */}
            <div className="inline-flex w-full rounded-full p-1 bg-white/80 dark:bg-white/[0.06] border border-[#0A131A]/15 dark:border-white/[0.1]">
              {(
                [
                  { key: 'sessions', label: 'My Sessions' },
                  { key: 'saved', label: 'Saved Insights' },
                  { key: 'following', label: 'Following' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setProfileSection(tab.key)}
                  className={`flex-1 min-h-[38px] px-3 rounded-full text-xs font-semibold transition-all cursor-pointer ${profileSection === tab.key
                    ? 'bg-lynqq-cta-gradient text-[#0A131A] shadow-xs'
                    : 'text-[#0A131A]/70 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white'
                    }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Section 1: My Booked 1-on-1 Sessions */}
            {profileSection === 'sessions' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                    Upcoming 1-on-1s
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowBookPicker(true)}
                    className="text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:underline cursor-pointer"
                  >
                    + Book session
                  </button>
                </div>

                {sessionError && (
                  <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-700 dark:text-rose-300">
                    {sessionError}
                  </div>
                )}

                {sessionsStatus === 'loading' && sessions.length === 0 ? (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Loading your consultations…
                  </div>
                ) : sessionsStatus === 'error' && sessions.length === 0 ? (
                  <div className="rounded-3xl border border-rose-500/25 bg-rose-500/5 p-6 text-center space-y-3">
                    <p className="text-sm text-rose-600 dark:text-rose-300">
                      Could not load your consultations right now.
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadSessions()}
                      className="min-h-[40px] px-5 rounded-full border border-[#0A131A]/30 dark:border-white/20 text-xs font-semibold text-[#0A131A] dark:text-white cursor-pointer"
                    >
                      Try again
                    </button>
                  </div>
                ) : sessions.length === 0 ? (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      You have no consultations booked yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowBookPicker(true)}
                      className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                    >
                      Find a Mentor
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {sessions.map((session) => {
                      const expert = expertMap.get(session.mentor.id);
                      const mentorName = expert?.name ?? session.mentor.name;
                      const expanded = expandedSessionId === session.id;
                      const canCancel =
                        session.status === 'pending' || session.status === 'accepted';
                      return (
                        <article
                          key={session.id}
                          className="rounded-[24px] border border-[#0A131A]/20 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 backdrop-blur-md p-5 shadow-[0_4px_18px_rgba(10,19,26,0.06)] dark:shadow-none flex flex-col justify-between gap-3.5"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              <span className="inline-flex items-center gap-1 font-semibold text-[#0070FF] dark:text-[#66B2FF]">
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                {consultationStatusLabel(session.status)}
                              </span>
                              <span className="text-right">
                                {formatSessionTime(session.scheduledAt)}
                                <br />
                                {session.billedMinutes > 0
                                  ? `${session.billedMinutes} min · Rs ${session.charge}`
                                  : `Rs ${session.ratePerMinute}/min · billed live`}
                              </span>
                            </div>
                            <h3 className="mt-2 font-display text-sm font-bold text-[#0A131A] dark:text-white">
                              {session.topic}
                            </h3>
                            <div className="mt-2 inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                              <span className="w-6 h-6 rounded-full overflow-hidden border border-[#0A131A]/15 dark:border-white/15 shrink-0">
                                <ExpertAvatar
                                  variant={expert?.portraitVariant ?? 'elena'}
                                  avatarUrl={session.mentor.avatarUrl ?? expert?.avatarUrl}
                                  alt={mentorName}
                                />
                              </span>
                              <span className="font-medium">{mentorName}</span>
                            </div>

                            {(session.recording.status === 'ready' ||
                              session.recording.status === 'processing' ||
                              session.recording.status === 'recording') && (
                                <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-slate-100 dark:bg-white/[0.06] px-2.5 py-1 text-[10px] font-semibold text-slate-600 dark:text-slate-300">
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                  {session.recording.status === 'ready'
                                    ? 'Recording available'
                                    : session.recording.status === 'processing' ||
                                        session.status === 'completed'
                                      ? 'Saving recording…'
                                      : 'Recording in progress'}
                                </p>
                              )}

                            {expanded && (
                              <div className="mt-3 space-y-2.5 rounded-2xl border border-[#0A131A]/10 dark:border-white/[0.08] bg-slate-50 dark:bg-white/[0.03] p-3.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                {session.summary.status === 'ready' && session.summary.text ? (
                                  <>
                                    <p className="font-semibold text-[#0A131A] dark:text-white">
                                      Session summary
                                    </p>
                                    <p>{session.summary.text}</p>
                                    {session.summary.highlights.length > 0 && (
                                      <ul className="list-disc space-y-1 pl-4">
                                        {session.summary.highlights.map((item, index) => (
                                          <li key={index}>{item}</li>
                                        ))}
                                      </ul>
                                    )}
                                    {session.summary.actionItems.length > 0 && (
                                      <>
                                        <p className="font-semibold text-[#0A131A] dark:text-white">
                                          Next steps
                                        </p>
                                        <ul className="list-disc space-y-1 pl-4">
                                          {session.summary.actionItems.map((item, index) => (
                                            <li key={index}>{item}</li>
                                          ))}
                                        </ul>
                                      </>
                                    )}
                                  </>
                                ) : session.summary.status === 'pending' ? (
                                  <p>The private summary is still being prepared.</p>
                                ) : session.summary.status === 'unavailable' ? (
                                  <p>No automatic summary is available for this session.</p>
                                ) : session.summary.status === 'failed' ? (
                                  <p>The summary could not be generated for this session.</p>
                                ) : (
                                  <p>No summary is available yet.</p>
                                )}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {isJoinWindowOpen(session, meetingClock) && (
                              <button
                                type="button"
                                onClick={() => handleJoinSession(session)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#0070FF] px-4 text-xs font-semibold text-white hover:brightness-110 cursor-pointer"
                              >
                                <Video className="h-3.5 w-3.5" aria-hidden="true" />
                                Join room
                              </button>
                            )}
                            {session.recording.status === 'ready' && session.recording.url && (
                              <button
                                type="button"
                                onClick={() => void handlePlayRecording(session)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#0A131A]/30 dark:border-white/15 px-4 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] cursor-pointer"
                              >
                                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                                Recording
                              </button>
                            )}
                            {session.summary.status === 'ready' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedSessionId(expanded ? null : session.id)
                                }
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#0A131A]/30 dark:border-white/15 px-4 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] cursor-pointer"
                              >
                                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                {expanded ? 'Hide summary' : 'Summary'}
                              </button>
                            )}
                            {session.status === 'completed' && !session.feedbackSubmitted && (
                              <button
                                type="button"
                                onClick={() => setFeedbackSession(session)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 px-4 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                              >
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                                Rate session
                              </button>
                            )}
                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => void handleCancelSession(session)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-rose-500/30 px-4 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                Cancel
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openDirectMessage(session.mentor.id)}
                              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#0A131A]/30 dark:border-white/15 px-4 text-xs font-semibold text-[#0A131A] dark:text-white hover:border-[#0070FF] hover:text-[#0070FF] transition-colors cursor-pointer"
                            >
                              <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                              Message
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Section 2: Saved Insights */}
            {profileSection === 'saved' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                    Saved Insights
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('feed')}
                    className="text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:underline cursor-pointer"
                  >
                    Browse feed
                  </button>
                </div>

                {savedStatus === 'loading' && bookmarkedPosts.length === 0 && (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    Loading your saved insights…
                  </div>
                )}

                {savedStatus === 'error' && bookmarkedPosts.length === 0 && (
                  <div className="rounded-3xl border border-rose-500/25 bg-rose-500/5 p-6 text-center space-y-3">
                    <p className="text-sm text-rose-600 dark:text-rose-300">
                      Could not load your saved insights right now.
                    </p>
                    <button
                      type="button"
                      onClick={() => void loadSavedPosts()}
                      className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                    >
                      Try again
                    </button>
                  </div>
                )}

                {bookmarkedPosts.length === 0 && savedStatus !== 'loading' && savedStatus !== 'error' ? (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Bookmark insights from mentors on the Home feed to revisit them here.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('feed')}
                      className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                    >
                      Explore Insights
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {bookmarkedPosts.map((item) => {
                      const author = expertMap.get(item.expertId) ?? insightPostAuthor(item);
                      return (
                        <ProfilePostCard
                          key={item.id}
                          post={item}
                          author={author}
                          onLike={() => void toggleLike(item.id)}
                          onOpen={() => setActiveProfileInsight(item)}
                          onBookmark={() => void toggleBookmark(item.id)}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Section 3: Following Mentors */}
            {profileSection === 'following' && (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold text-[#0A131A] dark:text-white">
                    Following Mentors
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('experts')}
                    className="text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:underline cursor-pointer"
                  >
                    Discover all
                  </button>
                </div>

                {followedExperts.length === 0 ? (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Follow mentors to keep track of their insights and book 1-on-1s quickly.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('experts')}
                      className="min-h-[40px] px-5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold cursor-pointer"
                    >
                      Browse Mentors
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {followedExperts.map((expert) => (
                      <div
                        key={expert.id}
                        className="rounded-2xl border border-[#0A131A]/20 dark:border-white/[0.12] bg-white/90 dark:bg-[#0A1020]/82 p-4 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedExpert(expert)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                        >
                          <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/15">
                            <ExpertAvatar variant={expert.portraitVariant} avatarUrl={expert.avatarUrl} alt={expert.name} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <p className="font-display text-sm font-bold text-[#0A131A] dark:text-white group-hover:underline truncate">
                                {expert.name}
                              </p>
                              <BadgeCheck className="w-3.5 h-3.5 text-[#0070FF] shrink-0" aria-hidden="true" />
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {expert.role} · Rs {perMinuteRate(expert)}/min
                            </p>
                          </div>
                        </button>
                        {expert.isInMeeting ? (
                          <button
                            type="button"
                            onClick={() => void handleToggleNotifyMentor(expert)}
                            aria-pressed={notifyMentorIds.has(expert.id)}
                            className="min-h-[38px] px-3.5 rounded-full border border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {notifyMentorIds.has(expert.id) ? (
                              <BellRing className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Bell className="h-4 w-4" aria-hidden="true" />
                            )}
                            {notifyMentorIds.has(expert.id) ? 'Notify on' : 'Notify me'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setBookingMentor(expert)}
                            className="min-h-[38px] px-3.5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold shrink-0 cursor-pointer"
                          >
                            Book 1:1
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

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
          aria-label="Primary mobile navigation"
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
              onClick={() => setActiveTab('experts')}
              aria-label="Specialists"
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'experts'
                ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
                }`}
            >
              <Users className={`w-5 h-5 ${activeTab === 'experts' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('messages')}
              aria-label="Messages"
              className={`relative flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'messages'
                ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
                }`}
            >
              <MessageCircle className={`w-5 h-5 ${activeTab === 'messages' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
              {unreadMessageCount > 0 && activeTab !== 'messages' && (
                <span className="absolute right-1.5 top-1.5 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadMessageCount > 9 ? '9+' : unreadMessageCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              aria-label="Wallet"
              className={`flex items-center justify-center min-h-[44px] rounded-2xl transition-all cursor-pointer ${activeTab === 'wallet'
                ? 'bg-[#0A131A]/[0.07] dark:bg-white/[0.12] text-[#0A131A] dark:text-white'
                : 'text-[#0A131A]/45 dark:text-white/45 hover:text-[#0A131A]/75 dark:hover:text-white/75'
                }`}
            >
              <Wallet className={`w-5 h-5 ${activeTab === 'wallet' ? 'stroke-[2.3]' : ''}`} aria-hidden="true" />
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

      {/* Mentor Profile Full-Screen Overlay (existing rich profile shown when user clicks any mentor) */}
      {selectedExpert && (() => {
        const isFollowingMentor = followedIds.includes(selectedExpert.id);
        const mentorPostList = posts.filter((p) => p.expertId === selectedExpert.id);
        const mentorVideos: DemoConsultingVideo[] = mentorPostList
          .filter((p) => p.kind === 'video' && p.videoPlacement === 'profile')
          .map((p) => ({
            id: p.id,
            expertId: p.expertId,
            title: p.title,
            duration: p.videoDuration || '—',
            views: p.timeLabel,
            summary: p.excerpt,
            chapters: [],
            videoUrl: p.videoUrl ?? null,
            thumbnailUrl: p.videoThumbnailUrl ?? null,
          }));
        // Feed posts (insights and videos published to everyone) belong here;
        // demo consultations are profile-only and live in the demos section.
        const mentorPosts = mentorPostList.filter((p) => p.videoPlacement !== 'profile');
        const showVideos = profileContentFilter === 'demos';
        const showInsights = profileContentFilter === 'posts';
        const showReviews = profileContentFilter === 'reviews';
        const hasVisibleContent =
          (showVideos && mentorVideos.length > 0) || (showInsights && mentorPosts.length > 0);
        const formatCount = (value: number): string =>
          value >= 1000
            ? `${(value / 1000).toFixed(value >= 10_000 ? 0 : 1).replace(/\.0$/, '')}k`
            : String(value);
        const followersDisplay =
          typeof selectedExpert.followersCount === 'number'
            ? formatCount(selectedExpert.followersCount)
            : selectedExpert.id === 'exp-1'
              ? '150k'
              : '—';

        return (
          <div
            className={`safe-top fixed inset-0 z-50 overflow-y-auto bg-fixed transition-colors duration-200 ${isDark ? 'bg-lynqq-hero-dark text-white' : 'bg-lynqq-hero-light text-[#0A131A]'
              }`}
            role="dialog"
            aria-modal="true"
            aria-label={`${selectedExpert.name} mentor profile`}
          >
            <div className="max-w-lg mx-auto px-4 sm:px-6 pt-4 pb-12 pb-safe space-y-5">
              {/* Top Navigation Bar */}
              <header className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedExpert(null)}
                  aria-label="Back"
                  className="w-11 h-11 rounded-full bg-white/90 dark:bg-[#0D1426]/90 border border-[#0A131A]/15 dark:border-white/15 text-[#0A131A] dark:text-white flex items-center justify-center hover:scale-105 transition-transform cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-5 h-5" aria-hidden="true" />
                </button>

                <span className="font-display text-sm font-semibold text-[#0A131A] dark:text-white truncate">
                  {selectedExpert.sector}
                </span>

                {/* Spacer keeps the sector label centered (Follow moved beside Book below) */}
                <span className="w-11 shrink-0" aria-hidden="true" />
              </header>

              {/* Hero Portrait Card + Overlapping Book 1-on-1 Pill */}
              <div className="relative pb-6">
                <div className="relative aspect-[1.06/1] w-full rounded-[28px] overflow-hidden border border-[#0A131A]/20 dark:border-white/15 bg-white/90 dark:bg-[#0A1020] shadow-[0_12px_32px_rgba(10,19,26,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
                  <ExpertAvatar
                    variant={selectedExpert.portraitVariant}
                    avatarUrl={selectedExpert.avatarUrl}
                    alt={selectedExpert.name}
                    className="w-full h-full object-cover"
                  />

                  <span className="absolute top-3.5 left-3.5 px-3 py-1 rounded-full bg-[#0A131A]/65 backdrop-blur-md text-white text-[11px] font-semibold inline-flex items-center gap-1 tabular-nums">
                    <BadgeCheck className="w-3.5 h-3.5 text-[#73EBFF]" aria-hidden="true" />
                    <span>Rs {perMinuteRate(selectedExpert)}/min</span>
                  </span>

                  {/* Online/offline indicator (Message button now sits beside Book below) */}
                  <span
                    className="absolute top-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-full bg-[#0A131A]/65 backdrop-blur-md border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs"
                    aria-label={
                      selectedExpert.isInMeeting
                        ? `${selectedExpert.name} is in a meeting`
                        : selectedExpert.availableNow || selectedExpert.isOnline
                          ? `${selectedExpert.name} is online`
                          : `${selectedExpert.name} is offline`
                    }
                  >
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        selectedExpert.isInMeeting
                          ? 'bg-amber-400'
                          : selectedExpert.availableNow || selectedExpert.isOnline
                            ? 'bg-emerald-400 animate-pulse'
                            : 'bg-white/40'
                      }`}
                    />
                    {selectedExpert.isInMeeting
                      ? 'In a meeting'
                      : selectedExpert.availableNow || selectedExpert.isOnline
                        ? 'Online'
                        : 'Offline'}
                  </span>

                  {/* Centered Translucent Name Pill near bottom of hero photo */}
                  <div className="absolute inset-x-4 bottom-8 flex flex-col items-center gap-1 pointer-events-none">
                    <div className="max-w-full px-7 py-2 rounded-full bg-[#0A131A]/52 backdrop-blur-md border border-white/18 shadow-sm text-center">
                      <h1 className="font-display text-2xl sm:text-[1.7rem] font-medium tracking-[-0.02em] text-white truncate">
                        {selectedExpert.name}
                      </h1>
                      <p className="text-[11px] text-white/80 truncate">
                        {selectedExpert.role} · {selectedExpert.company}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Floating action row: Follow (left) · Book 1-on-1 (center) · Message (right) */}
                <div className="absolute left-1/2 -translate-x-1/2 bottom-0 z-10 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleFollow(selectedExpert.id)}
                    aria-pressed={isFollowingMentor}
                    className={`min-h-[44px] px-4 rounded-full text-xs font-semibold shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] inline-flex items-center transition-all hover:scale-[1.02] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer border ${
                      isFollowingMentor
                        ? 'bg-[#0070FF]/15 border-[#0070FF]/35 text-[#0070FF] dark:text-[#73EBFF] backdrop-blur-md'
                        : 'bg-white dark:bg-[#0E162B] border-[#0A131A]/20 dark:border-white/18 text-[#0A131A] dark:text-white hover:border-[#0070FF]'
                    }`}
                  >
                    {isFollowingMentor ? 'Following' : 'Follow'}
                  </button>
                  {selectedExpert.isInMeeting ? (
                    <button
                      type="button"
                      onClick={() => void handleToggleNotifyMentor(selectedExpert)}
                      aria-pressed={notifyMentorIds.has(selectedExpert.id)}
                      className="min-h-[44px] pl-1.5 pr-5 py-1.5 rounded-full bg-white dark:bg-[#0E162B] border border-amber-500/60 shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] inline-flex items-center gap-2.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:scale-[1.02] active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
                    >
                      <span className="w-8 h-8 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                        {notifyMentorIds.has(selectedExpert.id) ? (
                          <BellRing className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Bell className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                      <span>
                        {notifyMentorIds.has(selectedExpert.id)
                          ? 'In a meeting · Notify on'
                          : 'In a meeting · Notify me when free'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setBookingMentor(selectedExpert)}
                      className="min-h-[44px] pl-1.5 pr-5 py-1.5 rounded-full bg-white dark:bg-[#0E162B] border border-[#0A131A]/20 dark:border-white/18 shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] inline-flex items-center gap-2.5 text-xs font-semibold text-[#0A131A] dark:text-white hover:scale-[1.02] active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer"
                    >
                      <span className="w-8 h-8 rounded-full bg-lynqq-cta-gradient text-[#0A131A] flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
                      </span>
                      <span>Book 1-on-1</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openDirectMessage(selectedExpert.id)}
                    aria-label={`Message ${selectedExpert.name}`}
                    title={`Message ${selectedExpert.name}`}
                    className="w-11 h-11 shrink-0 rounded-full bg-white dark:bg-[#0E162B] border border-[#0A131A]/20 dark:border-white/18 text-[#0A131A] dark:text-white flex items-center justify-center hover:scale-105 active:scale-[0.98] transition-transform cursor-pointer shadow-[0_8px_24px_rgba(10,19,26,0.14)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* 3-Column Metrics Row with Hairline Dividers */}
              <div className="grid grid-cols-3 divide-x divide-[#0A131A]/15 dark:divide-white/15 pt-2 pb-1 text-center">
                <div className="px-2 py-1">
                  <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                    {selectedExpert.postCount ?? '—'}
                  </p>
                  <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Posts</p>
                </div>

                <div className="px-2 py-1">
                  <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                    {followersDisplay}
                  </p>
                  <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Followers</p>
                </div>

                <div className="px-2 py-1">
                  <p className="font-display text-lg sm:text-xl font-bold text-[#0A131A] dark:text-white tabular-nums">
                    {selectedExpert.sessionsCompleted}
                  </p>
                  <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5">Consultations</p>
                </div>
              </div>

              {/* Mentor Bio & Focus */}
              <div className="rounded-2xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/75 backdrop-blur-md p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0A131A] dark:text-white tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                    {selectedExpert.rating ? `${selectedExpert.rating} rating` : 'Verified mentor'}
                  </span>
                  <span>{selectedExpert.expertise.join(' · ')}</span>
                </div>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {selectedExpert.bio}
                </p>
              </div>

              {/* Top Content Section */}
              <div className="space-y-3.5 pt-1">
                <div className="flex items-center justify-between gap-3 relative">
                  <h2 className="font-display text-lg text-[#0A131A] dark:text-white">
                    {profileContentFilter === 'posts' ? (
                      <span className="font-bold">Posts</span>
                    ) : profileContentFilter === 'reviews' ? (
                      <span className="font-bold">Reviews</span>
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
                        {profileContentFilter === 'posts'
                          ? 'Posts'
                          : profileContentFilter === 'reviews'
                            ? 'Reviews'
                            : 'Demo Consulting Videos'}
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
                            { key: 'reviews', label: 'Reviews' },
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

                {showReviews ? (
                  mentorReviewsLoading ? (
                    <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                      Loading reviews…
                    </div>
                  ) : mentorReviews && (mentorReviews.ratingsCount > 0 || mentorReviews.reviews.length > 0) ? (
                    <div className="space-y-4">
                      <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-5 text-center">
                        <p className="font-display text-3xl font-bold tabular-nums text-[#0A131A] dark:text-white">
                          {mentorReviews.averageRating.toFixed(1)}
                        </p>
                        <p className="mt-1 flex items-center justify-center gap-0.5" aria-label={`${mentorReviews.averageRating} out of 5 stars`}>
                          {[1, 2, 3, 4, 5].map((star) => (
                            <Star
                              key={star}
                              className={`h-5 w-5 ${
                                star <= Math.round(mentorReviews.averageRating)
                                  ? 'fill-amber-400 text-amber-400'
                                  : 'text-slate-300 dark:text-white/25'
                              }`}
                              aria-hidden="true"
                            />
                          ))}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {mentorReviews.ratingsCount}{' '}
                          {mentorReviews.ratingsCount === 1 ? 'rating' : 'ratings'} from completed sessions
                        </p>
                      </div>
                      {mentorReviews.reviews.map((review) => (
                        <article
                          key={review.id}
                          className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-4"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-[#0A131A] dark:text-white">
                              {review.memberName}
                            </p>
                            <span className="flex items-center gap-0.5" aria-label={`${review.rating} of 5 stars`}>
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
                    </div>
                  ) : (
                    <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                      No reviews yet. Ratings appear here after members complete a session with{' '}
                      {selectedExpert.firstName}.
                    </div>
                  )
                ) : !hasVisibleContent ? (
                  <div className="rounded-3xl border border-[#0A131A]/15 dark:border-white/[0.1] bg-white/80 dark:bg-[#0A1020]/70 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
                    No content published in this category yet.
                  </div>
                ) : (
                  <div className={showVideos ? 'grid grid-cols-2 gap-3.5' : 'space-y-4'}>
                    {showVideos &&
                      mentorVideos.map((video) => (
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
                              variant={selectedExpert.portraitVariant}
                              avatarUrl={selectedExpert.avatarUrl}
                              alt={selectedExpert.name}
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

                    {showInsights &&
                      mentorPosts.map((item) => {
                        const author = expertMap.get(item.expertId) ?? insightPostAuthor(item);
                        return (
                          <ProfilePostCard
                            key={item.id}
                            post={item}
                            author={author}
                            onLike={() => void toggleLike(item.id)}
                            onOpen={() => setActiveProfileInsight(item)}
                            onBookmark={() => void toggleBookmark(item.id)}
                          />
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Book 1-on-1 Consultation Modal */}
      {bookingExpert && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#030408]/60 dark:bg-[#030408]/72 backdrop-blur-lg p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="booking-title"
        >
          <form
            onSubmit={handleConfirmBooking}
            className="relative w-full sm:max-w-[432px] overflow-hidden rounded-t-[32px] sm:rounded-[32px] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 border border-[#0A131A]/[0.09] dark:border-white/[0.12] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] p-6 shadow-[0_24px_64px_-12px_rgba(10,19,26,0.22)] dark:shadow-[0_32px_80px_-12px_rgba(0,0,0,0.78)] space-y-4"
          >
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(0,112,255,0.11),transparent_78%)] dark:bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.26),transparent_78%)]"
              aria-hidden="true"
            />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <h2 id="booking-title" className="font-display text-[17px] font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white">
                  Book 1-on-1 with {bookingExpert.name}
                </h2>
                <p className="text-xs text-[#0A131A]/60 dark:text-white/60 mt-0.5 tabular-nums">
                  {bookingExpert.role} · Rs {perMinuteRate(bookingExpert)}/min
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBookingExpert(null)}
                className="min-h-[40px] min-w-[40px] rounded-full bg-[#0A131A]/[0.055] dark:bg-white/[0.08] hover:bg-[#0A131A]/[0.1] dark:hover:bg-white/[0.14] flex items-center justify-center text-[#0A131A]/65 dark:text-white/70 active:scale-95 transition-all cursor-pointer"
                aria-label="Close booking dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative rounded-[22px] border border-[#0A131A]/[0.07] dark:border-white/[0.09] bg-[#0A131A]/[0.03] dark:bg-white/[0.045] px-4 py-3.5 space-y-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                  Pay as you talk
                </span>
                <span className="font-display text-sm font-bold tabular-nums text-[#0070FF] dark:text-[#73EBFF]">
                  Rs {perMinuteRate(bookingExpert)}/min
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#0A131A]/62 dark:text-white/62">
                Instant session — {bookingExpert.name} has 5 minutes to accept. Billing starts
                only when you are both in the meeting and stops the moment you leave.
              </p>
            </div>

            <div className="relative">
              <label htmlFor="booking-topic" className="block text-xs font-semibold text-[#0A131A]/80 dark:text-white/80 mb-1.5">
                Session topic
              </label>
              <input
                id="booking-topic"
                type="text"
                value={bookingTopic}
                onChange={(e) => setBookingTopic(e.target.value)}
                placeholder="e.g., Idea validation, fundraising feedback, GTM review"
                className="w-full min-h-[46px] px-4 rounded-[20px] border border-[#0A131A]/[0.1] dark:border-white/[0.11] bg-[#0A131A]/[0.03] dark:bg-white/[0.05] text-sm text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/42 dark:placeholder:text-white/38 focus:bg-white dark:focus:bg-[#0E162B] focus:outline-none focus:border-[#0070FF] dark:focus:border-[#73EBFF]/65 focus:ring-4 focus:ring-[#0070FF]/12 dark:focus:ring-[#73EBFF]/12 transition-all"
              />
            </div>

            <div className="relative flex items-center justify-between gap-3 rounded-[20px] border border-[#0A131A]/[0.07] dark:border-white/[0.09] bg-[#0A131A]/[0.03] dark:bg-white/[0.045] px-4 py-3">
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[#0A131A]/65 dark:text-white/65">
                <Wallet className="w-4 h-4" aria-hidden="true" />
                Wallet balance
              </span>
              <div className="flex items-center gap-2.5">
                <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white tabular-nums">
                  Rs {wallet.balance.toLocaleString('en-US')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddMoney(true)}
                  className="text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:underline cursor-pointer"
                >
                  Add money
                </button>
              </div>
            </div>

            {bookingError && (
              <div
                role="alert"
                className="relative flex items-start gap-2.5 rounded-[18px] border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-3 text-xs font-medium text-rose-700 dark:text-rose-300"
              >
                <span className="flex-1 leading-relaxed">{bookingError}</span>
                <button
                  type="button"
                  onClick={() => setShowAddMoney(true)}
                  className="shrink-0 font-semibold underline underline-offset-2 cursor-pointer"
                >
                  Add money
                </button>
              </div>
            )}

            <div className="relative pt-1 flex items-center gap-2.5 pb-safe sm:pb-0">
              <button
                type="button"
                onClick={() => setBookingExpert(null)}
                className="min-h-[48px] px-5 rounded-full bg-[#0A131A]/[0.06] dark:bg-white/[0.08] hover:bg-[#0A131A]/[0.11] dark:hover:bg-white/[0.14] text-sm font-semibold text-[#0A131A]/85 dark:text-white/85 active:scale-[0.98] transition-all cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 inline mr-1" aria-hidden="true" />
                Back
              </button>
              <button
                type="submit"
                disabled={bookingSubmitting}
                className="flex-1 min-h-[48px] rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/50 dark:ring-white/30 border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] font-display text-sm font-semibold shadow-[0_8px_24px_rgba(91,140,255,0.25)] hover:brightness-105 active:scale-[0.985] transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {bookingSubmitting ? 'Connecting…' : 'Connect now'}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Book a 1-on-1 Specialist Picker Modal */}
      {showBookPicker && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="book-picker-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="book-picker-title" className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                  Book a 1-on-1 Session
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Choose a verified specialist to schedule your consultation
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBookPicker(false)}
                aria-label="Close booking picker"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5 max-h-[340px] overflow-y-auto">
              {experts.map((expert) => (
                <button
                  key={expert.id}
                  type="button"
                  onClick={() => {
                    setShowBookPicker(false);
                    openBooking(expert);
                  }}
                  className="w-full p-3 rounded-2xl border border-[#0A131A]/15 dark:border-white/12 bg-slate-50/80 dark:bg-slate-900/70 hover:border-[#0070FF] dark:hover:border-[#73EBFF]/60 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full overflow-hidden border border-[#0A131A]/15 dark:border-white/15 shrink-0">
                      <ExpertAvatar variant={expert.portraitVariant} avatarUrl={expert.avatarUrl} alt={expert.name} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate">
                          {expert.name}
                        </span>
                        {expert.verified && (
                          <BadgeCheck className="w-3.5 h-3.5 text-[#0070FF] shrink-0" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {expert.role}
                        {expert.isInMeeting ? ' · In a meeting now' : ''}
                      </p>
                    </div>
                  </div>
                  <span className="px-3 py-1.5 rounded-full bg-lynqq-cta-gradient text-[#0A131A] text-xs font-semibold tabular-nums shrink-0">
                    Rs {Math.max(1, Math.round(perMinuteRate(expert)))}+
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-profile-title"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setShowEditProfile(false);
            }}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 id="edit-profile-title" className="font-display text-lg font-bold text-[#0A131A] dark:text-white">
                Edit Profile
              </h2>
              <button
                type="button"
                onClick={() => setShowEditProfile(false)}
                aria-label="Close edit profile"
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="w-16 h-16 rounded-2xl overflow-hidden border border-[#0A131A]/15 dark:border-white/15 bg-lynqq-cta-gradient flex items-center justify-center shrink-0">
                {profilePhoto ? (
                  <img src={profilePhoto} alt={profileName} className="w-full h-full object-cover" />
                ) : (
                  <span className="font-display text-lg font-bold text-[#0A131A]">
                    {profileInitials}
                  </span>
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
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === 'string') {
                        setProfilePhoto(reader.result);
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
                {profilePhoto && (
                  <button
                    type="button"
                    onClick={() => setProfilePhoto(null)}
                    className="min-h-[38px] px-3.5 rounded-full text-xs font-medium text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="profile-name-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Display Name
              </label>
              <input
                id="profile-name-input"
                type="text"
                required
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full min-h-[42px] px-4 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="profile-role-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Role
                </label>
                <input
                  id="profile-role-input"
                  type="text"
                  value={profileRole}
                  onChange={(e) => setProfileRole(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                />
              </div>
              <div>
                <label htmlFor="profile-location-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  Location
                </label>
                <input
                  id="profile-location-input"
                  type="text"
                  value={profileLocation}
                  onChange={(e) => setProfileLocation(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="profile-bio-input" className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Story / Bio
              </label>
              <textarea
                id="profile-bio-input"
                rows={3}
                value={profileBio}
                onChange={(e) => setProfileBio(e.target.value)}
                className="w-full p-3.5 rounded-2xl border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white focus:outline-none focus:border-[#0070FF]"
              />
            </div>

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
                className="min-h-[44px] px-6 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/35 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Profile Top Insight Detail Modal */}
      {activeProfileInsight && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#0A131A]/60 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="profile-insight-title"
        >
          {(() => {
            const author = expertMap.get(activeProfileInsight.expertId) ?? insightPostAuthor(activeProfileInsight);
            return (
              <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold text-[#0070FF] dark:text-[#66B2FF]">
                      {activeProfileInsight.sector} · {activeProfileInsight.readTime}
                    </span>
                    <h2 id="profile-insight-title" className="mt-1 font-display text-lg font-bold text-[#0A131A] dark:text-white">
                      {activeProfileInsight.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveProfileInsight(null)}
                    aria-label="Close insight"
                    className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {activeProfileInsight.mediaUrls && activeProfileInsight.mediaUrls.length > 0 ? (
                  <PostMediaCarousel
                    mediaUrls={activeProfileInsight.mediaUrls}
                    mediaTypes={activeProfileInsight.mediaTypes ?? []}
                    mediaThumbnails={activeProfileInsight.mediaThumbnails ?? []}
                    mediaDurations={activeProfileInsight.mediaDurations ?? []}
                    altText={activeProfileInsight.title}
                    className="rounded-2xl overflow-hidden border border-[#0A131A]/12 dark:border-white/10"
                  />
                ) : activeProfileInsight.videoUrl ? (
                  <video
                    src={activeProfileInsight.videoUrl}
                    poster={activeProfileInsight.videoThumbnailUrl || undefined}
                    controls
                    playsInline
                    className="w-full max-h-72 rounded-2xl bg-black object-contain"
                  />
                ) : activeProfileInsight.imageUrl ? (
                  <img
                    src={activeProfileInsight.imageUrl}
                    alt=""
                    className="w-full max-h-72 rounded-2xl object-contain bg-slate-100 dark:bg-slate-900"
                  />
                ) : null}

                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeProfileInsight.excerpt}
                </p>

                {author && (
                  <div className="pt-2 flex items-center gap-2.5 pb-safe sm:pb-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveProfileInsight(null);
                        setSelectedExpert(author);
                      }}
                      className="flex-1 min-h-[44px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/30 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
                    >
                      View {author.firstName}&apos;s Profile
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Demo Consulting Video Player Modal */}
      {activeDemoVideo && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#0A131A]/65 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-video-title"
        >
          {(() => {
            const author = expertMap.get(activeDemoVideo.expertId);
            return (
              <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 p-6 shadow-xl space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold text-[#0070FF] dark:text-[#66B2FF] tabular-nums">
                      Video · {activeDemoVideo.duration} · {activeDemoVideo.views}
                    </span>
                    <h2 id="demo-video-title" className="mt-1 font-display text-lg font-bold text-[#0A131A] dark:text-white">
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

                {/* Video Stage */}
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
                      {author && (
                        <ExpertAvatar
                          variant={author.portraitVariant}
                          avatarUrl={author.avatarUrl}
                          alt={author.name}
                          className="w-full h-full object-cover opacity-85"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#030408]/85 via-transparent to-[#030408]/25 flex flex-col justify-between p-3.5">
                        <div className="flex items-center justify-between text-[11px] text-white/90">
                          <span className="px-2.5 py-0.5 rounded-full bg-black/50 backdrop-blur-md font-medium">
                            {isDemoPlaying ? 'Playing Video' : 'Paused'}
                          </span>
                          <span className="tabular-nums font-semibold">{activeDemoVideo.duration}</span>
                        </div>

                        <div className="flex items-center justify-center">
                          <button
                            type="button"
                            onClick={() => setIsDemoPlaying((prev) => !prev)}
                            aria-label={isDemoPlaying ? 'Pause video' : 'Play video'}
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

                {activeDemoVideo.chapters.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Session Chapters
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
                )}

                {author && (
                  <div className="pt-1 flex items-center gap-2.5 pb-safe sm:pb-0">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveDemoVideo(null);
                        openBooking(author);
                      }}
                      className="flex-1 min-h-[44px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/30 dark:border-transparent text-[#0A131A] text-sm font-semibold hover:brightness-105 cursor-pointer"
                    >
                      Book 1-on-1 with {author.firstName}
                    </button>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}
      {/* Overlay Chat Card Modal */}
      {showChatOverlay && (() => {
        const partner = expertMap.get(activeThreadExpertId);
        if (!partner) return null;
        return (
          <div
            className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#0A131A]/65 backdrop-blur-xs p-0 sm:p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="direct-chat-overlay-title"
            onClick={() => setShowChatOverlay(false)}
          >
            <div
              className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#0B1020] border border-[#0A131A]/20 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[85dvh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 border border-[#0A131A]/15 dark:border-white/10">
                    <ExpertAvatar variant={partner.portraitVariant} avatarUrl={partner.avatarUrl} alt={partner.name} />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3
                        id="direct-chat-overlay-title"
                        className="font-display text-sm font-bold text-[#0A131A] dark:text-white truncate"
                      >
                        {partner.name}
                      </h3>
                      <BadgeCheck className="w-4 h-4 text-[#0070FF] shrink-0" aria-hidden="true" />
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {partner.role} · Rs {perMinuteRate(partner)}/min
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setShowChatOverlay(false);
                      openBooking(partner);
                    }}
                    className="min-h-[38px] px-3.5 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] text-xs font-semibold hover:brightness-105 cursor-pointer whitespace-nowrap"
                  >
                    Book 1:1
                  </button>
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
                    Start a conversation with {partner.name} about advice, feedback, or an upcoming consultation.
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
                  placeholder={`Message ${partner.name}...`}
                  autoFocus
                  className="flex-1 min-h-[44px] px-4 rounded-full border border-[#0A131A]/30 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-[#0A131A] dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#0070FF]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="min-h-[44px] min-w-[44px] rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] flex items-center justify-center hover:brightness-105 cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        );
      })()}
      <ApplyProfessionalScreen
        isOpen={showApplyProfessionalModal}
        theme={theme}
        onToggleTheme={onToggleTheme}
        userName={profileName}
        defaultRole={profileRole}
        existingApplication={professionalApplication}
        applicationError={professionalApplicationError}
        onSubmit={async (application, documentFiles) => {
          setProfessionalApplicationError(null);
          const form = new FormData();
          form.append(
            'application',
            JSON.stringify({
              roleTitle: application.roleTitle,
              company: application.company,
              sector: application.sector,
              experienceYears: application.experienceYears,
              hourlyRate: application.hourlyRate,
              expertise: application.expertise,
              availabilitySlots: application.availabilitySlots,
              portfolioUrl: application.portfolioUrl,
              pitch: application.pitch,
            }),
          );
          for (const slot of ['gov_id', 'role_proof', 'certifications'] as const) {
            const file = documentFiles[slot];
            if (file) form.append(slot, file);
          }
          const result = await api.post<{ application: ProfessionalApplication }>(
            '/applications',
            form,
          );
          setProfessionalApplication(result.application);
        }}
        onWithdraw={async () => {
          await api.delete('/applications/me');
          setProfessionalApplication(null);
        }}
        onClose={() => setShowApplyProfessionalModal(false)}
      />
      <AddMoneyScreen
        isOpen={showAddMoney}
        userName={profileName}
        balance={wallet.balance}
        onClose={() => setShowAddMoney(false)}
        onConfirmAdd={handleAddMoney}
      />
      <WalletSupportScreen
        isOpen={showWalletSupport}
        userName={profileName}
        transactions={wallet.transactions}
        onClose={() => setShowWalletSupport(false)}
      />

      {meetingConsultation && user?.id && (
        <MeetingRoom
          consultation={meetingConsultation}
          userId={user.id}
          userName={profileName}
          isMentor={false}
          onClose={() => {
            setMeetingConsultation(null);
            void loadSessions();
            void loadWallet();
          }}
          onEnded={(updated) => {
            setSessions((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          }}
        />
      )}

      {recordingViewer && (
        <RecordingPlayer
          consultationId={recordingViewer.id}
          initialUrl={recordingViewer.url}
          userEmail={user?.email}
          onClose={() => setRecordingViewer(null)}
          onRefreshed={(url) =>
            setRecordingViewer((prev) => (prev ? { ...prev, url } : prev))
          }
        />
      )}

      {/* New Booking Modal with Instant Connect */}
      {bookingMentor && (
        <BookConsultationModal
          mentor={{
            id: bookingMentor.id,
            name: bookingMentor.name,
            roleTitle: bookingMentor.role,
            company: bookingMentor.company,
            avatarUrl: bookingMentor.photoUrl || bookingMentor.avatarUrl || null,
            bio: bookingMentor.bio || null,
            hourlyRate: bookingMentor.ratePerHour || 0,
            perMinuteRate: perMinuteRate(bookingMentor),
            availabilitySlots: bookingMentor.availableSlots || [],
            isOnline: bookingMentor.isOnline || false,
          }}
          isOpen={!!bookingMentor}
          onClose={() => setBookingMentor(null)}
          onBooked={(consultationId) => {
            setBookingMentor(null);
            setSessionNotice('Consultation booked successfully! Check your sessions tab.');
            void loadSessions();
          }}
          onInstantConnect={(consultationId) => {
            const waiting = { mentorName: bookingMentor.name, consultationId };
            instantWaitingRef.current = waiting;
            setInstantWaiting(waiting);
            sendInstantConnectRequest(bookingMentor.id, consultationId);
          }}
        />
      )}

      {/* Session + message toasts (always mounted, every tab) */}
      {(sessionNotice || messageToast || sessionReminder || mentorFreeToastId) && (
        <div className="fixed inset-x-4 bottom-24 z-[90] mx-auto flex w-full max-w-md flex-col gap-2.5 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:mx-0 sm:w-[340px]">
          {mentorFreeToastId && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-[24px] border border-[#0A131A]/[0.1] dark:border-white/[0.13] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 px-4 py-3 text-xs font-medium text-[#0A131A] dark:text-white shadow-[0_18px_46px_-10px_rgba(10,19,26,0.18)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.7)]"
            >
              <span className="leading-snug">
                {experts.find((e) => e.id === mentorFreeToastId)?.name ?? 'A mentor you follow'} is
                available now.
              </span>
              <button
                type="button"
                onClick={() => {
                  const expert = experts.find((e) => e.id === mentorFreeToastId);
                  setMentorFreeToastId(null);
                  if (expert) setBookingMentor(expert);
                  else setActiveTab('experts');
                }}
                className="shrink-0 rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/40 border border-[#0A131A]/15 dark:border-transparent px-3.5 py-1.5 font-display text-xs font-semibold text-[#0A131A] hover:brightness-105 active:scale-95 transition-all cursor-pointer"
              >
                Connect
              </button>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setMentorFreeToastId(null)}
                className="shrink-0 flex h-7 w-7 items-center justify-center rounded-full text-[#0A131A]/55 dark:text-white/60 hover:bg-[#0A131A]/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {sessionReminder && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-[24px] border border-[#0A131A]/[0.1] dark:border-white/[0.13] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 px-4 py-3 text-xs font-medium text-[#0A131A] dark:text-white shadow-[0_18px_46px_-10px_rgba(10,19,26,0.18)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.7)]"
            >
              <span className="leading-snug">
                {sessionReminder.kind === 'join-window-open'
                  ? sessionReminder.status === 'accepted'
                    ? 'Your session room is open — join now.'
                    : 'Your session is starting soon; the mentor has not accepted yet.'
                  : 'Your session starts in 15 minutes.'}
              </span>
              {sessionReminder.kind === 'join-window-open' && sessionReminder.status === 'accepted' && (
                <button
                  type="button"
                  onClick={() => void handleJoinReminderSession(sessionReminder.consultationId)}
                  className="shrink-0 rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/40 border border-[#0A131A]/15 dark:border-transparent px-3.5 py-1.5 font-display text-xs font-semibold text-[#0A131A] hover:brightness-105 active:scale-95 transition-all cursor-pointer"
                >
                  Join
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss reminder"
                onClick={() => setSessionReminder(null)}
                className="shrink-0 flex h-7 w-7 items-center justify-center rounded-full text-[#0A131A]/55 dark:text-white/60 hover:bg-[#0A131A]/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {sessionNotice && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-[24px] border border-[#0A131A]/[0.1] dark:border-white/[0.13] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 px-4 py-3 text-xs font-medium text-[#0A131A] dark:text-white shadow-[0_18px_46px_-10px_rgba(10,19,26,0.18)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.7)]"
            >
              <span className="leading-snug">{sessionNotice}</span>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setSessionNotice('')}
                className="shrink-0 flex h-7 w-7 items-center justify-center rounded-full text-[#0A131A]/55 dark:text-white/60 hover:bg-[#0A131A]/[0.06] dark:hover:bg-white/[0.1] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
          {messageToast && (
            <button
              type="button"
              role="status"
              onClick={() => {
                setMessageToast(null);
                openDirectMessage(messageToast.expertId);
              }}
              className="w-full rounded-[24px] border border-[#0A131A]/[0.1] dark:border-white/[0.13] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 px-4 py-3 text-left text-xs font-medium text-[#0A131A] dark:text-white shadow-[0_18px_46px_-10px_rgba(10,19,26,0.18)] dark:shadow-[0_22px_54px_-12px_rgba(0,0,0,0.7)] hover:brightness-[1.02] active:scale-[0.99] transition-all cursor-pointer"
            >
              <span className="block font-display font-semibold text-[#0070FF] dark:text-[#73EBFF]">New message</span>
              <span className="mt-0.5 block truncate text-[#0A131A]/70 dark:text-white/70">{messageToast.text}</span>
            </button>
          )}
        </div>
      )}


      {/* Instant Connect waiting loader (mentor has 5 minutes to respond) */}
      {instantWaiting && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-[#030408]/60 dark:bg-[#030408]/72 backdrop-blur-lg p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Waiting for mentor to accept"
        >
          <div className="relative w-full max-w-sm overflow-hidden rounded-[30px] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 border border-[#0A131A]/[0.09] dark:border-white/[0.12] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] p-6 text-center shadow-[0_24px_64px_-12px_rgba(10,19,26,0.22)] dark:shadow-[0_32px_80px_-12px_rgba(0,0,0,0.78)]">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(0,112,255,0.11),transparent_78%)] dark:bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.26),transparent_78%)]"
              aria-hidden="true"
            />
            <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-[16px] bg-[#0070FF]/10 dark:bg-[#73EBFF]/12 ring-1 ring-[#0070FF]/20 dark:ring-[#73EBFF]/20">
              <Loader2 className="h-6 w-6 animate-spin text-[#0070FF] dark:text-[#73EBFF]" aria-hidden="true" />
            </span>
            <h2 className="relative mt-4 font-display text-lg font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white">
              Waiting for {instantWaiting.mentorName}…
            </h2>
            <p className="relative mt-1.5 text-sm text-[#0A131A]/62 dark:text-white/62">
              Your instant request expires in{' '}
              <span className="font-semibold tabular-nums text-[#0070FF] dark:text-[#73EBFF]">
                {Math.floor(instantSecondsLeft / 60)}:{String(instantSecondsLeft % 60).padStart(2, '0')}
              </span>
            </p>
            <p className="relative mt-2 text-xs leading-relaxed text-[#0A131A]/52 dark:text-white/50">
              If there is no response within 5 minutes, the request is declined automatically.
            </p>
            <button
              type="button"
              onClick={() => void handleCancelInstantWaiting()}
              className="relative mt-5 min-h-[46px] w-full rounded-full bg-rose-500/10 hover:bg-rose-500/16 border border-rose-500/25 text-rose-600 dark:text-rose-300 font-display text-sm font-semibold active:scale-[0.98] transition-all cursor-pointer"
            >
              Cancel request
            </button>
          </div>
        </div>
      )}

      {/* Instant Connect: mentor accepted — we are adding you to the meeting */}
      {instantAccepted && (
        <div
          className="fixed inset-0 z-[86] flex items-center justify-center bg-[#030408]/60 dark:bg-[#030408]/72 backdrop-blur-lg p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mentor accepted your request"
        >
          <div className="relative w-full max-w-sm overflow-hidden rounded-[30px] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 border border-[#0A131A]/[0.09] dark:border-white/[0.12] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] p-6 text-center shadow-[0_24px_64px_-12px_rgba(10,19,26,0.22)] dark:shadow-[0_32px_80px_-12px_rgba(0,0,0,0.78)]">
            <div
              className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(0,112,255,0.11),transparent_78%)] dark:bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.26),transparent_78%)]"
              aria-hidden="true"
            />
            {instantAccepted.error ? (
              <>
                <h2 className="relative font-display text-lg font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white">
                  Could not join the meeting
                </h2>
                <p className="relative mt-2 text-sm text-[#0A131A]/62 dark:text-white/62">
                  {instantAccepted.error}
                </p>
                <button
                  type="button"
                  onClick={() => setInstantAccepted(null)}
                  className="relative mt-5 min-h-[46px] w-full rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/45 border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] font-display text-sm font-semibold hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer"
                >
                  Close
                </button>
              </>
            ) : (
              <>
                <span className="relative mx-auto flex h-12 w-12 items-center justify-center rounded-[16px] bg-lynqq-cta-gradient ring-1 ring-white/30 shadow-[0_8px_22px_rgba(91,140,255,0.26)]">
                  <Check className="h-6 w-6 text-[#0A131A]" aria-hidden="true" />
                </span>
                <h2 className="relative mt-4 font-display text-lg font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white">
                  {instantAccepted.mentorName} accepted your request
                </h2>
                <p className="relative mt-2 flex items-center justify-center gap-2 text-sm text-[#0A131A]/62 dark:text-white/62">
                  <Loader2 className="h-4 w-4 animate-spin text-[#0070FF] dark:text-[#73EBFF]" aria-hidden="true" />
                  We are adding you to the meeting…
                </p>
              </>
            )}
          </div>
        </div>
      )}

      {/* Instant Connect: mentor declined/expired — stays until dismissed */}
      {instantDeclined && (
        <div
          className="fixed inset-0 z-[86] flex items-center justify-center bg-[#030408]/60 dark:bg-[#030408]/72 backdrop-blur-lg p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Request declined"
        >
          <div className="relative w-full max-w-sm overflow-hidden rounded-[30px] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 border border-[#0A131A]/[0.09] dark:border-white/[0.12] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] p-6 text-center shadow-[0_24px_64px_-12px_rgba(10,19,26,0.22)] dark:shadow-[0_32px_80px_-12px_rgba(0,0,0,0.78)]">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[16px] bg-rose-500/12 ring-1 ring-rose-500/20">
              <X className="h-6 w-6 text-rose-500 dark:text-rose-400" aria-hidden="true" />
            </span>
            <h2 className="mt-4 font-display text-lg font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white">
              {instantDeclined.message.includes('expired')
                ? 'Request expired'
                : instantDeclined.message.includes('cancelled')
                  ? 'Request cancelled'
                  : 'Request declined'}
            </h2>
            <p className="mt-2 text-sm text-[#0A131A]/62 dark:text-white/62">
              {instantDeclined.message}
            </p>
            <button
              type="button"
              onClick={() => setInstantDeclined(null)}
              className="mt-5 min-h-[46px] w-full rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/45 border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] font-display text-sm font-semibold hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Compulsory feedback for a completed session opened from the list */}
      {feedbackSession && (
        <div
          className="fixed inset-0 z-[86] flex items-center justify-center bg-[#030408]/60 dark:bg-[#030408]/72 backdrop-blur-lg p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Rate your session"
        >
          <SessionFeedbackForm
            consultationId={feedbackSession.id}
            mentorName={feedbackSession.mentor.name}
            onSubmitted={() => {
              setFeedbackSession(null);
              void loadSessions({ silent: true });
            }}
          />
        </div>
      )}

    </div>
  );
};
