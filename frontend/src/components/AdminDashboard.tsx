import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDownToLine,
  ArrowRight,
  BadgeCheck,
  Bell,
  BriefcaseBusiness,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  LayoutGrid,
  LogOut,
  Mail,
  MapPin,
  Moon,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  Star,
  Sun,
  TriangleAlert,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../App';
import { ApiError, api } from '../lib/api';
import type { AuthUser } from '../lib/auth';
import { useAuth } from '../auth/AuthContext';
import type { WithdrawalRequestDto } from '../lib/wallet';
import { usePresenceSocket } from '../hooks/usePresenceSocket';
import { LynqqLogo } from './LynqqLogo';
import {
  ADMIN_STYLE,
  AdminAvatar,
  AdminPagination,
  BACK,
  Count,
  DeltaBadge,
  EXPO,
  Equaliser,
  HealthGauge,
  InfoDot,
  Land,
  MiniBars,
  MiniRing,
  Odometer,
  PillTabs,
  RiseTitle,
  Segmented,
  SideSheet,
  SparkLine,
  StatusDot,
  formatDate,
  inr,
  inrCompact,
  num,
  relTimeFromIso,
} from './admin/AdminPrimitives';
import {
  ActivityHeatmap,
  CommissionMonthlyChart,
  MonthlyActivityChart,
  PlatformDonut,
  type MonthlyBucket,
} from './admin/AdminAnalyticsCharts';

type AdminSection =
  | 'overview'
  | 'applications'
  | 'withdrawals'
  | 'commission'
  | 'users'
  | 'feedback'
  | 'admins';
type OverviewScope = 'all' | 'mentors' | 'payouts';
type CommissionLedgerTab = 'sessions' | 'payouts' | 'calculator';
type ApplicationStatus = 'Pending Approval' | 'Approved' | 'Rejected';
type StatusFilter = 'All' | ApplicationStatus;
type WithdrawalFilter = 'all' | 'pending' | 'approved' | 'rejected';
type UserRoleFilter = 'all' | 'user' | 'mentor' | 'admin';
type FeedbackFilter = 'all' | 'unreviewed' | 'flagged' | 'reviewed';

interface AdminFeedback {
  id: string;
  consultationId: string;
  memberName: string;
  mentorName: string;
  rating: number;
  comment: string | null;
  reviewed: boolean;
  createdAt: string;
}

interface AdminMonthlyRow {
  month: number;
  signups: number;
  applications: number;
  payoutAmount: number;
  payoutCount: number;
  feedbackCount: number;
  sessionsCompleted: number;
  /** Gross completed-session billing that month, ₹ (real aggregate). */
  revenue?: number;
  /** Platform commission retained that month, ₹ (real aggregate). */
  commission?: number;
  /** Net mentor earnings credited that month, ₹ (real aggregate). */
  mentorEarnings?: number;
}

interface AdminOverview {
  userCount: number;
  mentorCount?: number;
  memberCount?: number;
  adminCount?: number;
  emailVerifiedCount?: number;
  applicationCount: number;
  applicationsByStatus: {
    pending: number;
    approved: number;
    rejected: number;
  };
  sessions?: {
    total: number;
    completed: number;
    inProgress: number;
    pending: number;
    accepted: number;
    cancelled: number;
    declined: number;
    revenue: number;
    /** Total 30% platform commission retained across completed sessions, ₹. */
    commission?: number;
    /** Total net mentor earnings credited after commission, ₹. */
    mentorEarnings?: number;
    commissionPercent?: number;
  };
  withdrawals?: {
    pending: { count: number; amount: number };
    approved: { count: number; amount: number };
    rejected: { count: number; amount: number };
  };
  feedback?: {
    total: number;
    unreviewed: number;
    flagged: number;
    averageRating: number;
  };
  monthly?: AdminMonthlyRow[];
  year?: number;
}

interface AdminUser extends AuthUser {
  createdAt: string;
  emailVerified: boolean;
}

interface ApplicationDocument {
  id: 'gov_id' | 'role_proof' | 'certifications';
  label: string;
  required: boolean;
  fileName: string;
  fileSize: string;
}

interface AdminApplication {
  id: string;
  roleTitle: string;
  company: string;
  headlineRole: string;
  sector: string;
  experienceYears: string;
  hourlyRate: number;
  perMinuteRatePaise?: number;
  perMinuteRate?: number;
  expertise: string[];
  availabilitySlots: string[];
  portfolioUrl: string;
  pitch: string;
  documents: ApplicationDocument[];
  status: ApplicationStatus;
  submittedAt: string;
  reviewedAt: string | null;
  applicant: AdminUser | null;
}

interface PageResult<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
}

interface AdminDashboardProps {
  theme: ThemeMode;
  onToggleTheme?: () => void;
  adminUser?: AuthUser | null;
  onSignOut: () => void;
}

const SECTION_TITLES: Record<AdminSection, string> = {
  overview: 'Dashboard',
  applications: 'Applications',
  withdrawals: 'Withdrawals',
  commission: 'Revenue',
  users: 'Users',
  feedback: 'Feedback',
  admins: 'Admins',
};

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return 'The admin dashboard could not load. Please try again.';
}

function getAppPerMinuteRate(app: AdminApplication): number {
  if (typeof app.perMinuteRate === 'number' && app.perMinuteRate > 0) return app.perMinuteRate;
  if (typeof app.perMinuteRatePaise === 'number' && app.perMinuteRatePaise > 0) {
    return Math.round(app.perMinuteRatePaise / 100);
  }
  return Math.round((app.hourlyRate || 0) / 60);
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  theme,
  onToggleTheme,
  adminUser,
  onSignOut,
}) => {
  const reduce = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const [section, setSection] = useState<AdminSection>('overview');
  const [scope, setScope] = useState<OverviewScope>('all');
  const currentYear = new Date().getFullYear();
  const [chartYear, setChartYear] = useState<number>(currentYear);

  // Filters & Pagination
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [appQuery, setAppQuery] = useState('');
  const [withdrawalFilter, setWithdrawalFilter] = useState<WithdrawalFilter>('all');
  const [withdrawalQuery, setWithdrawalQuery] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<UserRoleFilter>('all');
  const [userQuery, setUserQuery] = useState('');
  const [feedbackFilter, setFeedbackFilter] = useState<FeedbackFilter>('all');
  const [feedbackQuery, setFeedbackQuery] = useState('');
  const [commissionChartMode, setCommissionChartMode] = useState<'commission' | 'sessions'>('commission');
  const [commissionLedgerTab, setCommissionLedgerTab] = useState<CommissionLedgerTab>('sessions');
  const [commissionQuery, setCommissionQuery] = useState('');
  const [calcRatePerMin, setCalcRatePerMin] = useState<number>(50);
  const [calcDurationMin, setCalcDurationMin] = useState<number>(30);
  const [usersPage, setUsersPage] = useState(1);
  const [applicationsPage, setApplicationsPage] = useState(1);

  // Server state
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<PageResult<AdminUser> | null>(null);
  const [applications, setApplications] = useState<PageResult<AdminApplication> | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequestDto[]>([]);
  const [feedback, setFeedback] = useState<AdminFeedback[]>([]);
  const [admins, setAdmins] = useState<AuthUser[]>([]);
  const [newAdminPrefix, setNewAdminPrefix] = useState('');
  const [creatingAdmin, setCreatingAdmin] = useState(false);
  const [generatedCred, setGeneratedCred] = useState<{
    email: string;
    password: string | null;
    promoted: boolean;
  } | null>(null);
  const [copiedCredField, setCopiedCredField] = useState<'email' | 'password' | null>(null);
  const copiedCredTimerRef = useRef<number | null>(null);
  const { user: currentUser } = useAuth();
  const [loading, setLoading] = useState(true);
  const [busyApplicationId, setBusyApplicationId] = useState<string | null>(null);
  const [busyWithdrawalId, setBusyWithdrawalId] = useState<string | null>(null);
  const [busyFeedbackId, setBusyFeedbackId] = useState<string | null>(null);

  // Drawers, Modals, Notifications, Toasts
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [selectedWithdrawalId, setSelectedWithdrawalId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedFeedbackId, setSelectedFeedbackId] = useState<string | null>(null);
  const [bellOpen, setBellOpen] = useState(false);
  const [exported, setExported] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<{
    application: AdminApplication;
    document: ApplicationDocument;
    url: string;
  } | null>(null);
  const [previewLoadingKey, setPreviewLoadingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);

  const { onWithdrawalUpdate } = usePresenceSocket();

  const pushToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (copiedCredTimerRef.current !== null) {
        window.clearTimeout(copiedCredTimerRef.current);
      }
    };
  }, []);

  const copyCredentialField = useCallback(
    async (field: 'email' | 'password', value: string) => {
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedCredField(field);
      if (copiedCredTimerRef.current !== null) {
        window.clearTimeout(copiedCredTimerRef.current);
      }
      copiedCredTimerRef.current = window.setTimeout(() => {
        setCopiedCredField(null);
      }, 2000);
      pushToast(field === 'email' ? 'Admin email copied.' : 'Temporary password copied.');
    },
    [pushToast],
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const applicationQuery = new URLSearchParams({
        page: String(applicationsPage),
        limit: '25',
      });
      if (statusFilter !== 'All') applicationQuery.set('status', statusFilter);

      const [nextOverview, nextUsers, nextApplications, nextWithdrawals, nextFeedback, nextAdmins] =
        await Promise.all([
          api.get<AdminOverview>(`/admin/overview?year=${chartYear}`),
          api.get<PageResult<AdminUser>>(`/admin/users?page=${usersPage}&limit=25`),
          api.get<PageResult<AdminApplication>>(
            `/admin/applications?${applicationQuery.toString()}`,
          ),
          api.get<{ withdrawals: WithdrawalRequestDto[] }>('/admin/withdrawals'),
          api.get<{ feedback: AdminFeedback[] }>('/admin/feedback'),
          api.get<{ admins: AuthUser[] }>('/admin/admins').catch(() => ({ admins: [] })),
        ]);
      setOverview(nextOverview);
      setUsers(nextUsers);
      setApplications(nextApplications);
      setWithdrawals(nextWithdrawals.withdrawals);
      setFeedback(nextFeedback.feedback);
      setAdmins(nextAdmins.admins);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [applicationsPage, chartYear, statusFilter, usersPage]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    onWithdrawalUpdate(() => {
      void loadDashboard();
    });
  }, [loadDashboard, onWithdrawalUpdate]);

  // Close bell popover on Escape or outside click
  useEffect(() => {
    if (!bellOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBellOpen(false);
    };
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('[data-la-bell]')) setBellOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [bellOpen]);

  useEffect(() => {
    if (!previewDocument) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewDocument(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDocument]);

  const navigateTo = useCallback((next: AdminSection) => {
    setSection(next);
    setBellOpen(false);
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Circular radial View Transition wipe when toggling theme from the dock
  const handleThemeToggle = (btn: HTMLElement | null) => {
    if (!onToggleTheme) return;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => { ready: Promise<void> };
    };
    if (!doc.startViewTransition || reduce || !btn) {
      onToggleTheme();
      return;
    }
    const r = btn.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const end = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    doc
      .startViewTransition(() => onToggleTheme())
      .ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${end}px at ${x}px ${y}px)`] },
          { duration: 580, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' },
        );
      })
      .catch(() => {
        /* decorative transition fallback */
      });
  };

  /* ── Real Admin Mutations ────────────────────────────────────────────── */
  const updateApplication = async (
    applicationId: string,
    status: 'Approved' | 'Rejected',
  ) => {
    setBusyApplicationId(applicationId);
    setErrorMessage('');
    try {
      await api.patch(`/admin/applications/${applicationId}`, { status });
      pushToast(
        status === 'Approved'
          ? 'Application approved — applicant is now a verified mentor.'
          : 'Application rejected.',
      );
      await loadDashboard();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyApplicationId(null);
    }
  };

  const updateWithdrawal = async (
    withdrawalId: string,
    status: 'approved' | 'rejected',
  ) => {
    setBusyWithdrawalId(withdrawalId);
    setErrorMessage('');
    try {
      await api.patch(`/admin/withdrawals/${withdrawalId}`, { status });
      pushToast(
        status === 'approved'
          ? 'Withdrawal approved — ready for payout completion.'
          : 'Withdrawal rejected — amount refunded to mentor wallet.',
      );
      await loadDashboard();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyWithdrawalId(null);
    }
  };

  const markFeedbackReviewed = async (feedbackId: string) => {
    setBusyFeedbackId(feedbackId);
    setErrorMessage('');
    try {
      await api.patch(`/admin/feedback/${feedbackId}`, { reviewed: true });
      setFeedback((prev) =>
        prev.map((f) => (f.id === feedbackId ? { ...f, reviewed: true } : f)),
      );
      pushToast('Session feedback marked as reviewed.');
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyFeedbackId(null);
    }
  };

  const openDocument = async (
    application: AdminApplication,
    document: ApplicationDocument,
  ) => {
    setPreviewLoadingKey(`${application.id}:${document.id}`);
    setErrorMessage('');
    try {
      const result = await api.get<{ url: string }>(
        `/admin/applications/${application.id}/documents/${document.id}`,
      );
      setPreviewDocument({ application, document, url: result.url });
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setPreviewLoadingKey(null);
    }
  };

  const downloadDocument = async (
    applicationId: string,
    documentId: ApplicationDocument['id'],
  ) => {
    setErrorMessage('');
    try {
      const result = await api.get<{ url: string }>(
        `/admin/applications/${applicationId}/documents/${documentId}?download=1`,
      );
      window.location.assign(result.url);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  };

  /* ── Real Derived Metrics for Bento Tiles, Gauge, Bar Chart, Heatmap, Donut ── */
  const derived = useMemo(() => {
    const userItems = users?.items ?? [];
    const appItems = applications?.items ?? [];
    const totalUsers = overview?.userCount ?? users?.total ?? 0;
    const pendingApps = overview?.applicationsByStatus.pending ?? 0;
    const approvedApps = overview?.applicationsByStatus.approved ?? 0;
    const rejectedApps = overview?.applicationsByStatus.rejected ?? 0;
    const totalApps = overview?.applicationCount ?? appItems.length;

    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending');
    const approvedWithdrawals = withdrawals.filter((w) => w.status === 'approved');
    const rejectedWithdrawals = withdrawals.filter((w) => w.status === 'rejected');
    // Server aggregates (all records) win over list-slice derivations.
    const pendingPayoutSum =
      overview?.withdrawals?.pending.amount ??
      pendingWithdrawals.reduce((s, w) => s + w.amount, 0);
    const approvedPayoutSum =
      overview?.withdrawals?.approved.amount ??
      approvedWithdrawals.reduce((s, w) => s + w.amount, 0);
    const totalPayoutSum =
      overview?.withdrawals
        ? overview.withdrawals.pending.amount +
          overview.withdrawals.approved.amount +
          overview.withdrawals.rejected.amount
        : withdrawals.reduce((s, w) => s + w.amount, 0);

    const unreviewedFeedback = feedback.filter((f) => !f.reviewed);
    const flaggedFeedback = feedback.filter((f) => f.rating <= 2 && !f.reviewed);
    const avgRating =
      overview?.feedback && overview.feedback.total > 0
        ? overview.feedback.averageRating
        : feedback.length > 0
          ? feedback.reduce((s, f) => s + f.rating, 0) / feedback.length
          : 0;

    const verifiedUsers =
      overview?.emailVerifiedCount ?? userItems.filter((u) => u.emailVerified).length;
    const verifiedRatio = totalUsers > 0 ? verifiedUsers / totalUsers : 1;
    const approvalRate = totalApps > 0 ? approvedApps / totalApps : 0;
    const payoutClearanceRate =
      withdrawals.length > 0
        ? (withdrawals.length - pendingWithdrawals.length) / withdrawals.length
        : 1;
    const feedbackClearanceRate =
      feedback.length > 0 ? (feedback.length - flaggedFeedback.length) / feedback.length : 1;

    // Platform Health Score (0-100) tailored by active Overview scope
    const baseScore = Math.round(
      verifiedRatio * 30 +
        (totalApps > 0 ? ((totalApps - pendingApps) / totalApps) * 25 : 25) +
        payoutClearanceRate * 25 +
        (feedback.length > 0 ? (avgRating / 5) * 20 : 20),
    );
    const mentorScore = Math.round(
      (totalApps > 0 ? ((totalApps - pendingApps) / totalApps) * 55 : 55) +
        (feedback.length > 0 ? (avgRating / 5) * 45 : 45),
    );
    const payoutScore = Math.round(payoutClearanceRate * 75 + feedbackClearanceRate * 25);

    const healthScore =
      scope === 'mentors' ? mentorScore : scope === 'payouts' ? payoutScore : baseScore;

    // 12-month buckets for selected chartYear
    const buckets: MonthlyBucket[] = Array.from({ length: 12 }, (_, idx) => ({
      monthIndex: idx,
      signups: 0,
      applications: 0,
      payoutAmount: 0,
      payoutCount: 0,
      feedbackCount: 0,
      sessionsCompleted: 0,
    }));

    const addMonth = (iso: string | undefined | null, fn: (b: MonthlyBucket) => void) => {
      if (!iso) return;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime()) || d.getFullYear() !== chartYear) return;
      const b = buckets[d.getMonth()];
      if (b) fn(b);
    };

    userItems.forEach((u) => addMonth(u.createdAt, (b) => { b.signups += 1; }));
    appItems.forEach((a) => addMonth(a.submittedAt, (b) => { b.applications += 1; }));
    withdrawals.forEach((w) =>
      addMonth(w.createdAt, (b) => {
        b.payoutAmount += w.amount;
        b.payoutCount += 1;
      }),
    );
    feedback.forEach((f) => addMonth(f.createdAt, (b) => { b.feedbackCount += 1; }));

    // Server monthly series (all records for the year) beats page slices.
    if (overview?.monthly && overview.year === chartYear) {
      for (const row of overview.monthly) {
        const bucket = buckets[row.month - 1];
        if (!bucket) continue;
        bucket.signups = row.signups;
        bucket.applications = row.applications;
        bucket.payoutAmount = row.payoutAmount;
        bucket.payoutCount = row.payoutCount;
        bucket.feedbackCount = row.feedbackCount;
        bucket.sessionsCompleted = row.sessionsCompleted;
        bucket.revenue = row.revenue;
        bucket.commission = row.commission;
        bucket.mentorEarnings = row.mentorEarnings;
      }
    }

    // 4×7 Activity Heatmap from real timestamps
    const heatGrid: number[][] = Array.from({ length: 4 }, () => Array(7).fill(0));
    const pushHeat = (iso: string | undefined | null) => {
      if (!iso) return;
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return;
      const dayIdx = (d.getDay() + 6) % 7; // Mon=0 .. Sun=6
      const hr = d.getHours();
      const rowIdx = hr < 8 ? 0 : hr < 12 ? 1 : hr < 16 ? 2 : 3;
      const row = heatGrid[rowIdx];
      if (row) row[dayIdx] = (row[dayIdx] ?? 0) + 1;
    };
    if (scope === 'all' || scope === 'mentors') {
      userItems.forEach((u) => pushHeat(u.createdAt));
      appItems.forEach((a) => pushHeat(a.submittedAt));
      feedback.forEach((f) => pushHeat(f.createdAt));
    }
    if (scope === 'all' || scope === 'payouts') {
      withdrawals.forEach((w) => pushHeat(w.createdAt));
    }

    // Mini visualization series
    const curMonth = new Date().getMonth();
    const last3Activity = [2, 1, 0].map((offset) => {
      const idx = (curMonth - offset + 12) % 12;
      const b = buckets[idx];
      if (!b) return 1;
      return scope === 'payouts'
        ? Math.max(1, b.payoutCount)
        : scope === 'mentors'
          ? Math.max(1, b.applications)
          : Math.max(1, b.signups + b.applications);
    });

    const sparkSeries = Array.from({ length: 8 }, (_, idx) => {
      const mIdx = (curMonth - 7 + idx + 12) % 12;
      const b = buckets[mIdx];
      return scope === 'mentors'
        ? (b?.applications ?? 0)
        : (b?.payoutAmount ?? 0);
    });

    const ratingBuckets = [1, 2, 3, 4, 5].map(
      (star) => feedback.filter((f) => f.rating === star).length,
    );
    const maxStar = Math.max(1, ...ratingBuckets);
    const equaliserSeries = [
      ratingBuckets[0] / maxStar,
      0.28,
      ratingBuckets[1] / maxStar,
      0.38,
      ratingBuckets[2] / maxStar,
      0.52,
      ratingBuckets[3] / maxStar,
      0.7,
      ratingBuckets[4] / maxStar,
      avgRating / 5 || 0.85,
    ];

    const avgRate =
      appItems.length > 0
        ? Math.round(appItems.reduce((s, a) => s + getAppPerMinuteRate(a), 0) / appItems.length)
        : 0;

    // 30% Platform Commission Analytics (derived from existing overview + withdrawals)
    const commissionPercent = overview?.sessions?.commissionPercent ?? 30;
    const mentorSharePercent = 100 - commissionPercent;
    const grossRevenue = overview?.sessions?.revenue ?? 0;
    const platformCommission = overview?.sessions?.commission ?? 0;
    const mentorEarnings =
      overview?.sessions?.mentorEarnings ?? Math.max(0, grossRevenue - platformCommission);
    const completedSessions = overview?.sessions?.completed ?? 0;
    const totalSessions = overview?.sessions?.total ?? 0;
    const inProgressSessions = overview?.sessions?.inProgress ?? 0;
    const acceptedSessions = overview?.sessions?.accepted ?? 0;
    const pendingSessions = overview?.sessions?.pending ?? 0;
    const cancelledSessions = overview?.sessions?.cancelled ?? 0;
    const declinedSessions = overview?.sessions?.declined ?? 0;

    const avgCommissionPerSession =
      completedSessions > 0 ? platformCommission / completedSessions : 0;
    const avgGrossPerSession =
      completedSessions > 0 ? grossRevenue / completedSessions : 0;
    const effectiveCommissionRate =
      grossRevenue > 0 ? (platformCommission / grossRevenue) * 100 : commissionPercent;
    const sessionCompletionRate =
      totalSessions > 0 ? completedSessions / totalSessions : 0;
    const mentorPayoutCoverage =
      mentorEarnings > 0 ? Math.min(1, approvedPayoutSum / mentorEarnings) : 0;
    const unwithdrawnMentorBalance = Math.max(
      0,
      mentorEarnings - approvedPayoutSum - pendingPayoutSum,
    );

    // Real per-month commission from the server aggregate; the estimate
    // fallback only applies if an older API response lacks the field.
    const monthlyCommission = buckets.map((b) => {
      if (typeof b.commission === 'number') return Math.round(b.commission);
      if (b.sessionsCompleted > 0 && avgCommissionPerSession > 0) {
        return Math.round(b.sessionsCompleted * avgCommissionPerSession);
      }
      return 0;
    });

    const monthlyRevenue = buckets.map((b) =>
      typeof b.revenue === 'number' ? Math.round(b.revenue) : 0,
    );

    const last3Commission = [2, 1, 0].map((offset) => {
      const idx = (curMonth - offset + 12) % 12;
      return monthlyCommission[idx] ?? 0;
    });

    const sessionSparkSeries = Array.from({ length: 8 }, (_, idx) => {
      const mIdx = (curMonth - 7 + idx + 12) % 12;
      return buckets[mIdx]?.sessionsCompleted ?? 0;
    });

    const statusCounts = [
      completedSessions,
      inProgressSessions,
      acceptedSessions,
      pendingSessions,
      cancelledSessions,
      declinedSessions,
    ];
    const maxStatusCount = Math.max(1, ...statusCounts);
    const sessionStatusEqualiser = [
      completedSessions / maxStatusCount,
      0.24,
      inProgressSessions / maxStatusCount,
      0.34,
      acceptedSessions / maxStatusCount,
      0.42,
      pendingSessions / maxStatusCount,
      cancelledSessions / maxStatusCount,
      declinedSessions / maxStatusCount,
      sessionCompletionRate || 0.3,
    ];

    return {
      totalUsers,
      pendingApps,
      approvedApps,
      rejectedApps,
      totalApps,
      pendingWithdrawals,
      approvedWithdrawals,
      rejectedWithdrawals,
      pendingPayoutSum,
      approvedPayoutSum,
      totalPayoutSum,
      unreviewedFeedback,
      flaggedFeedback,
      avgRating,
      verifiedUsers,
      verifiedRatio,
      approvalRate,
      payoutClearanceRate,
      healthScore,
      buckets,
      heatGrid,
      last3Activity,
      sparkSeries,
      equaliserSeries,
      avgRate,
      commissionPercent,
      mentorSharePercent,
      grossRevenue,
      platformCommission,
      mentorEarnings,
      completedSessions,
      totalSessions,
      inProgressSessions,
      acceptedSessions,
      pendingSessions,
      cancelledSessions,
      declinedSessions,
      avgCommissionPerSession,
      avgGrossPerSession,
      effectiveCommissionRate,
      sessionCompletionRate,
      mentorPayoutCoverage,
      unwithdrawnMentorBalance,
      monthlyCommission,
      monthlyRevenue,
      last3Commission,
      sessionSparkSeries,
      sessionStatusEqualiser,
    };
  }, [overview, users, applications, withdrawals, feedback, scope, chartYear]);

  // Real Admin Alerts for the Dock Notification Bell
  const alerts = useMemo(() => {
    const list: Array<{
      id: string;
      icon: typeof BriefcaseBusiness;
      text: string;
      sub: string;
      target: AdminSection;
      urgent?: boolean;
    }> = [];

    if (derived.pendingApps > 0) {
      list.push({
        id: 'pending-apps',
        icon: BriefcaseBusiness,
        text: `${derived.pendingApps} mentor application${derived.pendingApps > 1 ? 's' : ''} awaiting review`,
        sub: 'Review verification documents & approve',
        target: 'applications',
        urgent: true,
      });
    }
    if (derived.pendingWithdrawals.length > 0) {
      list.push({
        id: 'pending-withdrawals',
        icon: Wallet,
        text: `${derived.pendingWithdrawals.length} withdrawal request${derived.pendingWithdrawals.length > 1 ? 's' : ''} (${inr(derived.pendingPayoutSum)})`,
        sub: 'Funds held until admin approval',
        target: 'withdrawals',
        urgent: true,
      });
    }
    if (derived.flaggedFeedback.length > 0) {
      list.push({
        id: 'flagged-feedback',
        icon: TriangleAlert,
        text: `${derived.flaggedFeedback.length} low-rating session${derived.flaggedFeedback.length > 1 ? 's' : ''} flagged`,
        sub: 'Rated 2 stars or below — needs review',
        target: 'feedback',
        urgent: true,
      });
    }
    if (list.length === 0) {
      list.push({
        id: 'all-clear',
        icon: BadgeCheck,
        text: 'All admin queues are clear',
        sub: 'No pending applications, payouts, or flags',
        target: 'overview',
      });
    }
    return list;
  }, [derived.pendingApps, derived.pendingWithdrawals.length, derived.pendingPayoutSum, derived.flaggedFeedback.length]);

  const urgentAlertCount = alerts.filter((a) => a.urgent).length;

  const handleExportCsv = () => {
    const rows: (string | number)[][] = [
      ['LYNQQ Admin Report', new Date().toISOString()],
      [],
      ['Metric', 'Value'],
      ['Total Members', derived.totalUsers],
      ['Total Applications', derived.totalApps],
      ['Pending Applications', derived.pendingApps],
      ['Approved Mentors', derived.approvedApps],
      ['Rejected Applications', derived.rejectedApps],
      ['Pending Withdrawals Count', derived.pendingWithdrawals.length],
      ['Pending Payout Total (INR)', derived.pendingPayoutSum],
      ['Approved Payout Total (INR)', derived.approvedPayoutSum],
      ['Gross Session Billing (INR)', derived.grossRevenue],
      [`Platform Revenue (${derived.commissionPercent}%) (INR)`, derived.platformCommission],
      [`Mentor Net Share (${derived.mentorSharePercent}%) (INR)`, derived.mentorEarnings],
      ['Completed Billable Sessions', derived.completedSessions],
      ['Session Feedback Count', feedback.length],
      ['Average Rating', derived.avgRating.toFixed(2)],
    ];
    const csv = rows
      .map((row) =>
        row
          .map((cell) => (/[",\n]/.test(String(cell)) ? `"${String(cell).replace(/"/g, '""')}"` : String(cell)))
          .join(','),
      )
      .join('\n');
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `lynqq-admin-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      /* ignore sandboxed download restrictions */
    }
    setExported(true);
    window.setTimeout(() => setExported(false), 1600);
    pushToast('Exported LYNQQ admin summary CSV.');
  };

  /* ── Filtered Lists ──────────────────────────────────────────────────── */
  const filteredApplications = useMemo(() => {
    const items = applications?.items ?? [];
    const q = appQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((a) =>
      `${a.headlineRole} ${a.roleTitle} ${a.company} ${a.sector} ${a.applicant?.name ?? ''} ${a.applicant?.email ?? ''}`
        .toLowerCase()
        .includes(q),
    );
  }, [applications, appQuery]);

  const filteredWithdrawals = useMemo(() => {
    const q = withdrawalQuery.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (withdrawalFilter !== 'all' && w.status !== withdrawalFilter) return false;
      if (!q) return true;
      return `${w.mentor?.name ?? ''} ${w.mentor?.email ?? ''} ${w.methodLabel} ${w.amount}`
        .toLowerCase()
        .includes(q);
    });
  }, [withdrawals, withdrawalFilter, withdrawalQuery]);

  const filteredUsers = useMemo(() => {
    const items = users?.items ?? [];
    const q = userQuery.trim().toLowerCase();
    return items.filter((u) => {
      if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
      if (!q) return true;
      return `${u.name} ${u.email} ${u.title ?? ''} ${u.persona ?? ''} ${u.company ?? ''} ${u.location ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [users, userRoleFilter, userQuery]);

  const filteredFeedback = useMemo(() => {
    const q = feedbackQuery.trim().toLowerCase();
    return feedback.filter((f) => {
      if (feedbackFilter === 'unreviewed' && f.reviewed) return false;
      if (feedbackFilter === 'flagged' && !(f.rating <= 2 && !f.reviewed)) return false;
      if (feedbackFilter === 'reviewed' && !f.reviewed) return false;
      if (!q) return true;
      return `${f.mentorName} ${f.memberName} ${f.comment ?? ''}`.toLowerCase().includes(q);
    });
  }, [feedback, feedbackFilter, feedbackQuery]);

  const selectedApplication =
    applications?.items.find((a) => a.id === selectedAppId) ?? null;
  const selectedWithdrawal =
    withdrawals.find((w) => w.id === selectedWithdrawalId) ?? null;
  const selectedUser =
    users?.items.find((u) => u.id === selectedUserId) ?? null;
  const selectedFeedback =
    feedback.find((f) => f.id === selectedFeedbackId) ?? null;

  const filteredCommissionWithdrawals = useMemo(() => {
    const q = commissionQuery.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (w.status === 'rejected') return false;
      if (!q) return true;
      return `${w.mentor?.name ?? ''} ${w.mentor?.email ?? ''} ${w.methodLabel} ${w.status}`
        .toLowerCase()
        .includes(q);
    });
  }, [withdrawals, commissionQuery]);

  const topTabs = [
    { id: 'overview' as const, label: 'Dashboard' },
    { id: 'applications' as const, label: 'Applications', count: derived.pendingApps },
    { id: 'withdrawals' as const, label: 'Withdrawals', count: derived.pendingWithdrawals.length },
    { id: 'commission' as const, label: 'Revenue' },
    { id: 'users' as const, label: 'Users' },
    { id: 'feedback' as const, label: 'Feedback', count: derived.unreviewedFeedback.length },
    { id: 'admins' as const, label: 'Admins', count: admins.length || undefined },
  ];

  const adminDisplayName = adminUser?.name || 'LYNQQ Admin';

  /* ── Dynamic Scope Copy for Health Gauge & Donut ─────────────────────── */
  const gaugeCopy = useMemo(() => {
    if (scope === 'mentors') {
      return derived.pendingApps > 0
        ? {
            title: `${derived.pendingApps} mentor review${derived.pendingApps > 1 ? 's' : ''} waiting`,
            body: 'Approve verified experts promptly so seekers see fresh mentors in discovery.',
            cta: 'Open applications',
            target: 'applications' as AdminSection,
          }
        : {
            title: 'Mentor queue is clear',
            body: `${derived.approvedApps} verified mentors live on LYNQQ with ${derived.avgRating.toFixed(1)}/5 average session quality.`,
            cta: 'View applications',
            target: 'applications' as AdminSection,
          };
    }
    if (scope === 'payouts') {
      return derived.pendingWithdrawals.length > 0
        ? {
            title: `${inr(derived.pendingPayoutSum)} held in queue`,
            body: `${derived.pendingWithdrawals.length} mentor payout request${derived.pendingWithdrawals.length > 1 ? 's' : ''} waiting for release or refund.`,
            cta: 'Review withdrawals',
            target: 'withdrawals' as AdminSection,
          }
        : {
            title: 'All payouts settled',
            body: `${inr(derived.approvedPayoutSum)} approved across mentor wallets with zero pending holds.`,
            cta: 'View withdrawals',
            target: 'withdrawals' as AdminSection,
          };
    }
    const totalPending = derived.pendingApps + derived.pendingWithdrawals.length;
    return totalPending > 0
      ? {
          title: `${totalPending} item${totalPending > 1 ? 's' : ''} need attention`,
          body: `${derived.pendingApps} mentor application${derived.pendingApps === 1 ? '' : 's'} and ${derived.pendingWithdrawals.length} payout${derived.pendingWithdrawals.length === 1 ? '' : 's'} currently awaiting action.`,
          cta: derived.pendingApps >= derived.pendingWithdrawals.length ? 'Review applications' : 'Review withdrawals',
          target: (derived.pendingApps >= derived.pendingWithdrawals.length ? 'applications' : 'withdrawals') as AdminSection,
        }
      : {
          title: 'Ahead of plan',
          body: 'Applications, mentor payouts, and session quality reviews are completely up to date.',
          cta: 'Inspect member directory',
          target: 'users' as AdminSection,
        };
  }, [scope, derived]);

  const donutData = useMemo(() => {
    if (scope === 'payouts') {
      return {
        title: 'Withdrawal status',
        tip: 'Distribution of all mentor payout requests.',
        total: withdrawals.length,
        badgeText: `${Math.round(derived.payoutClearanceRate * 100)}% processed`,
        badgeTone: (derived.pendingWithdrawals.length > 0 ? 'warn' : 'up') as 'up' | 'warn',
        parts: [
          { label: 'Approved', value: derived.approvedWithdrawals.length },
          { label: 'Pending', value: derived.pendingWithdrawals.length },
          { label: 'Rejected', value: derived.rejectedWithdrawals.length },
        ],
      };
    }
    if (scope === 'mentors') {
      return {
        title: 'Application outcomes',
        tip: 'Breakdown of professional mentor applications by review status.',
        total: derived.totalApps,
        badgeText: `${Math.round(derived.approvalRate * 100)}% approved`,
        badgeTone: 'up' as const,
        parts: [
          { label: 'Approved', value: derived.approvedApps },
          { label: 'Pending', value: derived.pendingApps },
          { label: 'Rejected', value: derived.rejectedApps },
        ],
      };
    }
    const items = users?.items ?? [];
    const mentorCount =
      overview?.mentorCount ?? items.filter((u) => u.role === 'mentor').length;
    const adminCount =
      overview?.adminCount ?? items.filter((u) => u.role === 'admin').length;
    const memberCount =
      overview?.memberCount ??
      Math.max(0, items.length - mentorCount - adminCount);
    return {
      title: 'Member roles',
      tip: 'Active accounts on LYNQQ grouped by role.',
      total: derived.totalUsers,
      badgeText: `${Math.round(derived.verifiedRatio * 100)}% verified`,
      badgeTone: 'up' as const,
      parts: [
        { label: 'Advice seekers', value: memberCount },
        { label: 'Mentors', value: mentorCount },
        { label: 'Admins', value: adminCount },
      ],
    };
  }, [scope, withdrawals.length, derived, users]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        ref={rootRef}
        data-theme={theme}
        className="la relative isolate min-h-[100dvh] w-full min-w-0 overflow-x-clip lg:h-[100dvh] lg:overflow-hidden"
      >
        <style>{ADMIN_STYLE}</style>
        <div className="la-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden lg:absolute" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>

        <div className="relative mx-auto flex w-full max-w-[100rem] flex-col lg:h-full">
          {/* ── Floating Vertical Pill Dock (Left on Desktop, Bottom on Mobile) ── */}
          <div className="fixed inset-x-0 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 flex justify-center lg:absolute lg:inset-x-auto lg:bottom-0 lg:left-5 lg:top-0 lg:items-center">
            <motion.nav
              aria-label="Admin quick dock"
              data-la-bell=""
              className="relative flex gap-1 rounded-full bg-[var(--la-dock)] p-1.5 text-[var(--la-on-dock)] shadow-[inset_0_0_0_1px_var(--la-rim),0_18px_36px_-18px_rgba(10,32,80,.28)] backdrop-blur-[18px] lg:flex-col lg:p-2 [.la[data-theme=dark]_&]:shadow-[inset_0_0_0_1px_var(--la-line),0_22px_44px_-16px_rgba(0,0,0,.75)]"
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.65, ease: EXPO, delay: 0.08 }}
            >
              {/* Mobile/tablet primary navigation (shown only when top PillTabs are hidden below lg) */}
              <button
                type="button"
                onClick={() => navigateTo('overview')}
                aria-current={section === 'overview' ? 'page' : undefined}
                aria-label="Dashboard"
                className="la-dock-btn lg:hidden"
              >
                <LayoutGrid size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('applications')}
                aria-current={section === 'applications' ? 'page' : undefined}
                aria-label="Applications"
                className="la-dock-btn lg:hidden"
              >
                <BriefcaseBusiness size={18} aria-hidden="true" />
                {derived.pendingApps > 0 && (
                  <span className="absolute right-0.5 top-0.5 h-[17px] min-w-[17px] rounded-full bg-[#0070ff] px-1 text-center text-[10px] font-bold leading-[17px] text-white">
                    {derived.pendingApps}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateTo('withdrawals')}
                aria-current={section === 'withdrawals' ? 'page' : undefined}
                aria-label="Withdrawals"
                className="la-dock-btn lg:hidden"
              >
                <Wallet size={18} aria-hidden="true" />
                {derived.pendingWithdrawals.length > 0 && (
                  <span className="absolute right-0.5 top-0.5 h-[17px] min-w-[17px] rounded-full bg-[#0070ff] px-1 text-center text-[10px] font-bold leading-[17px] text-white">
                    {derived.pendingWithdrawals.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => navigateTo('commission')}
                aria-current={section === 'commission' ? 'page' : undefined}
                aria-label="Revenue"
                className="la-dock-btn lg:hidden"
              >
                <Percent size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('users')}
                aria-current={section === 'users' ? 'page' : undefined}
                aria-label="Users"
                className="la-dock-btn lg:hidden"
              >
                <Users size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('feedback')}
                aria-current={section === 'feedback' ? 'page' : undefined}
                aria-label="Feedback"
                className="la-dock-btn lg:hidden"
              >
                <Star size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => navigateTo('admins')}
                aria-current={section === 'admins' ? 'page' : undefined}
                aria-label="Admins"
                className="la-dock-btn lg:hidden"
              >
                <UserPlus size={18} aria-hidden="true" />
              </button>

              <span className="mx-1 my-2.5 w-px bg-[var(--la-line-2)] lg:hidden" aria-hidden="true" />

              {/* Desktop utility tools (no section links repeated from top bar) */}
              <button
                type="button"
                onClick={() => void loadDashboard()}
                disabled={loading}
                aria-label="Refresh admin data"
                className="la-dock-btn max-lg:hidden"
              >
                <RefreshCw size={18} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
                <span className="la-tipr">Refresh data</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                aria-label="Export summary CSV"
                className="la-dock-btn max-lg:hidden"
              >
                {exported ? <Check size={18} aria-hidden="true" /> : <Download size={18} aria-hidden="true" />}
                <span className="la-tipr">{exported ? 'CSV exported' : 'Export CSV'}</span>
              </button>

              <span className="mx-2.5 my-1 h-px bg-[var(--la-line-2)] max-lg:hidden" aria-hidden="true" />

              <button
                type="button"
                onClick={() => setBellOpen((b) => !b)}
                aria-label="Admin notifications"
                aria-expanded={bellOpen}
                className="la-dock-btn"
              >
                <Bell size={18} aria-hidden="true" />
                {urgentAlertCount > 0 && (
                  <span
                    className="absolute right-[10px] top-[10px] h-2 w-2 rounded-full bg-[#fb7185] shadow-[0_0_0_2px_var(--la-dock)]"
                    aria-hidden="true"
                  />
                )}
                <span className="la-tipr">Notifications</span>
              </button>

              {onToggleTheme && (
                <button
                  type="button"
                  onClick={(e) => handleThemeToggle(e.currentTarget)}
                  aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                  className="la-dock-btn"
                >
                  <motion.span
                    key={theme}
                    className="inline-flex"
                    initial={{ opacity: 0, scale: 0.78 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.4, ease: BACK }}
                  >
                    {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
                  </motion.span>
                  <span className="la-tipr">{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="la-dock-btn max-lg:hidden"
              >
                <LogOut size={17} aria-hidden="true" />
                <span className="la-tipr">Sign out</span>
              </button>

              {/* Live Notifications Popover */}
              <AnimatePresence>
                {bellOpen && (
                  <div className="absolute bottom-[calc(100%+12px)] left-1/2 w-[min(360px,calc(100vw-24px))] -translate-x-1/2 lg:bottom-auto lg:left-[calc(100%+14px)] lg:top-1/2 lg:translate-x-0 lg:-translate-y-1/2">
                    <motion.div
                      role="dialog"
                      aria-label="Admin alerts"
                      className="la-float overflow-hidden rounded-[22px] text-[var(--la-text)]"
                      initial={{ opacity: 0, scale: 0.95, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.97, y: 4, transition: { duration: 0.15 } }}
                      transition={{ duration: 0.32, ease: BACK }}
                    >
                      <div className="flex items-center justify-between border-b border-[var(--la-line)] px-4 py-3.5">
                        <b className="font-display text-sm font-bold">Queue alerts</b>
                        <span className="la-faint text-xs font-semibold">
                          {urgentAlertCount > 0 ? `${urgentAlertCount} active` : 'All clear'}
                        </span>
                      </div>
                      <ul className="m-0 list-none p-0">
                        {alerts.map((n) => (
                          <li key={n.id} className="border-b border-[var(--la-line)] last:border-b-0">
                            <button
                              type="button"
                              onClick={() => navigateTo(n.target)}
                              className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--la-well)] ${
                                n.urgent ? 'bg-[var(--la-primary-soft)]/50' : ''
                              }`}
                            >
                              <span className="la-well grid h-8 w-8 flex-none place-items-center rounded-full text-[var(--la-primary)]">
                                <n.icon size={15} aria-hidden="true" />
                              </span>
                              <span className="min-w-0 flex-1">
                                <p className="text-[13px] font-semibold leading-snug">{n.text}</p>
                                <small className="la-faint text-xs">{n.sub}</small>
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  </div>
                )}
              </AnimatePresence>
            </motion.nav>
          </div>

          {/* ── Top Bar ──────────────────────────────────────────────────── */}
          <motion.header
            className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3.5 px-4 pb-3 pt-4 sm:px-6 lg:grid-cols-[auto_1fr_auto] lg:gap-5 lg:pb-5 lg:pl-[104px] lg:pr-7 lg:pt-[22px]"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: EXPO }}
          >
            <button
              type="button"
              onClick={() => navigateTo('overview')}
              className="inline-flex min-w-0 shrink-0 cursor-pointer items-center gap-2.5 rounded-lg px-1 py-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
              aria-label="LYNQQ Admin dashboard"
            >
              <LynqqLogo className="h-5 w-auto text-[var(--la-text)] sm:h-6" decorative />
              <span className="rounded-full border border-[#0A131A]/20 bg-lynqq-cta-gradient px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#0A131A] [.la[data-theme=dark]_&]:border-transparent">
                Admin
              </span>
            </button>

            <div className="hidden min-w-0 justify-self-center lg:block">
              <PillTabs<AdminSection>
                label="Admin sections"
                value={section}
                onSelect={navigateTo}
                items={topTabs}
              />
            </div>

            <div className="flex items-center gap-2.5 justify-self-end">
              <button
                type="button"
                onClick={() => void loadDashboard()}
                disabled={loading}
                aria-label="Refresh"
                className="la-btn h-10 w-10 !p-0 lg:hidden"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onSignOut}
                title={`Signed in as ${adminDisplayName} — click to sign out`}
                className="inline-flex items-center gap-2 rounded-full bg-[var(--la-glass-2)] p-1 pr-3 shadow-[inset_0_0_0_1px_var(--la-rim)] transition-colors hover:bg-[var(--la-glass-3)]"
              >
                <AdminAvatar
                  name={adminDisplayName}
                  avatarUrl={adminUser?.avatarUrl}
                  size={34}
                />
                <span className="hidden text-left leading-tight sm:block">
                  <b className="block max-w-[110px] truncate text-xs font-bold">{adminDisplayName}</b>
                  <small className="la-faint block text-[10.5px]">Sign out</small>
                </span>
              </button>
            </div>
          </motion.header>

          {/* ── Main Content Scroll Area ─────────────────────────────────── */}
          <main
            ref={mainRef}
            className="min-w-0 flex-1 px-4 pb-[118px] sm:px-6 lg:overflow-y-auto lg:pb-10 lg:pl-[104px] lg:pr-7"
          >
            {/* Page Title + Live Member Count Odometer Pill */}
            <div className="mb-5 flex min-h-12 flex-wrap items-center gap-x-6 gap-y-3 max-md:mb-4">
              <RiseTitle key={section} text={SECTION_TITLES[section]} />

              <div
                className="ml-auto inline-flex h-[34px] items-center gap-2 rounded-full bg-[var(--la-glass-3)] pl-3 pr-3.5 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--la-line),var(--la-shadow)]"
                title="Total registered members on LYNQQ"
              >
                <span
                  className="la-ping relative h-[7px] w-[7px] rounded-full bg-[var(--la-primary)]"
                  aria-hidden="true"
                />
                <Odometer value={derived.totalUsers} />
                <span className="la-muted font-medium max-sm:hidden">members live</span>
              </div>
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mb-4 flex items-center justify-between gap-3 rounded-2xl bg-[var(--la-down-soft)] px-4 py-3 text-sm font-medium text-[var(--la-down)]"
              >
                <span>{errorMessage}</span>
                <button
                  type="button"
                  aria-label="Dismiss error"
                  onClick={() => setErrorMessage('')}
                  className="grid h-7 w-7 place-items-center rounded-full hover:bg-black/10"
                >
                  <X size={15} />
                </button>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={section}
                exit={{ opacity: 0, y: -8, transition: { duration: 0.18 } }}
              >
                {/* ════════════════════════════════════════════════════════
                   VIEW 1: DASHBOARD (Corbel Bento Overview)
                   ════════════════════════════════════════════════════════ */}
                {section === 'overview' && (
                  <div className="flex flex-col gap-4">
                    {/* Toolbar Row */}
                    <motion.div
                      className="flex flex-wrap items-center justify-between gap-2.5"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.55, delay: 0.1 }}
                    >
                      <div className="max-sm:flex-1 max-sm:[&>div]:w-full">
                        <Segmented<OverviewScope>
                          tabs
                          label="Overview focus"
                          items={[
                            { id: 'all', label: 'Overview' },
                            { id: 'mentors', label: 'Mentors' },
                            { id: 'payouts', label: 'Payouts' },
                          ]}
                          value={scope}
                          onChange={setScope}
                        />
                      </div>

                      <p className="la-faint flex items-center gap-1.5 text-[12.5px] max-md:hidden">
                        <Clock size={14} aria-hidden="true" />
                        {new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date())}, live sync
                      </p>

                      <div className="flex gap-2 max-sm:w-full">
                        <button
                          type="button"
                          className="la-btn max-sm:flex-1"
                          onClick={() =>
                            navigateTo(derived.pendingWithdrawals.length > 0 ? 'withdrawals' : 'applications')
                          }
                        >
                          <ShieldCheck size={15} aria-hidden="true" />
                          Review queue
                        </button>
                        <button
                          type="button"
                          className="la-btn la-btn-ink max-sm:flex-1"
                          onClick={handleExportCsv}
                        >
                          <motion.span
                            key={String(exported)}
                            initial={{ scale: 0.72 }}
                            animate={{ scale: 1 }}
                            transition={{ duration: 0.45, ease: BACK }}
                            className="inline-flex"
                          >
                            {exported ? <Check size={15} aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
                          </motion.span>
                          Export
                        </button>
                      </div>
                    </motion.div>

                    {/* 12-Col Bento Grid */}
                    <div className="@container">
                      <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
                        {/* 4 Bento KPI Tiles */}
                        <section
                          aria-label="Key figures"
                          className="col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 @[760px]:grid-cols-4"
                        >
                          {/* Tile 1 — Hero Dark Cobalt Card */}
                          <motion.article
                            className="la-tile la-tile-hero grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.16 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              {scope === 'payouts'
                                ? 'Pending payouts'
                                : scope === 'mentors'
                                  ? 'Pending review'
                                  : 'Total members'}
                              <InfoDot text="Live count pulled directly from the LYNQQ database." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                                  {scope === 'payouts' ? (
                                    <Count value={derived.pendingPayoutSum} format={inrCompact} />
                                  ) : scope === 'mentors' ? (
                                    <Count value={derived.pendingApps} format={num} />
                                  ) : (
                                    <Count value={derived.totalUsers} format={num} />
                                  )}
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={
                                      scope === 'payouts'
                                        ? `${derived.pendingWithdrawals.length} held`
                                        : scope === 'mentors'
                                          ? `${derived.totalApps} total`
                                          : `${Math.round(derived.verifiedRatio * 100)}% verified`
                                    }
                                    tone={scope !== 'all' && derived.pendingApps + derived.pendingWithdrawals.length > 0 ? 'warn' : 'up'}
                                    showArrow={scope === 'all'}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[72px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <MiniBars values={derived.last3Activity} delay={0.3} />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                navigateTo(
                                  scope === 'payouts'
                                    ? 'withdrawals'
                                    : scope === 'mentors'
                                      ? 'applications'
                                      : 'users',
                                )
                              }
                              className="la-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--la-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
                            >
                              {scope === 'payouts'
                                ? 'See withdrawals'
                                : scope === 'mentors'
                                  ? 'See applications'
                                  : 'See users'}
                            </button>
                          </motion.article>

                          {/* Tile 2 — Crisp White / Glass Card */}
                          <motion.article
                            className="la-tile la-tile-2 grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.23 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Payout volume
                              <InfoDot text="Total mentor withdrawal requests tracked on LYNQQ." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                                  <Count value={derived.totalPayoutSum} format={inrCompact} />
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={`${derived.approvedWithdrawals.length} settled`}
                                    tone="up"
                                    showArrow={false}
                                  />
                                  <span className="max-sm:hidden">of {withdrawals.length}</span>
                                </p>
                                <button
                                  type="button"
                                  onClick={() => navigateTo('commission')}
                                  className="la-faint inline-flex items-center gap-1 text-left text-[12px] transition-colors hover:text-[var(--la-text)]"
                                >
                                  <span>Platform revenue ({derived.commissionPercent}%):</span>
                                  <span className="font-semibold text-[var(--la-up)] underline decoration-current/40 underline-offset-2">
                                    <Count
                                      value={derived.platformCommission}
                                      format={inrCompact}
                                    />
                                  </span>
                                </button>
                              </div>
                              <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <SparkLine points={derived.sparkSeries} delay={0.35} />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigateTo('withdrawals')}
                              className="la-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--la-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
                            >
                              See withdrawals
                            </button>
                          </motion.article>

                          {/* Tile 3 — Soft Mist Ice Card */}
                          <motion.article
                            className="la-tile la-tile-3 grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.3 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Approved mentors
                              <InfoDot text="Professionals approved to host 1-on-1 sessions." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                                  <Count value={derived.approvedApps} format={num} />
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={`${derived.pendingApps} pending`}
                                    tone={derived.pendingApps > 0 ? 'warn' : 'up'}
                                    showArrow={false}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[52px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <MiniRing share={derived.approvalRate} delay={0.35} />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigateTo('applications')}
                              className="la-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--la-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
                            >
                              See applications
                            </button>
                          </motion.article>

                          {/* Tile 4 — Cool Slate-Sky Card */}
                          <motion.article
                            className="la-tile la-tile-4 grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.37 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Session rating
                              <InfoDot text="Average rating across compulsory post-session feedback." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                                  {feedback.length > 0 ? (
                                    <Count value={derived.avgRating} format={(n) => `${n.toFixed(1)} / 5`} />
                                  ) : (
                                    '—'
                                  )}
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={
                                      derived.flaggedFeedback.length > 0
                                        ? `${derived.flaggedFeedback.length} flagged`
                                        : `${feedback.length} reviews`
                                    }
                                    tone={derived.flaggedFeedback.length > 0 ? 'down' : 'up'}
                                    showArrow={false}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[74px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <Equaliser values={derived.equaliserSeries} delay={0.35} />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigateTo('feedback')}
                              className="la-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--la-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
                            >
                              See feedback
                            </button>
                          </motion.article>
                        </section>

                        {/* Left 4-Col Hero Gauge Card */}
                        <Land
                          i={1}
                          className="la-ocean col-span-12 flex flex-col p-5 max-sm:p-4 @[700px]:grid @[700px]:grid-cols-2 @[700px]:items-center @[700px]:gap-x-6 @[1100px]:col-span-4 @[1100px]:flex"
                          label="Platform health"
                        >
                          <header className="mb-3.5 flex min-h-8 items-center @[700px]:col-span-2">
                            <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold">
                              Platform health
                              <InfoDot text="Live 0–100 score reflecting queue clearance, email verification, and session quality." />
                            </h2>
                          </header>
                          <HealthGauge
                            score={derived.healthScore}
                            badgeText={
                              derived.healthScore >= 80
                                ? 'Healthy'
                                : derived.healthScore >= 55
                                  ? 'Active'
                                  : 'Action'
                            }
                            badgeTone={
                              derived.healthScore >= 80
                                ? 'up'
                                : derived.healthScore >= 55
                                  ? 'warn'
                                  : 'down'
                            }
                          />
                          <div className="flex flex-col @[1100px]:contents">
                            <AnimatePresence mode="wait" initial={false}>
                              <motion.div
                                key={gaugeCopy.title}
                                className="mt-4 grid gap-1"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -6, transition: { duration: 0.18 } }}
                                transition={{ duration: 0.45, ease: BACK }}
                              >
                                <h3 className="font-display text-sm font-bold">{gaugeCopy.title}</h3>
                                <p className="la-muted text-[12.5px] leading-relaxed">{gaugeCopy.body}</p>
                              </motion.div>
                            </AnimatePresence>
                            <button
                              type="button"
                              onClick={() => navigateTo(gaugeCopy.target)}
                              className="mt-auto inline-flex items-center gap-1.5 self-start pt-3.5 text-[12.5px] font-semibold underline decoration-[var(--la-line-2)] underline-offset-[3px] hover:decoration-current"
                            >
                              {gaugeCopy.cta} <ArrowRight size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </Land>

                        {/* Right 8-Col Diagonal-Hatched Monthly Bar Chart */}
                        <Land i={2} className="la-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-8" label="Monthly activity">
                          <MonthlyActivityChart
                            year={chartYear}
                            onYearChange={setChartYear}
                            years={[currentYear - 1, currentYear]}
                            buckets={derived.buckets}
                            mode={scope === 'payouts' ? 'payouts' : 'activity'}
                          />
                        </Land>

                        {/* Left 7-Col Interactive Activity Heatmap */}
                        <Land i={3} className="la-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-7" label="Activity by time">
                          <ActivityHeatmap grid={derived.heatGrid} />
                        </Land>

                        {/* Right 5-Col Interactive Platform Breakdown Donut */}
                        <Land i={4} className="la-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-5" label="Platform breakdown">
                          <PlatformDonut
                            title={donutData.title}
                            tip={donutData.tip}
                            total={donutData.total}
                            badgeText={donutData.badgeText}
                            badgeTone={donutData.badgeTone}
                            parts={donutData.parts}
                          />
                        </Land>
                      </div>
                    </div>
                  </div>
                )}

                {/* ════════════════════════════════════════════════════════
                   VIEW 2: APPLICATIONS (Corbel Orders-Style Table + SideSheet)
                   ════════════════════════════════════════════════════════ */}
                {section === 'applications' && (
                  <div className="flex flex-col gap-4">
                    <section aria-label="Application figures" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
                      {[
                        {
                          label: 'Pending review',
                          value: derived.pendingApps,
                          format: num,
                          meta: 'Awaiting document verification',
                          hero: true,
                        },
                        {
                          label: 'Approved mentors',
                          value: derived.approvedApps,
                          format: num,
                          meta: `${Math.round(derived.approvalRate * 100)}% acceptance rate`,
                        },
                        {
                          label: 'Rejected',
                          value: derived.rejectedApps,
                          format: num,
                          meta: `${derived.totalApps} total submitted`,
                        },
                        {
                          label: 'Average rate',
                          value: derived.avgRate,
                          format: (n: number) => `Rs ${Math.round(n)}/min`,
                          meta: 'Across visible applications',
                        },
                      ].map((s, i) => (
                        <motion.div
                          key={s.label}
                          className={`${s.hero ? 'la-tile la-tile-hero' : 'la-pane'} grid min-w-0 content-start gap-1.5 rounded-[24px] px-5 py-[18px] max-sm:p-4`}
                          initial={{ opacity: 0, y: 20, scale: 0.985 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.75, ease: EXPO, delay: 0.06 + i * 0.06 }}
                        >
                          <p className="la-muted text-[12.5px] font-semibold">{s.label}</p>
                          <p className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                            <Count value={s.value} format={s.format} duration={1.0} delay={0.18} />
                          </p>
                          <p className="la-faint truncate text-[12px]">{s.meta}</p>
                        </motion.div>
                      ))}
                    </section>

                    {/* Filters + Search + Pagination */}
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="overflow-x-auto">
                        <Segmented<StatusFilter>
                          tabs
                          label="Application status"
                          value={statusFilter}
                          onChange={(next) => {
                            setStatusFilter(next);
                            setApplicationsPage(1);
                          }}
                          items={[
                            { id: 'All', label: 'All' },
                            { id: 'Pending Approval', label: 'Pending' },
                            { id: 'Approved', label: 'Approved' },
                            { id: 'Rejected', label: 'Rejected' },
                          ]}
                          counts={{
                            All: derived.totalApps,
                            'Pending Approval': derived.pendingApps,
                            Approved: derived.approvedApps,
                            Rejected: derived.rejectedApps,
                          }}
                        />
                      </div>

                      <div className="ml-auto flex flex-wrap items-center gap-2.5 max-sm:w-full">
                        <label className="relative min-w-0 flex-1 sm:w-[260px]">
                          <span className="sr-only">Search applications</span>
                          <Search size={15} className="la-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                          <input
                            className="la-input pl-9"
                            placeholder="Applicant, role, sector"
                            value={appQuery}
                            onChange={(e) => setAppQuery(e.target.value)}
                          />
                        </label>
                        <AdminPagination
                          page={applications?.page ?? applicationsPage}
                          limit={applications?.limit ?? 25}
                          total={applications?.total ?? 0}
                          onPage={setApplicationsPage}
                        />
                      </div>
                    </div>

                    {/* Applications Table */}
                    <Land i={2} className="la-pane overflow-hidden" label="Applications table">
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[13.5px]">
                          <thead>
                            <tr className="la-muted bg-[var(--la-surface-2)] text-left text-xs">
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-5 pr-3.5 font-semibold">Applicant</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold">Headline &amp; Sector</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 text-right font-semibold max-md:hidden">Rate</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 max-lg:hidden font-semibold">Docs</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 max-md:hidden font-semibold">Submitted</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-3.5 pr-5 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredApplications.map((app, i) => (
                              <motion.tr
                                key={app.id}
                                tabIndex={0}
                                onClick={() => setSelectedAppId(app.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedAppId(app.id);
                                  }
                                }}
                                className="la-row cursor-pointer border-b border-[var(--la-line)] last:border-b-0"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, ease: BACK, delay: Math.min(i, 10) * 0.03 }}
                              >
                                <td className="py-3 pl-5 pr-3.5">
                                  <span className="flex items-center gap-2.5">
                                    <AdminAvatar
                                      name={app.applicant?.name ?? 'Applicant'}
                                      avatarUrl={app.applicant?.avatarUrl}
                                      size={32}
                                    />
                                    <span className="min-w-0">
                                      <b className="block truncate font-semibold">
                                        {app.applicant?.name ?? 'Account unavailable'}
                                      </b>
                                      <small className="la-faint block truncate text-xs">
                                        {app.applicant?.email ?? '—'}
                                      </small>
                                    </span>
                                  </span>
                                </td>
                                <td className="px-3.5 py-3">
                                  <b className="block font-semibold">{app.headlineRole}</b>
                                  <small className="la-faint block text-xs">
                                    {app.sector} · {app.experienceYears}
                                  </small>
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-3 text-right font-semibold max-md:hidden">
                                  Rs {getAppPerMinuteRate(app)}/min
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-3 max-lg:hidden">
                                  <span className="la-well inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                                    <FileText size={12} aria-hidden="true" />
                                    {app.documents.length}
                                  </span>
                                </td>
                                <td className="la-muted whitespace-nowrap px-3.5 py-3 max-md:hidden">
                                  {relTimeFromIso(app.submittedAt)}
                                </td>
                                <td className="whitespace-nowrap py-3 pl-3.5 pr-5">
                                  <StatusDot
                                    label={app.status === 'Pending Approval' ? 'Pending' : app.status}
                                    tone={
                                      app.status === 'Approved'
                                        ? 'up'
                                        : app.status === 'Rejected'
                                          ? 'down'
                                          : 'warn'
                                    }
                                  />
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                        {!loading && filteredApplications.length === 0 && (
                          <div className="la-muted grid place-items-center gap-1 px-4 py-14 text-center">
                            <b className="font-display text-base font-bold text-[var(--la-text)]">No applications found</b>
                            <span className="text-xs">Try switching the status filter or clearing your search.</span>
                          </div>
                        )}
                      </div>
                    </Land>
                  </div>
                )}

                {/* ════════════════════════════════════════════════════════
                   VIEW 3: WITHDRAWALS (Corbel Payout Queue + SideSheet)
                   ════════════════════════════════════════════════════════ */}
                {section === 'withdrawals' && (
                  <div className="flex flex-col gap-4">
                    <section aria-label="Withdrawal figures" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
                      {[
                        {
                          label: 'Pending payouts',
                          value: derived.pendingPayoutSum,
                          format: inrCompact,
                          meta: `${derived.pendingWithdrawals.length} held waiting release`,
                          hero: true,
                        },
                        {
                          label: 'Approved payouts',
                          value: derived.approvedPayoutSum,
                          format: inrCompact,
                          meta: `${derived.approvedWithdrawals.length} requests approved`,
                        },
                        {
                          label: 'Rejected / refunded',
                          value: derived.rejectedWithdrawals.reduce((s, w) => s + w.amount, 0),
                          format: inrCompact,
                          meta: `${derived.rejectedWithdrawals.length} returned to wallet`,
                        },
                        {
                          label: 'Total requests',
                          value: withdrawals.length,
                          format: num,
                          meta: `${inrCompact(derived.totalPayoutSum)} lifetime volume`,
                        },
                      ].map((s, i) => (
                        <motion.div
                          key={s.label}
                          className={`${s.hero ? 'la-tile la-tile-hero' : 'la-pane'} grid min-w-0 content-start gap-1.5 rounded-[24px] px-5 py-[18px] max-sm:p-4`}
                          initial={{ opacity: 0, y: 20, scale: 0.985 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.75, ease: EXPO, delay: 0.06 + i * 0.06 }}
                        >
                          <p className="la-muted text-[12.5px] font-semibold">{s.label}</p>
                          <p className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                            <Count value={s.value} format={s.format} duration={1.0} delay={0.18} />
                          </p>
                          <p className="la-faint truncate text-[12px]">{s.meta}</p>
                        </motion.div>
                      ))}
                    </section>

                    <div className="flex flex-wrap items-center gap-3">
                      <Segmented<WithdrawalFilter>
                        tabs
                        label="Withdrawal status"
                        value={withdrawalFilter}
                        onChange={setWithdrawalFilter}
                        items={[
                          { id: 'all', label: 'All' },
                          { id: 'pending', label: 'Pending' },
                          { id: 'approved', label: 'Approved' },
                          { id: 'rejected', label: 'Rejected' },
                        ]}
                        counts={{
                          all: withdrawals.length,
                          pending: derived.pendingWithdrawals.length,
                          approved: derived.approvedWithdrawals.length,
                          rejected: derived.rejectedWithdrawals.length,
                        }}
                      />
                      <label className="relative ml-auto min-w-0 flex-1 sm:max-w-[280px]">
                        <span className="sr-only">Search withdrawals</span>
                        <Search size={15} className="la-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          className="la-input pl-9"
                          placeholder="Mentor, email or payout method"
                          value={withdrawalQuery}
                          onChange={(e) => setWithdrawalQuery(e.target.value)}
                        />
                      </label>
                    </div>

                    <Land i={2} className="la-pane overflow-hidden" label="Withdrawal requests">
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[13.5px]">
                          <thead>
                            <tr className="la-muted bg-[var(--la-surface-2)] text-left text-xs">
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-5 pr-3.5 font-semibold">Mentor</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-md:hidden">Payout method</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-lg:hidden">Requested</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 text-right font-semibold">Amount</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-3.5 pr-5 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredWithdrawals.map((w, i) => (
                              <motion.tr
                                key={w.id}
                                tabIndex={0}
                                onClick={() => setSelectedWithdrawalId(w.id)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedWithdrawalId(w.id);
                                  }
                                }}
                                className="la-row cursor-pointer border-b border-[var(--la-line)] last:border-b-0"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, ease: BACK, delay: Math.min(i, 10) * 0.03 }}
                              >
                                <td className="py-3 pl-5 pr-3.5">
                                  <span className="flex items-center gap-2.5">
                                    <AdminAvatar name={w.mentor?.name ?? 'Mentor'} size={30} />
                                    <span className="min-w-0">
                                      <b className="block truncate font-semibold">{w.mentor?.name ?? 'Mentor unavailable'}</b>
                                      <small className="la-faint block truncate text-xs">{w.mentor?.email ?? '—'}</small>
                                    </span>
                                  </span>
                                </td>
                                <td className="la-muted px-3.5 py-3 max-md:hidden">{w.methodLabel}</td>
                                <td className="la-muted whitespace-nowrap px-3.5 py-3 max-lg:hidden">
                                  {relTimeFromIso(w.createdAt)}
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-3 text-right font-display text-[15px] font-bold">
                                  {inr(w.amount)}
                                </td>
                                <td className="whitespace-nowrap py-3 pl-3.5 pr-5">
                                  <StatusDot
                                    label={w.status.charAt(0).toUpperCase() + w.status.slice(1)}
                                    tone={
                                      w.status === 'approved'
                                        ? 'up'
                                        : w.status === 'rejected'
                                          ? 'down'
                                          : 'warn'
                                    }
                                  />
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                        {!loading && filteredWithdrawals.length === 0 && (
                          <div className="la-muted grid place-items-center gap-1 px-4 py-14 text-center">
                            <b className="font-display text-base font-bold text-[var(--la-text)]">No withdrawal requests here</b>
                            <span className="text-xs">Mentor payout requests will appear in real time as soon as submitted.</span>
                          </div>
                        )}
                      </div>
                    </Land>
                  </div>
                )}

                {/* ════════════════════════════════════════════════════════
                   VIEW 3B: COMMISSION (30% Platform Share & Revenue Analytics)
                   ════════════════════════════════════════════════════════ */}
                {section === 'commission' && (
                  <div className="flex flex-col gap-4">
                    {/* Toolbar Row */}
                    <motion.div
                      className="flex flex-wrap items-center justify-between gap-2.5"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.55, delay: 0.08 }}
                    >
                      <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                        <span className="font-semibold text-[var(--la-text)]">
                          {derived.commissionPercent}% platform revenue share
                        </span>
                        <span className="la-faint" aria-hidden="true">·</span>
                        <span className="la-muted">
                          {derived.mentorSharePercent}% mentor net share on every completed consultation
                        </span>
                      </div>

                      <div className="flex gap-2 max-sm:w-full">
                        <button
                          type="button"
                          className="la-btn max-sm:flex-1"
                          onClick={() => navigateTo('withdrawals')}
                        >
                          <Wallet size={15} aria-hidden="true" />
                          Withdrawals
                        </button>
                        <button
                          type="button"
                          className="la-btn la-btn-ink max-sm:flex-1"
                          onClick={handleExportCsv}
                        >
                          <motion.span
                            key={String(exported)}
                            initial={{ scale: 0.72 }}
                            animate={{ scale: 1 }}
                            transition={{ duration: 0.45, ease: BACK }}
                            className="inline-flex"
                          >
                            {exported ? <Check size={15} aria-hidden="true" /> : <Download size={15} aria-hidden="true" />}
                          </motion.span>
                          Export
                        </button>
                      </div>
                    </motion.div>

                    {/* 12-Col Commission Analytics Bento Grid */}
                    <div className="@container">
                      <div className="grid grid-cols-12 gap-4 max-sm:gap-3">
                        {/* 4 Bento Commission KPI Tiles */}
                        <section
                          aria-label="Revenue key figures"
                          className="col-span-12 grid grid-cols-2 gap-4 max-sm:gap-2.5 @[760px]:grid-cols-4"
                        >
                          {/* Tile 1 — Hero Cobalt: 30% Platform Revenue */}
                          <motion.article
                            className="la-tile la-tile-hero grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.12 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Platform revenue ({derived.commissionPercent}%)
                              <InfoDot text="Total 30% platform revenue retained across all completed 1-on-1 consultations." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p
                                  className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]"
                                  title={inr(derived.platformCommission)}
                                >
                                  <Count value={derived.platformCommission} format={inrCompact} />
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={`${derived.effectiveCommissionRate.toFixed(1)}% effective`}
                                    tone="up"
                                    showArrow={false}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[72px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <MiniBars values={derived.last3Commission} delay={0.3} />
                              </div>
                            </div>
                            <p className="la-muted border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-[12px]">
                              Exact retained: <b className="font-semibold text-[var(--la-text)]">{inr(derived.platformCommission)}</b>
                            </p>
                          </motion.article>

                          {/* Tile 2 — Crisp White/Glass: Gross Session Revenue */}
                          <motion.article
                            className="la-tile la-tile-2 grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.19 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Gross session billing
                              <InfoDot text="Total consultation charges billed before the 30% platform / 70% mentor split." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p
                                  className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]"
                                  title={inr(derived.grossRevenue)}
                                >
                                  <Count value={derived.grossRevenue} format={inrCompact} />
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={`${num(derived.completedSessions)} completed`}
                                    tone="up"
                                    showArrow={false}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[84px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <SparkLine points={derived.sessionSparkSeries} delay={0.35} />
                              </div>
                            </div>
                            <p className="la-muted border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-[12px]">
                              Avg gross / session: <b className="font-semibold text-[var(--la-text)]">{inr(derived.avgGrossPerSession)}</b>
                            </p>
                          </motion.article>

                          {/* Tile 3 — Mist Ice: Mentor Net Share (70%) */}
                          <motion.article
                            className="la-tile la-tile-3 grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.26 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Mentor net share ({derived.mentorSharePercent}%)
                              <InfoDot text="Net earnings credited to mentor wallets after deducting the 30% platform revenue share." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p
                                  className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]"
                                  title={inr(derived.mentorEarnings)}
                                >
                                  <Count value={derived.mentorEarnings} format={inrCompact} />
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={`${inrCompact(derived.approvedPayoutSum)} paid out`}
                                    tone="up"
                                    showArrow={false}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[52px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <MiniRing share={derived.mentorPayoutCoverage} delay={0.35} />
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigateTo('withdrawals')}
                              className="la-muted inline-flex w-full items-center gap-1.5 border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-left text-[12.5px] font-semibold underline decoration-[var(--la-line-2)] underline-offset-[3px] hover:decoration-current max-sm:text-xs"
                            >
                              Review mentor payouts
                            </button>
                          </motion.article>

                          {/* Tile 4 — Cool Slate-Sky: Avg Commission / Session */}
                          <motion.article
                            className="la-tile la-tile-4 grid min-w-0 gap-3 px-5 pb-4 pt-[18px] max-sm:gap-2 max-sm:p-3.5"
                            initial={{ opacity: 0, y: 14 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.55, ease: BACK, delay: 0.33 }}
                            whileHover={{ y: -3, transition: { duration: 0.4, ease: BACK } }}
                          >
                            <h2 className="la-muted flex items-center gap-1.5 text-[12.5px] font-semibold">
                              Avg revenue / session
                              <InfoDot text="Average 30% platform revenue earned per completed consultation." />
                            </h2>
                            <div className="flex items-end justify-between gap-3">
                              <div className="grid min-w-0 gap-2">
                                <p className="font-display whitespace-nowrap text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                                  <Count value={derived.avgCommissionPerSession} format={inr} />
                                </p>
                                <p className="la-faint flex flex-wrap items-center gap-1.5 text-[12px]">
                                  <DeltaBadge
                                    label={`${derived.inProgressSessions} live · ${derived.acceptedSessions} booked`}
                                    tone={derived.inProgressSessions > 0 ? 'up' : 'warn'}
                                    showArrow={false}
                                  />
                                </p>
                              </div>
                              <div className="flex h-11 w-[74px] flex-none items-end justify-end max-sm:hidden" aria-hidden="true">
                                <Equaliser values={derived.sessionStatusEqualiser} delay={0.35} />
                              </div>
                            </div>
                            <p className="la-muted border-t border-dashed border-[var(--la-line-2)] pt-2.5 text-[12px]">
                              Completion rate:{' '}
                              <b className="font-semibold text-[var(--la-text)]">
                                {Math.round(derived.sessionCompletionRate * 100)}%
                              </b>{' '}
                              ({derived.completedSessions}/{derived.totalSessions})
                            </p>
                          </motion.article>
                        </section>

                        {/* Left 4-Col Ocean Card: Effective Take-Rate Gauge & Waterfall Split */}
                        <Land
                          i={1}
                          className="la-ocean col-span-12 flex flex-col p-5 max-sm:p-4 @[700px]:grid @[700px]:grid-cols-2 @[700px]:items-center @[700px]:gap-x-6 @[1100px]:col-span-4 @[1100px]:flex"
                          label="Revenue capture rate"
                        >
                          <header className="mb-3.5 flex min-h-8 items-center @[700px]:col-span-2">
                            <h2 className="font-display flex items-center gap-1.5 text-[15px] font-bold">
                              Revenue capture
                              <InfoDot text="Share of gross completed session billing retained as LYNQQ platform revenue (target: 30%)." />
                            </h2>
                          </header>
                          <HealthGauge
                            score={Math.round(derived.effectiveCommissionRate)}
                            badgeText={`${derived.commissionPercent}% target`}
                            badgeTone={
                              derived.grossRevenue === 0 || derived.effectiveCommissionRate >= derived.commissionPercent - 1
                                ? 'up'
                                : 'warn'
                            }
                            subtitle="percent of gross billing"
                          />
                          <div className="mt-4 flex flex-col gap-3 @[1100px]:w-full">
                            {/* Proportional 30 / 70 split bar */}
                            <div className="grid gap-1.5">
                              <div className="flex items-center justify-between text-xs font-semibold">
                                <span>LYNQQ ({derived.commissionPercent}%)</span>
                                <span>Mentors ({derived.mentorSharePercent}%)</span>
                              </div>
                              <div
                                className="flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--la-well)]"
                                role="img"
                                aria-label={`${derived.commissionPercent}% platform revenue and ${derived.mentorSharePercent}% mentor share`}
                              >
                                <div
                                  className="h-full rounded-l-full bg-[var(--la-primary)] transition-all duration-500"
                                  style={{
                                    width: `${Math.max(4, Math.min(96, derived.grossRevenue > 0 ? derived.effectiveCommissionRate : derived.commissionPercent))}%`,
                                  }}
                                />
                                <div className="h-full flex-1 bg-[var(--la-c2)] opacity-55" />
                              </div>
                            </div>

                            <dl className="m-0 grid gap-2 border-t border-dashed border-[var(--la-line-2)] pt-3 text-xs">
                              <div className="flex items-center justify-between gap-3">
                                <dt className="la-muted">Gross billed</dt>
                                <dd className="m-0 font-semibold">{inr(derived.grossRevenue)}</dd>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <dt className="la-muted">Platform revenue ({derived.commissionPercent}%)</dt>
                                <dd className="m-0 font-bold text-[var(--la-up)]">{inr(derived.platformCommission)}</dd>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <dt className="la-muted">Mentor share ({derived.mentorSharePercent}%)</dt>
                                <dd className="m-0 font-semibold">{inr(derived.mentorEarnings)}</dd>
                              </div>
                              <div className="flex items-center justify-between gap-3">
                                <dt className="la-muted">Unwithdrawn mentor wallets</dt>
                                <dd className="m-0 font-semibold">{inr(derived.unwithdrawnMentorBalance)}</dd>
                              </div>
                            </dl>
                          </div>
                        </Land>

                        {/* Right 8-Col Monthly Commission & Billable Sessions Bar Chart */}
                        <Land
                          i={2}
                          className="la-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-8"
                          label="Monthly revenue trend"
                        >
                          <CommissionMonthlyChart
                            year={chartYear}
                            onYearChange={setChartYear}
                            years={[currentYear - 1, currentYear]}
                            buckets={derived.buckets}
                            monthlyCommission={derived.monthlyCommission}
                            commissionPercent={derived.commissionPercent}
                            mode={commissionChartMode}
                            onModeChange={setCommissionChartMode}
                          />
                        </Land>

                        {/* Left 5-Col Revenue Split Donut */}
                        <Land
                          i={3}
                          className="la-pane col-span-12 p-5 max-sm:p-4 @[1100px]:col-span-5"
                          label="Gross revenue allocation"
                        >
                          <PlatformDonut
                            title="Revenue allocation"
                            tip="How gross completed session billing splits between LYNQQ's 30% revenue share, approved mentor payouts, pending holds, and wallet balances."
                            total={derived.grossRevenue}
                            badgeText={`${derived.commissionPercent}/${derived.mentorSharePercent} split`}
                            badgeTone="up"
                            valueFormat={inrCompact}
                            parts={[
                              {
                                label: `Revenue (${derived.commissionPercent}%)`,
                                value: derived.platformCommission,
                              },
                              {
                                label: 'Approved payouts',
                                value: derived.approvedPayoutSum,
                              },
                              {
                                label: 'Pending payouts',
                                value: derived.pendingPayoutSum,
                              },
                              {
                                label: 'Mentor wallets',
                                value: derived.unwithdrawnMentorBalance,
                              },
                            ]}
                          />
                        </Land>

                        {/* Right 7-Col Revenue Analytics Ledger & Calculator */}
                        <Land
                          i={4}
                          className="la-pane col-span-12 flex flex-col overflow-hidden @[1100px]:col-span-7"
                          label="Revenue breakdown"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--la-line)] px-5 py-4 max-sm:px-4">
                            <div>
                              <h2 className="font-display text-[15px] font-bold">
                                Revenue analytics &amp; ledger
                              </h2>
                              <p className="la-faint text-xs">
                                Session funnel, payout attribution, and {derived.commissionPercent}% split preview
                              </p>
                            </div>
                            <Segmented<CommissionLedgerTab>
                              small
                              tabs
                              label="Revenue breakdown view"
                              value={commissionLedgerTab}
                              onChange={setCommissionLedgerTab}
                              items={[
                                { id: 'sessions', label: 'Session funnel' },
                                { id: 'payouts', label: 'Payout impact' },
                                { id: 'calculator', label: '30% Simulator' },
                              ]}
                            />
                          </div>

                          {commissionLedgerTab === 'sessions' && (
                            <div className="overflow-x-auto">
                              <table className="w-full border-collapse text-[13px]">
                                <thead>
                                  <tr className="la-muted bg-[var(--la-surface-2)] text-left text-xs">
                                    <th className="whitespace-nowrap border-b border-[var(--la-line)] py-2.5 pl-5 pr-3 font-semibold">
                                      Session status
                                    </th>
                                    <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3 py-2.5 text-right font-semibold">
                                      Count
                                    </th>
                                    <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3 py-2.5 font-semibold max-sm:hidden">
                                      Share
                                    </th>
                                    <th className="whitespace-nowrap border-b border-[var(--la-line)] py-2.5 pl-3 pr-5 text-right font-semibold">
                                      Revenue impact
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {[
                                    {
                                      label: 'Completed',
                                      count: derived.completedSessions,
                                      tone: 'up' as const,
                                      impact: `${inr(derived.platformCommission)} retained`,
                                    },
                                    {
                                      label: 'In progress',
                                      count: derived.inProgressSessions,
                                      tone: 'sea' as const,
                                      impact: 'Accruing live (30%)',
                                    },
                                    {
                                      label: 'Accepted / booked',
                                      count: derived.acceptedSessions,
                                      tone: 'sea' as const,
                                      impact: 'Pending completion',
                                    },
                                    {
                                      label: 'Pending request',
                                      count: derived.pendingSessions,
                                      tone: 'warn' as const,
                                      impact: 'Awaiting mentor',
                                    },
                                    {
                                      label: 'Cancelled',
                                      count: derived.cancelledSessions,
                                      tone: 'down' as const,
                                      impact: 'No revenue',
                                    },
                                    {
                                      label: 'Declined',
                                      count: derived.declinedSessions,
                                      tone: 'down' as const,
                                      impact: 'No revenue',
                                    },
                                  ].map((row) => {
                                    const sharePct =
                                      derived.totalSessions > 0
                                        ? Math.round((row.count / derived.totalSessions) * 100)
                                        : 0;
                                    return (
                                      <tr
                                        key={row.label}
                                        className="la-row border-b border-[var(--la-line)] last:border-b-0"
                                      >
                                        <td className="whitespace-nowrap py-2.5 pl-5 pr-3">
                                          <StatusDot label={row.label} tone={row.tone} />
                                        </td>
                                        <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                                          {num(row.count)}
                                        </td>
                                        <td className="w-[140px] px-3 py-2.5 max-sm:hidden">
                                          <div className="flex items-center gap-2">
                                            <div className="la-well h-1.5 flex-1 overflow-hidden rounded-full">
                                              <div
                                                className="h-full rounded-full bg-[var(--la-primary)]"
                                                style={{ width: `${sharePct}%` }}
                                              />
                                            </div>
                                            <span className="la-faint w-8 text-right text-[11.5px]">
                                              {sharePct}%
                                            </span>
                                          </div>
                                        </td>
                                        <td className="la-muted whitespace-nowrap py-2.5 pl-3 pr-5 text-right text-xs font-medium">
                                          {row.impact}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {commissionLedgerTab === 'payouts' && (
                            <div className="flex flex-col">
                              <div className="flex items-center justify-between gap-3 border-b border-[var(--la-line)] px-5 py-3 max-sm:px-4">
                                <span className="la-faint text-xs">
                                  Real mentor withdrawal requests (amounts are net payouts from mentor wallets)
                                </span>
                                <label className="relative w-[200px] max-sm:w-[150px]">
                                  <span className="sr-only">Filter mentor payouts</span>
                                  <Search
                                    size={14}
                                    className="la-faint pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                                    aria-hidden="true"
                                  />
                                  <input
                                    className="la-input h-8 pl-8 text-xs"
                                    placeholder="Search mentor"
                                    value={commissionQuery}
                                    onChange={(e) => setCommissionQuery(e.target.value)}
                                  />
                                </label>
                              </div>
                              <div className="max-h-[296px] overflow-auto">
                                <table className="w-full border-collapse text-[13px]">
                                  <thead>
                                    <tr className="la-muted bg-[var(--la-surface-2)] text-left text-xs">
                                      <th className="whitespace-nowrap border-b border-[var(--la-line)] py-2.5 pl-5 pr-3 font-semibold">
                                        Mentor
                                      </th>
                                      <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3 py-2.5 text-right font-semibold">
                                        Withdrawn
                                      </th>
                                      <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3 py-2.5 text-right font-semibold max-sm:hidden">
                                        Status
                                      </th>
                                      <th className="whitespace-nowrap border-b border-[var(--la-line)] py-2.5 pl-3 pr-5 text-right font-semibold">
                                        Requested
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {filteredCommissionWithdrawals.map((w) => {
                                      return (
                                        <tr
                                          key={w.id}
                                          tabIndex={0}
                                          onClick={() => setSelectedWithdrawalId(w.id)}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                              e.preventDefault();
                                              setSelectedWithdrawalId(w.id);
                                            }
                                          }}
                                          className="la-row cursor-pointer border-b border-[var(--la-line)] last:border-b-0"
                                        >
                                          <td className="py-2.5 pl-5 pr-3">
                                            <b className="block truncate font-semibold">
                                              {w.mentor?.name ?? 'Mentor'}
                                            </b>
                                            <small className="la-faint block text-[11px]">
                                              {w.status === 'approved' ? 'Approved' : 'Pending'} · {relTimeFromIso(w.createdAt)}
                                            </small>
                                          </td>
                                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">
                                            {inr(w.amount)}
                                          </td>
                                          <td className="la-muted whitespace-nowrap px-3 py-2.5 text-right font-semibold capitalize max-sm:hidden">
                                            {w.status}
                                          </td>
                                          <td className="la-muted whitespace-nowrap py-2.5 pl-3 pr-5 text-right text-xs">
                                            {relTimeFromIso(w.createdAt)}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                                {!loading && filteredCommissionWithdrawals.length === 0 && (
                                  <div className="la-muted grid place-items-center gap-1 px-4 py-12 text-center">
                                    <b className="font-display text-sm font-bold text-[var(--la-text)]">
                                      No payout activity yet
                                    </b>
                                    <span className="text-xs">
                                      Mentor withdrawal requests appear here once mentors withdraw their net earnings.
                                    </span>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {commissionLedgerTab === 'calculator' && (() => {
                            const simGross = Math.max(0, calcRatePerMin * calcDurationMin);
                            const simCommission = Math.round((simGross * derived.commissionPercent) / 100);
                            const simMentor = Math.max(0, simGross - simCommission);
                            return (
                              <div className="grid gap-4 p-5 max-sm:p-4">
                                <div className="grid gap-4 sm:grid-cols-2">
                                  <label className="grid gap-1.5 text-xs">
                                    <span className="flex items-center justify-between font-semibold">
                                      <span className="la-muted">Mentor rate (Rs / min)</span>
                                      <span className="font-display text-sm font-bold">Rs {calcRatePerMin}/min</span>
                                    </span>
                                    <input
                                      type="range"
                                      min={5}
                                      max={500}
                                      step={5}
                                      value={calcRatePerMin}
                                      onChange={(e) => setCalcRatePerMin(Number(e.target.value))}
                                      className="accent-[var(--la-primary)]"
                                    />
                                    <span className="la-faint flex justify-between text-[11px]">
                                      <span>Rs 5</span>
                                      {derived.avgRate > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setCalcRatePerMin(derived.avgRate)}
                                          className="font-semibold text-[var(--la-primary)] hover:underline"
                                        >
                                          Use avg (Rs {derived.avgRate})
                                        </button>
                                      )}
                                      <span>Rs 500</span>
                                    </span>
                                  </label>

                                  <label className="grid gap-1.5 text-xs">
                                    <span className="flex items-center justify-between font-semibold">
                                      <span className="la-muted">Session duration</span>
                                      <span className="font-display text-sm font-bold">{calcDurationMin} min</span>
                                    </span>
                                    <input
                                      type="range"
                                      min={5}
                                      max={120}
                                      step={5}
                                      value={calcDurationMin}
                                      onChange={(e) => setCalcDurationMin(Number(e.target.value))}
                                      className="accent-[var(--la-primary)]"
                                    />
                                    <span className="la-faint flex justify-between text-[11px]">
                                      <span>5 min</span>
                                      <span>60 min</span>
                                      <span>120 min</span>
                                    </span>
                                  </label>
                                </div>

                                <div className="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
                                  <div className="la-well rounded-2xl p-3.5">
                                    <p className="la-faint text-[11.5px] font-semibold">Member pays (100%)</p>
                                    <p className="font-display mt-1 text-xl font-bold">{inr(simGross)}</p>
                                  </div>
                                  <div className="rounded-2xl bg-[var(--la-primary-soft)] p-3.5">
                                    <p className="text-[11.5px] font-semibold text-[var(--la-primary-ink)]">
                                      LYNQQ keeps ({derived.commissionPercent}%)
                                    </p>
                                    <p className="font-display mt-1 text-xl font-bold text-[var(--la-primary-ink)]">
                                      {inr(simCommission)}
                                    </p>
                                  </div>
                                  <div className="la-well rounded-2xl p-3.5">
                                    <p className="la-faint text-[11.5px] font-semibold">
                                      Mentor receives ({derived.mentorSharePercent}%)
                                    </p>
                                    <p className="font-display mt-1 text-xl font-bold text-[var(--la-up)]">
                                      {inr(simMentor)}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </Land>
                      </div>
                    </div>
                  </div>
                )}

                {/* ════════════════════════════════════════════════════════
                   VIEW 4: USERS (Corbel Member Directory + Profile SideSheet)
                   ════════════════════════════════════════════════════════ */}
                {section === 'users' && (
                  <div className="flex flex-col gap-4">
                    <section aria-label="User figures" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
                      {[
                        {
                          label: 'Total accounts',
                          value: users?.total ?? overview?.userCount ?? 0,
                          meta: 'Registered on LYNQQ',
                          hero: true,
                        },
                        {
                          label: 'Verified emails',
                          value: derived.verifiedUsers,
                          meta: `${Math.round(derived.verifiedRatio * 100)}% on current page`,
                        },
                        {
                          label: 'Active mentors',
                          value: (users?.items ?? []).filter((u) => u.role === 'mentor').length,
                          meta: 'Mentors on this page',
                        },
                        {
                          label: 'Unverified',
                          value: (users?.items ?? []).filter((u) => !u.emailVerified).length,
                          meta: 'Pending email check',
                        },
                      ].map((s, i) => (
                        <motion.div
                          key={s.label}
                          className={`${s.hero ? 'la-tile la-tile-hero' : 'la-pane'} grid min-w-0 content-start gap-1.5 rounded-[24px] px-5 py-[18px] max-sm:p-4`}
                          initial={{ opacity: 0, y: 20, scale: 0.985 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.75, ease: EXPO, delay: 0.06 + i * 0.06 }}
                        >
                          <p className="la-muted text-[12.5px] font-semibold">{s.label}</p>
                          <p className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                            <Count value={s.value} format={num} duration={1.0} delay={0.18} />
                          </p>
                          <p className="la-faint truncate text-[12px]">{s.meta}</p>
                        </motion.div>
                      ))}
                    </section>

                    <div className="flex flex-wrap items-center gap-3">
                      <Segmented<UserRoleFilter>
                        tabs
                        label="Filter by role"
                        value={userRoleFilter}
                        onChange={setUserRoleFilter}
                        items={[
                          { id: 'all', label: 'All' },
                          { id: 'user', label: 'Seekers' },
                          { id: 'mentor', label: 'Mentors' },
                          { id: 'admin', label: 'Admins' },
                        ]}
                      />
                      <div className="ml-auto flex flex-wrap items-center gap-2.5 max-sm:w-full">
                        <label className="relative min-w-0 flex-1 sm:w-[260px]">
                          <span className="sr-only">Search users</span>
                          <Search size={15} className="la-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                          <input
                            className="la-input pl-9"
                            placeholder="Name, email, company or city"
                            value={userQuery}
                            onChange={(e) => setUserQuery(e.target.value)}
                          />
                        </label>
                        <AdminPagination
                          page={users?.page ?? usersPage}
                          limit={users?.limit ?? 25}
                          total={users?.total ?? 0}
                          onPage={setUsersPage}
                        />
                      </div>
                    </div>

                    <Land i={2} className="la-pane overflow-hidden" label="Users table">
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[13.5px]">
                          <thead>
                            <tr className="la-muted bg-[var(--la-surface-2)] text-left text-xs">
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-5 pr-3.5 font-semibold">Member</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold">Role</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-md:hidden">Profile</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-lg:hidden">Location</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-sm:hidden">Email</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-3.5 pr-5 font-semibold max-md:hidden">Joined</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredUsers.map((member, i) => (
                              <motion.tr
                                key={member.id ?? member.email}
                                tabIndex={0}
                                onClick={() => setSelectedUserId(member.id ?? null)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedUserId(member.id ?? null);
                                  }
                                }}
                                className="la-row cursor-pointer border-b border-[var(--la-line)] last:border-b-0"
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.4, ease: BACK, delay: Math.min(i, 10) * 0.025 }}
                              >
                                <td className="py-3 pl-5 pr-3.5">
                                  <span className="flex items-center gap-2.5">
                                    <AdminAvatar name={member.name} avatarUrl={member.avatarUrl} size={30} />
                                    <span className="min-w-0">
                                      <b className="block truncate font-semibold">{member.name}</b>
                                      <small className="la-faint block truncate text-xs">{member.email}</small>
                                    </span>
                                  </span>
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-3">
                                  <span
                                    className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                                      member.role === 'mentor'
                                        ? 'bg-[var(--la-primary-soft)] text-[var(--la-primary-ink)]'
                                        : member.role === 'admin'
                                          ? 'bg-[var(--la-pill)] text-[var(--la-on-pill)]'
                                          : 'la-well la-muted'
                                    }`}
                                  >
                                    {member.role}
                                  </span>
                                </td>
                                <td className="px-3.5 py-3 max-md:hidden">
                                  <b className="block font-medium">{member.title || member.persona || '—'}</b>
                                  <small className="la-faint block text-xs">{member.company || '—'}</small>
                                </td>
                                <td className="la-muted whitespace-nowrap px-3.5 py-3 max-lg:hidden">
                                  {member.location || '—'}
                                </td>
                                <td className="whitespace-nowrap px-3.5 py-3 max-sm:hidden">
                                  <StatusDot
                                    label={member.emailVerified ? 'Verified' : 'Unverified'}
                                    tone={member.emailVerified ? 'up' : 'warn'}
                                  />
                                </td>
                                <td className="la-muted whitespace-nowrap py-3 pl-3.5 pr-5 max-md:hidden">
                                  {formatDate(member.createdAt)}
                                </td>
                              </motion.tr>
                            ))}
                          </tbody>
                        </table>
                        {!loading && filteredUsers.length === 0 && (
                          <div className="la-muted grid place-items-center gap-1 px-4 py-14 text-center">
                            <b className="font-display text-base font-bold text-[var(--la-text)]">No members match</b>
                            <span className="text-xs">Try clearing your role filter or search term.</span>
                          </div>
                        )}
                      </div>
                    </Land>
                  </div>
                )}

                {/* ════════════════════════════════════════════════════════
                   VIEW 5: FEEDBACK (Corbel Table + Quality Review SideSheet)
                   ════════════════════════════════════════════════════════ */}
                {section === 'admins' && (
                  <div className="flex flex-col gap-4">
                    <Land i={0} className="la-pane overflow-hidden" label="Add admin">
                      <div className="flex flex-col gap-5 p-6 sm:p-7 lg:flex-row lg:items-center lg:justify-between">
                        <div className="min-w-0">
                          <h2 className="font-display text-[19px] font-bold tracking-[-0.02em]">
                            Add a new admin
                          </h2>
                          <p className="la-muted mt-1 text-[13.5px]">
                            Enter a handle to generate a @lynqq.com account and a one-time password.
                          </p>
                        </div>

                        <form
                          className="flex flex-col gap-2.5 sm:flex-row sm:items-center lg:shrink-0"
                          onSubmit={async (event) => {
                            event.preventDefault();
                            const prefix = newAdminPrefix.trim().toLowerCase();
                            if (!prefix) return;
                            setCreatingAdmin(true);
                            setErrorMessage('');
                            try {
                              const result = await api.post<{
                                admin: AuthUser;
                                email: string;
                                generatedPassword: string | null;
                                promoted: boolean;
                              }>('/admin/admins', { prefix });
                              setGeneratedCred({
                                email: result.email,
                                password: result.generatedPassword,
                                promoted: result.promoted,
                              });
                              setCopiedCredField(null);
                              setNewAdminPrefix('');
                              pushToast(
                                result.promoted
                                  ? `${result.email} promoted to admin.`
                                  : `Admin created: ${result.email}`,
                              );
                              void loadDashboard();
                            } catch (error) {
                              setErrorMessage(getErrorMessage(error));
                            } finally {
                              setCreatingAdmin(false);
                            }
                          }}
                        >
                          <label className="flex h-11 min-w-0 items-center rounded-full bg-[var(--la-glass-2)] shadow-[inset_0_0_0_1px_var(--la-line-2)] transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_var(--la-primary)] sm:w-[300px]">
                            <span className="sr-only">Admin email prefix</span>
                            <input
                              value={newAdminPrefix}
                              onChange={(event) => setNewAdminPrefix(event.target.value)}
                              placeholder="handle"
                              autoComplete="off"
                              spellCheck={false}
                              className="min-w-0 flex-1 bg-transparent pl-4 pr-2.5 text-[13.5px] font-medium text-[var(--la-text)] outline-none placeholder:text-[var(--la-faint)]"
                            />
                            <span className="la-muted shrink-0 select-none whitespace-nowrap border-l border-[var(--la-line)] pl-3 pr-4 text-[13px] font-semibold">
                              @lynqq.com
                            </span>
                          </label>
                          <button
                            type="submit"
                            disabled={creatingAdmin || !newAdminPrefix.trim()}
                            className="la-btn la-btn-cobalt h-11 shrink-0 px-5"
                          >
                            <UserPlus size={15} aria-hidden="true" />
                            <span>{creatingAdmin ? 'Creating…' : 'Add Admin'}</span>
                          </button>
                        </form>
                      </div>

                      <AnimatePresence initial={false}>
                        {generatedCred && (
                          <motion.div
                            key={generatedCred.email}
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.22, ease: EXPO }}
                            className="border-t border-[var(--la-line)] bg-[var(--la-surface-2)]"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--la-line)] px-6 py-3.5 sm:px-7">
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                <StatusDot
                                  tone="up"
                                  label={
                                    generatedCred.promoted
                                      ? 'Admin access granted'
                                      : 'Admin account created'
                                  }
                                />
                                <span className="la-faint" aria-hidden="true">·</span>
                                <span className="la-muted text-xs">
                                  {generatedCred.promoted
                                    ? 'Existing account promoted — current password remains unchanged.'
                                    : 'Save these credentials now. The password will not be shown again.'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setGeneratedCred(null);
                                  setCopiedCredField(null);
                                }}
                                aria-label="Dismiss generated credentials"
                                className="la-btn la-btn-ghost h-8 px-2.5 text-xs"
                              >
                                <X size={14} aria-hidden="true" />
                                <span>Dismiss</span>
                              </button>
                            </div>

                            <div className="divide-y divide-[var(--la-line)]">
                              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 sm:px-7">
                                <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-6">
                                  <span className="la-faint w-36 shrink-0 text-xs font-semibold">
                                    Email address
                                  </span>
                                  <span className="min-w-0 flex-1 break-all font-mono text-[13.5px] font-semibold text-[var(--la-text)] select-all">
                                    {generatedCred.email}
                                  </span>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void copyCredentialField('email', generatedCred.email)
                                  }
                                  className="la-btn h-9 min-w-[144px] shrink-0 px-4 text-xs"
                                >
                                  {copiedCredField === 'email' ? (
                                    <>
                                      <Check
                                        size={14}
                                        className="text-[var(--la-up)]"
                                        aria-hidden="true"
                                      />
                                      <span>Email copied</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={14} aria-hidden="true" />
                                      <span>Copy email</span>
                                    </>
                                  )}
                                </button>
                              </div>

                              {!generatedCred.promoted && generatedCred.password && (
                                <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 sm:px-7">
                                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-6">
                                    <span className="la-faint w-36 shrink-0 text-xs font-semibold">
                                      One-time password
                                    </span>
                                    <span className="min-w-0 flex-1 break-all font-mono text-[13.5px] font-semibold tracking-[0.02em] text-[var(--la-text)] select-all">
                                      {generatedCred.password}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void copyCredentialField(
                                        'password',
                                        generatedCred.password as string,
                                      )
                                    }
                                    className="la-btn h-9 min-w-[144px] shrink-0 px-4 text-xs"
                                  >
                                    {copiedCredField === 'password' ? (
                                      <>
                                        <Check
                                          size={14}
                                          className="text-[var(--la-up)]"
                                          aria-hidden="true"
                                        />
                                        <span>Password copied</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy size={14} aria-hidden="true" />
                                        <span>Copy password</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </Land>

                    <Land i={1} className="la-pane overflow-hidden" label="Current admins">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--la-line)] px-6 py-4 sm:px-7">
                        <h2 className="font-display text-[17px] font-bold tracking-[-0.02em]">
                          Current admins
                        </h2>
                        <span className="la-faint text-xs font-medium tabular-nums">
                          {admins.length} {admins.length === 1 ? 'account' : 'accounts'} with dashboard access
                        </span>
                      </div>
                      <div className="divide-y divide-[var(--la-line)]">
                        {admins.map((admin) => {
                          const isCurrent =
                            admin.id === currentUser?.id || admin.id === adminUser?.id;
                          return (
                            <div
                              key={admin.id}
                              className="la-row flex items-center justify-between gap-4 px-6 py-3.5 sm:px-7"
                            >
                              <div className="flex min-w-0 items-center gap-3">
                                <AdminAvatar
                                  name={admin.name}
                                  avatarUrl={admin.avatarUrl}
                                  size={34}
                                />
                                <div className="min-w-0">
                                  <p className="flex items-center gap-1.5 text-[13.5px] font-semibold">
                                    <span className="truncate">{admin.name}</span>
                                    {isCurrent && (
                                      <>
                                        <span className="la-faint" aria-hidden="true">·</span>
                                        <span className="text-xs font-semibold text-[var(--la-primary-ink)]">
                                          You
                                        </span>
                                      </>
                                    )}
                                  </p>
                                  <p className="la-faint truncate text-xs">{admin.email}</p>
                                </div>
                              </div>
                              <StatusDot tone="up" label="Admin access" />
                            </div>
                          );
                        })}
                        {!loading && admins.length === 0 && (
                          <div className="la-muted px-6 py-10 text-center text-sm sm:px-7">
                            No admin accounts found.
                          </div>
                        )}
                      </div>
                    </Land>
                  </div>
                )}

                {section === 'feedback' && (
                  <div className="flex flex-col gap-4">
                    <section aria-label="Feedback figures" className="grid grid-cols-2 gap-4 max-sm:gap-2.5 xl:grid-cols-4">
                      {[
                        {
                          label: 'Needs review',
                          value: derived.unreviewedFeedback.length,
                          format: num,
                          meta: `${derived.flaggedFeedback.length} low-star flagged`,
                          hero: true,
                        },
                        {
                          label: 'Average rating',
                          value: derived.avgRating,
                          format: (n: number) => (feedback.length ? `${n.toFixed(1)} / 5` : '—'),
                          meta: `${feedback.length} compulsory ratings`,
                        },
                        {
                          label: 'Flagged (≤ 2★)',
                          value: derived.flaggedFeedback.length,
                          format: num,
                          meta: 'Unreviewed low ratings',
                        },
                        {
                          label: 'Reviewed',
                          value: feedback.filter((f) => f.reviewed).length,
                          format: num,
                          meta: 'Cleared by admin',
                        },
                      ].map((s, i) => (
                        <motion.div
                          key={s.label}
                          className={`${s.hero ? 'la-tile la-tile-hero' : 'la-pane'} grid min-w-0 content-start gap-1.5 rounded-[24px] px-5 py-[18px] max-sm:p-4`}
                          initial={{ opacity: 0, y: 20, scale: 0.985 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          transition={{ duration: 0.75, ease: EXPO, delay: 0.06 + i * 0.06 }}
                        >
                          <p className="la-muted text-[12.5px] font-semibold">{s.label}</p>
                          <p className="font-display text-[26px] font-bold leading-[1.1] tracking-[-0.025em] max-sm:text-[21px]">
                            <Count value={s.value} format={s.format} duration={1.0} delay={0.18} />
                          </p>
                          <p className="la-faint truncate text-[12px]">{s.meta}</p>
                        </motion.div>
                      ))}
                    </section>

                    <div className="flex flex-wrap items-center gap-3">
                      <Segmented<FeedbackFilter>
                        tabs
                        label="Feedback status"
                        value={feedbackFilter}
                        onChange={setFeedbackFilter}
                        items={[
                          { id: 'all', label: 'All' },
                          { id: 'unreviewed', label: 'Needs review' },
                          { id: 'flagged', label: 'Flagged' },
                          { id: 'reviewed', label: 'Reviewed' },
                        ]}
                        counts={{
                          all: feedback.length,
                          unreviewed: derived.unreviewedFeedback.length,
                          flagged: derived.flaggedFeedback.length,
                          reviewed: feedback.filter((f) => f.reviewed).length,
                        }}
                      />
                      <label className="relative ml-auto min-w-0 flex-1 sm:max-w-[280px]">
                        <span className="sr-only">Search feedback</span>
                        <Search size={15} className="la-faint pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        <input
                          className="la-input pl-9"
                          placeholder="Mentor, member or comment"
                          value={feedbackQuery}
                          onChange={(e) => setFeedbackQuery(e.target.value)}
                        />
                      </label>
                    </div>

                    <Land i={2} className="la-pane overflow-hidden" label="Session feedback table">
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-[13.5px]">
                          <thead>
                            <tr className="la-muted bg-[var(--la-surface-2)] text-left text-xs">
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-5 pr-3.5 font-semibold">Rating</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold">Mentor</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-md:hidden">Member</th>
                              <th className="border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-lg:hidden">Comment</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] px-3.5 py-3 font-semibold max-md:hidden">Date</th>
                              <th className="whitespace-nowrap border-b border-[var(--la-line)] py-3 pl-3.5 pr-5 font-semibold">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {filteredFeedback.map((item, i) => {
                              const isFlagged = item.rating <= 2 && !item.reviewed;
                              return (
                                <motion.tr
                                  key={item.id}
                                  tabIndex={0}
                                  onClick={() => setSelectedFeedbackId(item.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setSelectedFeedbackId(item.id);
                                    }
                                  }}
                                  className={`la-row cursor-pointer border-b border-[var(--la-line)] last:border-b-0 ${
                                    isFlagged ? 'bg-[var(--la-down-soft)]/35' : ''
                                  }`}
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{ duration: 0.4, ease: BACK, delay: Math.min(i, 10) * 0.025 }}
                                >
                                  <td className="whitespace-nowrap py-3 pl-5 pr-3.5">
                                    <span className="inline-flex items-center gap-1">
                                      {[1, 2, 3, 4, 5].map((star) => (
                                        <Star
                                          key={star}
                                          size={13}
                                          className={
                                            star <= item.rating
                                              ? 'fill-amber-400 text-amber-400'
                                              : 'text-[var(--la-line-2)]'
                                          }
                                        />
                                      ))}
                                      <b className="ml-1.5 text-xs font-bold">{item.rating}/5</b>
                                    </span>
                                  </td>
                                  <td className="px-3.5 py-3 font-semibold">{item.mentorName}</td>
                                  <td className="la-muted px-3.5 py-3 max-md:hidden">{item.memberName}</td>
                                  <td className="la-muted max-w-[280px] truncate px-3.5 py-3 max-lg:hidden">
                                    {item.comment ? `“${item.comment}”` : '—'}
                                  </td>
                                  <td className="la-muted whitespace-nowrap px-3.5 py-3 max-md:hidden">
                                    {formatDate(item.createdAt)}
                                  </td>
                                  <td className="whitespace-nowrap py-3 pl-3.5 pr-5">
                                    <StatusDot
                                      label={item.reviewed ? 'Reviewed' : isFlagged ? 'Flagged' : 'Needs review'}
                                      tone={item.reviewed ? 'up' : isFlagged ? 'down' : 'warn'}
                                    />
                                  </td>
                                </motion.tr>
                              );
                            })}
                          </tbody>
                        </table>
                        {!loading && filteredFeedback.length === 0 && (
                          <div className="la-muted grid place-items-center gap-1 px-4 py-14 text-center">
                            <b className="font-display text-base font-bold text-[var(--la-text)]">No session feedback yet</b>
                            <span className="text-xs">Ratings appear here automatically as soon as consultations finish.</span>
                          </div>
                        )}
                      </div>
                    </Land>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* ════════════════════════════════════════════════════════════════
           SIDE SHEET 1: APPLICATION REVIEW DRAWER
           ════════════════════════════════════════════════════════════════ */}
        <SideSheet
          open={!!selectedApplication}
          onClose={() => setSelectedAppId(null)}
          title={selectedApplication?.headlineRole ?? 'Application'}
          subtitle={
            selectedApplication
              ? `${selectedApplication.applicant?.name ?? 'Applicant'} · ${selectedApplication.sector} · ${selectedApplication.experienceYears}`
              : undefined
          }
          footer={
            selectedApplication &&
            (selectedApplication.status === 'Pending Approval' ? (
              <>
                <button
                  type="button"
                  disabled={busyApplicationId === selectedApplication.id}
                  onClick={() => void updateApplication(selectedApplication.id, 'Rejected')}
                  className="la-btn la-btn-danger"
                >
                  <X size={15} aria-hidden="true" />
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busyApplicationId === selectedApplication.id}
                  onClick={() => void updateApplication(selectedApplication.id, 'Approved')}
                  className="la-btn la-btn-cobalt"
                >
                  <Check size={15} aria-hidden="true" />
                  Approve mentor
                </button>
              </>
            ) : (
              <button
                type="button"
                className="la-btn la-btn-ink"
                onClick={() => setSelectedAppId(null)}
              >
                Done
              </button>
            ))
          }
        >
          {selectedApplication && (
            <>
              <div className="la-faint flex flex-wrap items-center gap-3 text-[12.5px]">
                <StatusDot
                  label={selectedApplication.status}
                  tone={
                    selectedApplication.status === 'Approved'
                      ? 'up'
                      : selectedApplication.status === 'Rejected'
                        ? 'down'
                        : 'warn'
                  }
                />
                <span>Submitted {formatDate(selectedApplication.submittedAt)}</span>
                {selectedApplication.reviewedAt && (
                  <span>· Reviewed {formatDate(selectedApplication.reviewedAt)}</span>
                )}
              </div>

              {/* 3-Step Review Progress */}
              <ol className="relative m-0 grid list-none grid-cols-3 p-0" aria-label="Application progress">
                <span className="la-well absolute left-[16%] right-[16%] top-[13px] h-[3px] rounded-full" aria-hidden="true">
                  <motion.span
                    className="block h-full origin-left rounded-full bg-[var(--la-primary)]"
                    initial={{ scaleX: 0 }}
                    animate={{
                      scaleX: selectedApplication.status === 'Pending Approval' ? 0.5 : 1,
                    }}
                    transition={{ duration: 0.7, ease: EXPO }}
                  />
                </span>
                {[
                  { label: 'Submitted', done: true },
                  { label: 'Verification', done: true },
                  {
                    label:
                      selectedApplication.status === 'Rejected'
                        ? 'Rejected'
                        : selectedApplication.status === 'Approved'
                          ? 'Approved'
                          : 'Decision',
                    done: selectedApplication.status !== 'Pending Approval',
                  },
                ].map((step, idx) => (
                  <li key={step.label} className="relative grid justify-items-center gap-1.5 text-center">
                    <span
                      className={`grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold ${
                        step.done
                          ? 'bg-[var(--la-pill)] text-[var(--la-on-pill)]'
                          : 'la-faint bg-[var(--la-surface)] shadow-[inset_0_0_0_1.5px_var(--la-line-2)]'
                      }`}
                    >
                      {step.done ? <Check size={13} strokeWidth={2.6} /> : idx + 1}
                    </span>
                    <span className={`text-[11px] ${step.done ? 'font-semibold' : 'la-faint'}`}>
                      {step.label}
                    </span>
                  </li>
                ))}
              </ol>

              {/* Key Facts */}
              <div className="grid grid-cols-2 gap-3">
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint text-[11.5px] font-semibold">Consultation rate</p>
                  <p className="font-display mt-1 text-lg font-bold">
                    Rs {getAppPerMinuteRate(selectedApplication)}/min
                  </p>
                </div>
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint text-[11.5px] font-semibold">Company</p>
                  <p className="mt-1 truncate text-sm font-semibold">{selectedApplication.company || '—'}</p>
                </div>
              </div>

              {/* Expertise & Availability */}
              <section className="grid gap-2.5 border-t border-[var(--la-line)] pt-4">
                <h3 className="font-display text-sm font-bold">Expertise &amp; availability</h3>
                <div className="flex flex-wrap gap-1.5">
                  {selectedApplication.expertise.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-[var(--la-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--la-primary-ink)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
                {selectedApplication.availabilitySlots.length > 0 && (
                  <p className="la-muted text-xs">
                    Slots: {selectedApplication.availabilitySlots.join(', ')}
                  </p>
                )}
              </section>

              {/* Pitch */}
              <section className="grid gap-2 border-t border-[var(--la-line)] pt-4">
                <h3 className="font-display text-sm font-bold">Mentor pitch</h3>
                <p className="la-muted whitespace-pre-wrap text-[13.5px] leading-relaxed">
                  {selectedApplication.pitch}
                </p>
                {selectedApplication.portfolioUrl && (
                  <a
                    href={selectedApplication.portfolioUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 break-all text-xs font-semibold text-[var(--la-primary)] hover:underline"
                  >
                    <ExternalLink size={13} aria-hidden="true" />
                    {selectedApplication.portfolioUrl}
                  </a>
                )}
              </section>

              {/* Verification Documents */}
              <section className="grid gap-2.5 border-t border-[var(--la-line)] pt-4">
                <h3 className="font-display text-sm font-bold">Verification documents</h3>
                <div className="grid gap-2">
                  {selectedApplication.documents.map((doc) => {
                    const busy = previewLoadingKey === `${selectedApplication.id}:${doc.id}`;
                    return (
                      <div
                        key={doc.id}
                        className="la-well flex items-center gap-3 rounded-2xl px-3.5 py-2.5"
                      >
                        <span className="grid h-9 w-9 flex-none place-items-center rounded-xl bg-[var(--la-surface)] text-[var(--la-primary)] shadow-[inset_0_0_0_1px_var(--la-line)]">
                          <FileText size={16} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <b className="block truncate text-xs font-bold">{doc.label}</b>
                          <small className="la-faint block truncate text-[11px]">
                            {doc.fileName} · {doc.fileSize}
                          </small>
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void openDocument(selectedApplication, doc)}
                          className="la-btn h-8 px-3 text-xs"
                        >
                          <Eye size={13} aria-hidden="true" />
                          {busy ? 'Opening…' : 'View'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </SideSheet>

        {/* ════════════════════════════════════════════════════════════════
           SIDE SHEET 2: WITHDRAWAL PAYOUT DRAWER
           ════════════════════════════════════════════════════════════════ */}
        <SideSheet
          open={!!selectedWithdrawal}
          onClose={() => setSelectedWithdrawalId(null)}
          title={selectedWithdrawal ? inr(selectedWithdrawal.amount) : 'Withdrawal'}
          subtitle={selectedWithdrawal?.mentor?.name ?? 'Mentor payout request'}
          footer={
            selectedWithdrawal &&
            (selectedWithdrawal.status === 'pending' ? (
              <>
                <button
                  type="button"
                  disabled={busyWithdrawalId === selectedWithdrawal.id}
                  onClick={() => void updateWithdrawal(selectedWithdrawal.id, 'rejected')}
                  className="la-btn la-btn-danger"
                >
                  <X size={15} aria-hidden="true" />
                  Reject &amp; refund
                </button>
                <button
                  type="button"
                  disabled={busyWithdrawalId === selectedWithdrawal.id}
                  onClick={() => void updateWithdrawal(selectedWithdrawal.id, 'approved')}
                  className="la-btn la-btn-cobalt"
                >
                  <Check size={15} aria-hidden="true" />
                  Approve withdrawal
                </button>
              </>
            ) : (
              <button
                type="button"
                className="la-btn la-btn-ink"
                onClick={() => setSelectedWithdrawalId(null)}
              >
                Done
              </button>
            ))
          }
        >
          {selectedWithdrawal && (
            <>
              <div className="la-faint flex flex-wrap items-center gap-3 text-[12.5px]">
                <StatusDot
                  label={selectedWithdrawal.status.charAt(0).toUpperCase() + selectedWithdrawal.status.slice(1)}
                  tone={
                    selectedWithdrawal.status === 'approved'
                      ? 'up'
                      : selectedWithdrawal.status === 'rejected'
                        ? 'down'
                        : 'warn'
                  }
                />
                <span>Requested {formatDate(selectedWithdrawal.createdAt)}</span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint text-[11.5px] font-semibold">Mentor</p>
                  <p className="mt-1 text-sm font-semibold">{selectedWithdrawal.mentor?.name ?? '—'}</p>
                  <p className="la-faint truncate text-xs">{selectedWithdrawal.mentor?.email ?? '—'}</p>
                </div>
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint text-[11.5px] font-semibold">Payout method</p>
                  <p className="mt-1 text-sm font-semibold">{selectedWithdrawal.methodLabel}</p>
                  {selectedWithdrawal.payoutDetails?.kind === 'bank' && (
                    <div className="mt-2 space-y-0.5 text-xs">
                      <p><span className="la-faint">Bank:</span> {selectedWithdrawal.payoutDetails.bankName ?? '—'}</p>
                      <p><span className="la-faint">Holder:</span> {selectedWithdrawal.payoutDetails.holderName ?? '—'}</p>
                      <p><span className="la-faint">Account:</span>{' '}
                        <strong className="font-mono">{selectedWithdrawal.payoutDetails.accountNumber ?? `•••• ${selectedWithdrawal.payoutDetails.accountLast4 ?? ''}`}</strong>
                      </p>
                      <p><span className="la-faint">IFSC/Routing:</span> {selectedWithdrawal.payoutDetails.ifsc ?? '—'}</p>
                    </div>
                  )}
                  {selectedWithdrawal.payoutDetails?.kind === 'wallet' && (
                    <div className="mt-2 space-y-0.5 text-xs">
                      <p><span className="la-faint">Provider:</span> {selectedWithdrawal.payoutDetails.walletProvider ?? '—'}</p>
                      <p><span className="la-faint">Handle:</span>{' '}
                        <strong className="font-mono break-all">{selectedWithdrawal.payoutDetails.walletHandle ?? '—'}</strong>
                      </p>
                    </div>
                  )}
                  {selectedWithdrawal.payoutDetails?.kind === 'card' && (
                    <div className="mt-2 space-y-0.5 text-xs">
                      <p><span className="la-faint">Card:</span> {selectedWithdrawal.payoutDetails.cardBrand ?? 'Debit Card'} •••• {selectedWithdrawal.payoutDetails.cardLast4 ?? ''}</p>
                      <p className="la-faint">Full card number is never stored — pay via bank/wallet instead.</p>
                    </div>
                  )}
                  <p className="la-faint text-xs">
                    {selectedWithdrawal.reviewedAt
                      ? `Reviewed ${formatDate(selectedWithdrawal.reviewedAt)}`
                      : 'Funds held in escrow'}
                  </p>
                  {selectedWithdrawal.payoutTransferId && (
                    <p className="mt-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      Payout {selectedWithdrawal.payoutSimulated ? 'simulated' : 'processed'}
                      {selectedWithdrawal.payoutProcessedAt
                        ? ` · ${formatDate(selectedWithdrawal.payoutProcessedAt)}`
                        : ''}
                      {' · Ref '}
                      {selectedWithdrawal.payoutTransferId}
                      {selectedWithdrawal.payoutSimulated ? ' (RazorpayX not activated yet)' : ''}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[var(--la-primary-soft)] p-4 text-xs leading-relaxed text-[var(--la-primary-ink)]">
                Approving initiates the payout to <strong>{selectedWithdrawal.methodLabel}</strong> —
                currently <strong>simulated</strong> until RazorpayX is activated. Rejecting immediately refunds{' '}
                <strong>{inr(selectedWithdrawal.amount)}</strong> back to the mentor’s LYNQQ wallet.
              </div>
            </>
          )}
        </SideSheet>

        {/* ════════════════════════════════════════════════════════════════
           SIDE SHEET 3: USER PROFILE DRAWER
           ════════════════════════════════════════════════════════════════ */}
        <SideSheet
          open={!!selectedUser}
          onClose={() => setSelectedUserId(null)}
          title={selectedUser?.name ?? 'Member'}
          subtitle={selectedUser?.email}
          footer={
            <button
              type="button"
              className="la-btn la-btn-ink"
              onClick={() => setSelectedUserId(null)}
            >
              Close
            </button>
          }
        >
          {selectedUser && (
            <>
              <div className="flex items-center gap-3.5">
                <AdminAvatar name={selectedUser.name} avatarUrl={selectedUser.avatarUrl} size={54} />
                <div className="min-w-0">
                  <p className="font-display text-base font-bold">{selectedUser.name}</p>
                  <p className="la-muted text-xs capitalize">
                    {selectedUser.role} · Joined {formatDate(selectedUser.createdAt)}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint flex items-center gap-1 text-[11.5px] font-semibold">
                    <Mail size={12} /> Email status
                  </p>
                  <div className="mt-1.5">
                    <StatusDot
                      label={selectedUser.emailVerified ? 'Verified' : 'Unverified'}
                      tone={selectedUser.emailVerified ? 'up' : 'warn'}
                    />
                  </div>
                </div>
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint flex items-center gap-1 text-[11.5px] font-semibold">
                    <MapPin size={12} /> Location
                  </p>
                  <p className="mt-1.5 text-sm font-semibold">{selectedUser.location || 'Not set'}</p>
                </div>
              </div>

              <div className="la-well grid gap-2 rounded-2xl p-4 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="la-faint">Title / Persona</span>
                  <b className="text-right font-semibold">{selectedUser.title || selectedUser.persona || '—'}</b>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="la-faint">Company</span>
                  <b className="text-right font-semibold">{selectedUser.company || '—'}</b>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="la-faint">Onboarding</span>
                  <b className="text-right font-semibold">
                    {selectedUser.onboardingCompleted ? 'Completed' : 'In progress'}
                  </b>
                </div>
              </div>

              {selectedUser.topics && selectedUser.topics.length > 0 && (
                <section className="grid gap-2 border-t border-[var(--la-line)] pt-4">
                  <h3 className="font-display text-sm font-bold">Topics &amp; interests</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedUser.topics.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-[var(--la-primary-soft)] px-3 py-1 text-xs font-semibold text-[var(--la-primary-ink)]"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </SideSheet>

        {/* ════════════════════════════════════════════════════════════════
           SIDE SHEET 4: FEEDBACK QUALITY REVIEW DRAWER
           ════════════════════════════════════════════════════════════════ */}
        <SideSheet
          open={!!selectedFeedback}
          onClose={() => setSelectedFeedbackId(null)}
          title={selectedFeedback ? `${selectedFeedback.rating} / 5 Session Rating` : 'Feedback'}
          subtitle={
            selectedFeedback
              ? `Mentor: ${selectedFeedback.mentorName} · Member: ${selectedFeedback.memberName}`
              : undefined
          }
          footer={
            selectedFeedback &&
            (!selectedFeedback.reviewed ? (
              <button
                type="button"
                disabled={busyFeedbackId === selectedFeedback.id}
                onClick={() => void markFeedbackReviewed(selectedFeedback.id)}
                className="la-btn la-btn-cobalt"
              >
                <Check size={15} aria-hidden="true" />
                Mark reviewed
              </button>
            ) : (
              <button
                type="button"
                className="la-btn la-btn-ink"
                onClick={() => setSelectedFeedbackId(null)}
              >
                Done
              </button>
            ))
          }
        >
          {selectedFeedback && (
            <>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star
                      key={star}
                      size={20}
                      className={
                        star <= selectedFeedback.rating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[var(--la-line-2)]'
                      }
                    />
                  ))}
                </span>
                <StatusDot
                  label={selectedFeedback.reviewed ? 'Reviewed' : 'Needs review'}
                  tone={selectedFeedback.reviewed ? 'up' : selectedFeedback.rating <= 2 ? 'down' : 'warn'}
                />
              </div>

              <div className="la-well rounded-2xl p-4">
                <p className="la-faint text-xs font-semibold">Member comment</p>
                <p className="mt-2 text-sm leading-relaxed">
                  {selectedFeedback.comment ? `“${selectedFeedback.comment}”` : 'No written comment submitted.'}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint font-semibold">Mentor</p>
                  <p className="mt-1 text-sm font-bold">{selectedFeedback.mentorName}</p>
                </div>
                <div className="la-well rounded-2xl p-3.5">
                  <p className="la-faint font-semibold">Submitted</p>
                  <p className="mt-1 text-sm font-bold">{formatDate(selectedFeedback.createdAt)}</p>
                </div>
              </div>
            </>
          )}
        </SideSheet>

        {/* ════════════════════════════════════════════════════════════════
           FROSTED DOCUMENT PREVIEW MODAL (PDF & Images)
           ════════════════════════════════════════════════════════════════ */}
        <AnimatePresence>
          {previewDocument &&
            (() => {
              const { application, document, url } = previewDocument;
              const isPdf = /\.pdf$/i.test(document.fileName.trim());
              return (
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="document-preview-title"
                  className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setPreviewDocument(null)}
                >
                  <motion.div
                    className="la-float flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-[28px]"
                    initial={{ scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.97, opacity: 0 }}
                    transition={{ duration: 0.3, ease: BACK }}
                    onClick={(event) => event.stopPropagation()}
                  >
                    <div className="flex items-start justify-between gap-4 border-b border-[var(--la-line)] px-5 py-4">
                      <div className="min-w-0">
                        <h2 id="document-preview-title" className="font-display truncate text-sm font-bold">
                          {document.label}
                        </h2>
                        <p className="la-faint mt-0.5 truncate text-xs">
                          {application.applicant?.name ?? 'Applicant'} · {document.fileName} ({document.fileSize})
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void downloadDocument(application.id, document.id)}
                          className="la-btn h-9 px-3.5 text-xs"
                        >
                          <ArrowDownToLine size={14} aria-hidden="true" />
                          Download
                        </button>
                        <button
                          type="button"
                          aria-label="Close document preview"
                          onClick={() => setPreviewDocument(null)}
                          className="la-muted grid h-9 w-9 place-items-center rounded-full hover:bg-[var(--la-well)] hover:text-[var(--la-text)]"
                        >
                          <X size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="la-well flex-1 overflow-auto p-3">
                      {isPdf ? (
                        <iframe
                          src={url}
                          title={`${document.label} preview`}
                          className="h-[70vh] w-full rounded-2xl bg-white"
                        />
                      ) : (
                        <img
                          src={url}
                          alt={`${document.label} preview`}
                          className="mx-auto max-h-[70vh] w-auto rounded-2xl object-contain"
                        />
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              );
            })()}
        </AnimatePresence>

        {/* ════════════════════════════════════════════════════════════════
           FLOATING PILL TOASTS
           ════════════════════════════════════════════════════════════════ */}
        <div
          className="pointer-events-none fixed inset-x-3 bottom-[88px] z-[90] grid justify-items-center gap-2 lg:bottom-5"
          role="status"
          aria-live="polite"
        >
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                layout
                className="pointer-events-auto flex max-w-[min(440px,calc(100vw-32px))] items-center gap-2.5 rounded-full bg-[var(--la-pill)] py-2 pl-2 pr-4 text-[13px] font-semibold text-[var(--la-on-pill)] shadow-[var(--la-shadow-pop)]"
                initial={{ opacity: 0, y: 16, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.98, transition: { duration: 0.18 } }}
                transition={{ duration: 0.4, ease: BACK }}
              >
                <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[#0070ff] text-white">
                  <Check size={13} strokeWidth={2.6} aria-hidden="true" />
                </span>
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
};


