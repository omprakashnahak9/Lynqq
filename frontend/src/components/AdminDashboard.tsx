import React, {useCallback, useEffect, useState} from 'react';
import {
  ArrowDownToLine,
  BadgeCheck,
  BriefcaseBusiness,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Star,
  Users,
  X,
} from 'lucide-react';
import type {ThemeMode} from '../App';
import {ApiError, api} from '../lib/api';
import type {AuthUser} from '../lib/auth';
import type {WithdrawalRequestDto} from '../lib/wallet';
import {usePresenceSocket} from '../hooks/usePresenceSocket';

type AdminSection = 'overview' | 'users' | 'applications' | 'withdrawals' | 'feedback';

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
type ApplicationStatus = 'Pending Approval' | 'Approved' | 'Rejected';
type StatusFilter = 'All' | ApplicationStatus;

interface AdminOverview {
  userCount: number;
  applicationCount: number;
  applicationsByStatus: {
    pending: number;
    approved: number;
    rejected: number;
  };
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
  onSignOut: () => void;
}

const formatDate = (date: string) =>
  new Intl.DateTimeFormat(undefined, {dateStyle: 'medium'}).format(new Date(date));

function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return 'The admin dashboard could not load. Please try again.';
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({theme, onSignOut}) => {
  const isDark = theme === 'dark';
  const [section, setSection] = useState<AdminSection>('overview');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [usersPage, setUsersPage] = useState(1);
  const [applicationsPage, setApplicationsPage] = useState(1);
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [users, setUsers] = useState<PageResult<AdminUser> | null>(null);
  const [applications, setApplications] = useState<PageResult<AdminApplication> | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyApplicationId, setBusyApplicationId] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequestDto[]>([]);
  const [feedback, setFeedback] = useState<AdminFeedback[]>([]);
  const [busyWithdrawalId, setBusyWithdrawalId] = useState<string | null>(null);
  const {onWithdrawalUpdate} = usePresenceSocket();
  const [previewDocument, setPreviewDocument] = useState<{
    application: AdminApplication;
    document: ApplicationDocument;
    url: string;
  } | null>(null);
  const [previewLoadingKey, setPreviewLoadingKey] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [notice, setNotice] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const applicationQuery = new URLSearchParams({
        page: String(applicationsPage),
        limit: '25',
      });
      if (statusFilter !== 'All') applicationQuery.set('status', statusFilter);

      const [nextOverview, nextUsers, nextApplications, nextWithdrawals, nextFeedback] =
        await Promise.all([
          api.get<AdminOverview>('/admin/overview'),
          api.get<PageResult<AdminUser>>(`/admin/users?page=${usersPage}&limit=25`),
          api.get<PageResult<AdminApplication>>(
            `/admin/applications?${applicationQuery.toString()}`,
          ),
          api.get<{withdrawals: WithdrawalRequestDto[]}>('/admin/withdrawals'),
          api.get<{feedback: AdminFeedback[]}>('/admin/feedback'),
        ]);
      setOverview(nextOverview);
      setUsers(nextUsers);
      setApplications(nextApplications);
      setWithdrawals(nextWithdrawals.withdrawals);
      setFeedback(nextFeedback.feedback);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [applicationsPage, statusFilter, usersPage]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Live: new mentor withdrawal requests (and other admins' decisions)
  // refresh the queue without a manual reload.
  useEffect(() => {
    onWithdrawalUpdate(() => {
      void loadDashboard();
    });
  }, [loadDashboard, onWithdrawalUpdate]);

  const updateWithdrawal = async (withdrawalId: string, status: 'approved' | 'rejected') => {
    setBusyWithdrawalId(withdrawalId);
    setErrorMessage('');
    setNotice('');
    try {
      await api.patch(`/admin/withdrawals/${withdrawalId}`, {status});
      setNotice(
        status === 'approved'
          ? 'Withdrawal approved. Please complete the payout to the mentor.'
          : 'Withdrawal rejected. The amount has been refunded to the mentor wallet.',
      );
      await loadDashboard();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyWithdrawalId(null);
    }
  };

  useEffect(() => {
    if (!previewDocument) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewDocument(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewDocument]);

  const updateApplication = async (
    applicationId: string,
    status: 'Approved' | 'Rejected',
  ) => {
    setBusyApplicationId(applicationId);
    setErrorMessage('');
    setNotice('');
    try {
      await api.patch(`/admin/applications/${applicationId}`, {status});
      setNotice(status === 'Approved' ? 'Application approved. The applicant is now a mentor.' : 'Application rejected.');
      await loadDashboard();
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    } finally {
      setBusyApplicationId(null);
    }
  };

  const openDocument = async (application: AdminApplication, document: ApplicationDocument) => {
    setPreviewLoadingKey(`${application.id}:${document.id}`);
    setErrorMessage('');
    try {
      const result = await api.get<{url: string}>(
        `/admin/applications/${application.id}/documents/${document.id}`,
      );
      setPreviewDocument({application, document, url: result.url});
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
      const result = await api.get<{url: string}>(
        `/admin/applications/${applicationId}/documents/${documentId}?download=1`,
      );
      window.location.assign(result.url);
    } catch (error) {
      setErrorMessage(getErrorMessage(error));
    }
  };

  const panelClass = isDark
    ? 'border-white/10 bg-[#0B1020]/85 text-white'
    : 'border-slate-200 bg-white text-[#0A131A] shadow-sm';
  const mutedTextClass = isDark ? 'text-white/60' : 'text-slate-500';
  const sections: Array<{id: AdminSection; label: string; icon: React.ReactNode}> = [
    {id: 'overview', label: 'Overview', icon: <ShieldCheck className="h-4 w-4" />},
    {id: 'users', label: 'Users', icon: <Users className="h-4 w-4" />},
    {id: 'applications', label: 'Applications', icon: <BriefcaseBusiness className="h-4 w-4" />},
    {id: 'withdrawals', label: 'Withdrawals', icon: <ArrowDownToLine className="h-4 w-4" />},
    {id: 'feedback', label: 'Feedback', icon: <Star className="h-4 w-4" />},
  ];

  return (
    <main className="min-h-[100dvh] px-4 py-6 sm:px-8 sm:py-10">
      <div className="mx-auto max-w-7xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-lynqq-cta-gradient text-[#0A131A]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="font-display text-xl font-bold tracking-tight">LYNQQ Admin</p>
              <p className={`text-xs ${mutedTextClass}`}>Members and professional applications</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboard()}
              disabled={loading}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold disabled:opacity-50 ${panelClass}`}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${panelClass}`}
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </header>

        <nav className="mt-8 flex flex-wrap gap-2" aria-label="Admin sections">
          {sections.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              aria-current={section === item.id ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors ${
                section === item.id
                  ? 'bg-lynqq-cta-gradient text-[#0A131A]'
                  : `border ${panelClass}`
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 flex items-start justify-between gap-3 rounded-2xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-700 dark:text-rose-200"
          >
            <span>{errorMessage}</span>
            <button type="button" aria-label="Dismiss error" onClick={() => setErrorMessage('')}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {notice && (
          <p role="status" className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-200">
            {notice}
          </p>
        )}

        {section === 'overview' && (
          <section className="mt-8" aria-labelledby="admin-overview-title">
            <div className="mb-5">
              <h1 id="admin-overview-title" className="font-display text-2xl font-bold sm:text-3xl">
                Dashboard overview
              </h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>Current platform totals and review queue.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {[
                {label: 'Total users', value: overview?.userCount, icon: <Users className="h-5 w-5" />},
                {label: 'Applications', value: overview?.applicationCount, icon: <BriefcaseBusiness className="h-5 w-5" />},
                {label: 'Pending review', value: overview?.applicationsByStatus.pending, icon: <Clock3 className="h-5 w-5" />},
                {label: 'Approved mentors', value: overview?.applicationsByStatus.approved, icon: <BadgeCheck className="h-5 w-5" />},
              ].map((card) => (
                <article key={card.label} className={`rounded-3xl border p-5 ${panelClass}`}>
                  <div className={`flex items-center justify-between ${mutedTextClass}`}>
                    <span className="text-sm font-medium">{card.label}</span>
                    {card.icon}
                  </div>
                  <p className="mt-4 font-display text-3xl font-bold tabular-nums">
                    {loading && card.value === undefined ? '—' : (card.value ?? 0).toLocaleString()}
                  </p>
                </article>
              ))}
            </div>
            <div className={`mt-5 rounded-3xl border p-5 ${panelClass}`}>
              <h2 className="font-display text-lg font-bold">Application status</h2>
              <div className={`mt-4 grid gap-3 text-sm sm:grid-cols-3 ${mutedTextClass}`}>
                <p>Pending: <strong className="text-current">{overview?.applicationsByStatus.pending ?? 0}</strong></p>
                <p>Approved: <strong className="text-current">{overview?.applicationsByStatus.approved ?? 0}</strong></p>
                <p>Rejected: <strong className="text-current">{overview?.applicationsByStatus.rejected ?? 0}</strong></p>
              </div>
              <button
                type="button"
                onClick={() => setSection('applications')}
                className="mt-5 min-h-10 rounded-full bg-lynqq-cta-gradient px-5 text-sm font-semibold text-[#0A131A]"
              >
                Review applications
              </button>
            </div>
          </section>
        )}

        {section === 'users' && (
          <section className="mt-8" aria-labelledby="admin-users-title">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 id="admin-users-title" className="font-display text-2xl font-bold sm:text-3xl">Users</h1>
                <p className={`mt-1 text-sm ${mutedTextClass}`}>{users?.total ?? 0} accounts</p>
              </div>
              <Pagination page={users?.page ?? usersPage} limit={users?.limit ?? 25} total={users?.total ?? 0} onPage={setUsersPage} />
            </div>
            <div className={`overflow-hidden rounded-3xl border ${panelClass}`}>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[850px] text-left text-sm">
                  <thead className={isDark ? 'bg-white/5 text-white/60' : 'bg-slate-50 text-slate-500'}>
                    <tr>
                      <th className="px-5 py-4 font-semibold">Member</th>
                      <th className="px-5 py-4 font-semibold">Role</th>
                      <th className="px-5 py-4 font-semibold">Profile</th>
                      <th className="px-5 py-4 font-semibold">Location</th>
                      <th className="px-5 py-4 font-semibold">Email status</th>
                      <th className="px-5 py-4 font-semibold">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-current/10">
                    {users?.items.map((member) => (
                      <tr key={member.id}>
                        <td className="px-5 py-4">
                          <p className="font-semibold">{member.name}</p>
                          <p className={`mt-1 text-xs ${mutedTextClass}`}>{member.email}</p>
                        </td>
                        <td className="px-5 py-4 capitalize">{member.role}</td>
                        <td className="px-5 py-4">
                          <p>{member.title || member.persona || '—'}</p>
                          <p className={`mt-1 text-xs ${mutedTextClass}`}>{member.company || '—'}</p>
                        </td>
                        <td className="px-5 py-4">{member.location || '—'}</td>
                        <td className="px-5 py-4">{member.emailVerified ? 'Verified' : 'Unverified'}</td>
                        <td className="px-5 py-4">{formatDate(member.createdAt)}</td>
                      </tr>
                    ))}
                    {!loading && users?.items.length === 0 && (
                      <tr><td className={`px-5 py-10 text-center ${mutedTextClass}`} colSpan={6}>No users found.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {section === 'applications' && (
          <section className="mt-8" aria-labelledby="admin-applications-title">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h1 id="admin-applications-title" className="font-display text-2xl font-bold sm:text-3xl">Professional applications</h1>
                <p className={`mt-1 text-sm ${mutedTextClass}`}>{applications?.total ?? 0} applications</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label className="sr-only" htmlFor="application-status-filter">Filter applications</label>
                <select
                  id="application-status-filter"
                  value={statusFilter}
                  onChange={(event) => {
                    setStatusFilter(event.target.value as StatusFilter);
                    setApplicationsPage(1);
                  }}
                  className={`min-h-10 rounded-full border px-4 text-sm ${panelClass}`}
                >
                  {(['All', 'Pending Approval', 'Approved', 'Rejected'] as const).map((status) => (
                    <option key={status} value={status}>{status}</option>
                  ))}
                </select>
                <Pagination
                  page={applications?.page ?? applicationsPage}
                  limit={applications?.limit ?? 25}
                  total={applications?.total ?? 0}
                  onPage={setApplicationsPage}
                />
              </div>
            </div>
            <div className="space-y-4">
              {applications?.items.map((application) => (
                <article key={application.id} className={`rounded-3xl border p-5 sm:p-6 ${panelClass}`}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-lynqq-blue">{application.sector} · {application.experienceYears}</p>
                      <h2 className="mt-2 font-display text-xl font-bold">{application.headlineRole}</h2>
                      <p className={`mt-1 text-sm ${mutedTextClass}`}>
                        {application.applicant?.name ?? 'Account unavailable'} · {application.applicant?.email ?? '—'}
                      </p>
                    </div>
                    <StatusBadge status={application.status} />
                  </div>
                  <div className={`mt-5 grid gap-4 text-sm md:grid-cols-3 ${mutedTextClass}`}>
                    <p><strong className="text-current">Rate:</strong> Rs {application.perMinuteRate ?? (application.perMinuteRatePaise ? application.perMinuteRatePaise / 100 : application.hourlyRate / 60)}/min</p>
                    <p><strong className="text-current">Submitted:</strong> {formatDate(application.submittedAt)}</p>
                    <p><strong className="text-current">Availability:</strong> {application.availabilitySlots.join(', ')}</p>
                  </div>
                  <div className="mt-4">
                    <p className="text-sm font-semibold">Expertise</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {application.expertise.map((item) => (
                        <span key={item} className={`rounded-full border px-3 py-1 text-xs ${isDark ? 'border-white/10 bg-white/5' : 'border-slate-200 bg-slate-50'}`}>{item}</span>
                      ))}
                    </div>
                  </div>
                  <p className={`mt-4 whitespace-pre-wrap text-sm leading-relaxed ${mutedTextClass}`}>{application.pitch}</p>
                  {application.portfolioUrl && (
                    <a
                      href={application.portfolioUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block break-all text-sm font-semibold text-lynqq-blue underline"
                    >
                      {application.portfolioUrl}
                    </a>
                  )}
                  <div className="mt-5">
                    <p className="text-sm font-semibold">Verification documents</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {application.documents.map((document) => (
                        <button
                          key={document.id}
                          type="button"
                          disabled={previewLoadingKey === `${application.id}:${document.id}`}
                          onClick={() => void openDocument(application, document)}
                          className={`inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-xs font-semibold disabled:opacity-50 ${isDark ? 'border-white/15 bg-white/5 hover:bg-white/10' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'}`}
                        >
                          <Eye className="h-4 w-4" />
                          {document.label} · {document.fileName} ({document.fileSize})
                        </button>
                      ))}
                    </div>
                  </div>
                  {application.status === 'Pending Approval' && (
                    <div className="mt-6 flex flex-wrap gap-2 border-t border-current/10 pt-5">
                      <button
                        type="button"
                        disabled={busyApplicationId === application.id}
                        onClick={() => void updateApplication(application.id, 'Approved')}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        <Check className="h-4 w-4" />
                        Approve application
                      </button>
                      <button
                        type="button"
                        disabled={busyApplicationId === application.id}
                        onClick={() => void updateApplication(application.id, 'Rejected')}
                        className="inline-flex min-h-11 items-center gap-2 rounded-full border border-rose-500/40 px-5 text-sm font-semibold text-rose-600 dark:text-rose-300 disabled:opacity-50"
                      >
                        <X className="h-4 w-4" />
                        Reject
                      </button>
                    </div>
                  )}
                </article>
              ))}
              {!loading && applications?.items.length === 0 && (
                <div className={`rounded-3xl border px-5 py-12 text-center ${panelClass}`}>
                  <p className="font-semibold">No applications in this view.</p>
                  <p className={`mt-1 text-sm ${mutedTextClass}`}>New professional applications will appear here.</p>
                </div>
              )}
            </div>
          </section>
        )}

        {section === 'withdrawals' && (
          <section className="mt-8" aria-labelledby="admin-withdrawals-title">
            <div className="mb-5">
              <h1 id="admin-withdrawals-title" className="font-display text-2xl font-bold sm:text-3xl">Withdrawal requests</h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>{withdrawals.length} mentor requests · funds are held until you decide</p>
            </div>
            <div className="space-y-4">
              {withdrawals.map((withdrawal) => {
                const badgeClass =
                  withdrawal.status === 'approved'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : withdrawal.status === 'rejected'
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
                return (
                  <article key={withdrawal.id} className={`rounded-3xl border p-5 sm:p-6 ${panelClass}`}>
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <h2 className="font-display text-xl font-bold tabular-nums">Rs {withdrawal.amount.toLocaleString('en-US')}</h2>
                        <p className={`mt-1 text-sm ${mutedTextClass}`}>
                          {withdrawal.mentor?.name ?? 'Mentor unavailable'} · {withdrawal.mentor?.email ?? '—'}
                        </p>
                      </div>
                      <span className={`rounded-full px-3 py-1.5 text-xs font-semibold capitalize ${badgeClass}`}>
                        {withdrawal.status}
                      </span>
                    </div>
                    <div className={`mt-4 grid gap-4 text-sm md:grid-cols-3 ${mutedTextClass}`}>
                      <p><strong className="text-current">Payout method:</strong> {withdrawal.methodLabel}</p>
                      <p><strong className="text-current">Requested:</strong> {formatDate(withdrawal.createdAt)}</p>
                      <p><strong className="text-current">Reviewed:</strong> {withdrawal.reviewedAt ? formatDate(withdrawal.reviewedAt) : '—'}</p>
                    </div>
                    {withdrawal.status === 'pending' && (
                      <div className="mt-6 flex flex-wrap gap-2 border-t border-current/10 pt-5">
                        <button
                          type="button"
                          disabled={busyWithdrawalId === withdrawal.id}
                          onClick={() => void updateWithdrawal(withdrawal.id, 'approved')}
                          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-emerald-500 px-5 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          Approve withdrawal
                        </button>
                        <button
                          type="button"
                          disabled={busyWithdrawalId === withdrawal.id}
                          onClick={() => void updateWithdrawal(withdrawal.id, 'rejected')}
                          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-rose-500/40 px-5 text-sm font-semibold text-rose-600 dark:text-rose-300 disabled:opacity-50"
                        >
                          <X className="h-4 w-4" />
                          Reject &amp; refund
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
              {!loading && withdrawals.length === 0 && (
                <div className={`rounded-3xl border px-5 py-12 text-center ${panelClass}`}>
                  <p className="font-semibold">No withdrawal requests yet.</p>
                  <p className={`mt-1 text-sm ${mutedTextClass}`}>When a mentor requests a payout, it will appear here for approval.</p>
                </div>
              )}
            </div>
          </section>
        )}

        {section === 'feedback' && (
          <section className="mt-8" aria-labelledby="admin-feedback-title">
            <div className="mb-5">
              <h1 id="admin-feedback-title" className="font-display text-2xl font-bold sm:text-3xl">Session feedback</h1>
              <p className={`mt-1 text-sm ${mutedTextClass}`}>
                {feedback.length} compulsory ratings · low stars flag mentors for review
              </p>
            </div>
            <div className="space-y-4">
              {feedback.map((item) => (
                <article
                  key={item.id}
                  className={`rounded-3xl border p-5 sm:p-6 ${panelClass} ${
                    item.rating <= 2 && !item.reviewed ? 'border-rose-500/40' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="flex items-center gap-1" aria-label={`${item.rating} of 5 stars`}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-4 w-4 ${
                              star <= item.rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-white/25'
                            }`}
                          />
                        ))}
                        <span className="ml-2 text-sm font-bold tabular-nums">{item.rating}/5</span>
                      </p>
                      <p className={`mt-1.5 text-sm ${mutedTextClass}`}>
                        Mentor: <strong className="text-current">{item.mentorName}</strong> · Member:{' '}
                        {item.memberName} · {formatDate(item.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                        item.reviewed
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {item.reviewed ? 'Reviewed' : 'Needs review'}
                    </span>
                  </div>
                  {item.comment && <p className="mt-3 text-sm leading-relaxed">“{item.comment}”</p>}
                  {!item.reviewed && (
                    <div className="mt-4 border-t border-current/10 pt-4">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.patch(`/admin/feedback/${item.id}`, { reviewed: true });
                            setFeedback((prev) =>
                              prev.map((f) => (f.id === item.id ? { ...f, reviewed: true } : f)),
                            );
                            setNotice('Feedback marked as reviewed.');
                          } catch (error) {
                            setErrorMessage(getErrorMessage(error));
                          }
                        }}
                        className="inline-flex min-h-10 items-center gap-2 rounded-full bg-emerald-500 px-4 text-sm font-semibold text-white hover:brightness-110 cursor-pointer"
                      >
                        <Check className="h-4 w-4" />
                        Mark reviewed
                      </button>
                    </div>
                  )}
                </article>
              ))}
              {!loading && feedback.length === 0 && (
                <div className={`rounded-3xl border px-5 py-12 text-center ${panelClass}`}>
                  <p className="font-semibold">No session feedback yet.</p>
                  <p className={`mt-1 text-sm ${mutedTextClass}`}>
                    Ratings appear here as soon as members finish sessions.
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {loading && (
          <p role="status" className={`mt-6 text-center text-sm ${mutedTextClass}`}>Loading admin data…</p>
        )}
      </div>

      {previewDocument &&
        (() => {
          const {application, document, url} = previewDocument;
          const isPdf = /\.pdf$/i.test(document.fileName.trim());
          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="document-preview-title"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
              onClick={() => setPreviewDocument(null)}
            >
              <div
                className={`flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border shadow-2xl ${
                  isDark ? 'border-white/10 bg-[#0B1020] text-white' : 'border-slate-200 bg-white text-[#0A131A]'
                }`}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-4 border-b border-current/10 px-5 py-4">
                  <div className="min-w-0">
                    <h2 id="document-preview-title" className="truncate text-sm font-semibold">
                      {document.label}
                    </h2>
                    <p className={`mt-0.5 truncate text-xs ${mutedTextClass}`}>
                      {application.applicant?.name ?? 'Applicant'} · {document.fileName} ({document.fileSize})
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void downloadDocument(application.id, document.id)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
                        isDark ? 'border-white/15 bg-white/5 hover:bg-white/10' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <ArrowDownToLine className="h-3.5 w-3.5" />
                      Download
                    </button>
                    <button
                      type="button"
                      aria-label="Close document preview"
                      onClick={() => setPreviewDocument(null)}
                      className={`flex h-9 w-9 items-center justify-center rounded-full border ${
                        isDark ? 'border-white/15 bg-white/5 hover:bg-white/10' : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      }`}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className={`flex-1 overflow-auto p-3 ${isDark ? 'bg-black/30' : 'bg-slate-100'}`}>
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
              </div>
            </div>
          );
        })()}
    </main>
  );
};

function Pagination({
  page,
  limit,
  total,
  onPage,
}: {
  page: number;
  limit: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="flex items-center gap-2 text-sm">
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-current/15 disabled:opacity-40"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="tabular-nums">{page} / {pages}</span>
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        className="flex h-9 w-9 items-center justify-center rounded-full border border-current/15 disabled:opacity-40"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function StatusBadge({status}: {status: ApplicationStatus}) {
  const colors =
    status === 'Approved'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : status === 'Rejected'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
  return <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${colors}`}>{status}</span>;
}
