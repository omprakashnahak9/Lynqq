import React, { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Loader2, Video, X } from 'lucide-react';
import { motion } from 'motion/react';
import { bookConsultation } from '../lib/consultations';
import { apiUrl, ApiError } from '../lib/api';

const FIELD_ERROR_KEYS = new Set(['topic', 'scheduledAt', 'rating', 'comment']);

/** Turns a 422's per-field details into "topic: …, scheduledAt: …" lines. */
function fieldErrors(err: unknown): Record<string, string> {
  if (err instanceof ApiError && err.details) {
    // Only genuine form-field errors — never leak internal detail values
    // (ids, balances) into the UI.
    return Object.fromEntries(
      Object.entries(err.details).filter(
        ([key, v]) => FIELD_ERROR_KEYS.has(key) && typeof v === 'string',
      ),
    ) as Record<string, string>;
  }
  return {};
}

function errorText(err: unknown, fallback: string): string {
  // Compulsory-feedback booking gate: guide the member instead of leaking ids.
  if (err instanceof ApiError && err.details?.feedbackConsultationId) {
    return 'Please rate your last session first. Open your Sessions list and tap "Rate session", then try again.';
  }
  const fields = fieldErrors(err);
  const lines = Object.values(fields);
  if (lines.length > 0) return lines.join('\n');
  return err instanceof Error ? err.message : fallback;
}

function initialsFor(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'LQ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

interface Mentor {
  id: string;
  name: string;
  roleTitle: string;
  company: string;
  avatarUrl: string | null;
  bio: string | null;
  hourlyRate: number;
  perMinuteRate?: number;
  perMinuteRatePaise?: number;
  availabilitySlots: string[];
  isOnline: boolean;
}

interface BookConsultationModalProps {
  mentor: Mentor;
  isOpen: boolean;
  onClose: () => void;
  onBooked: (consultationId: string) => void;
  onInstantConnect: (consultationId: string) => void;
}

type BookingMode = 'choose' | 'instant';

export function BookConsultationModal({
  mentor,
  isOpen,
  onClose,
  onInstantConnect,
}: BookConsultationModalProps) {
  const [mode, setMode] = useState<BookingMode>('choose');
  const [topic, setTopic] = useState('');
  const [shareClip, setShareClip] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [avatarFailed, setAvatarFailed] = useState(false);

  const perMinuteRate =
    mentor.perMinuteRate ??
    (mentor.perMinuteRatePaise
      ? mentor.perMinuteRatePaise / 100
      : mentor.hourlyRate > 0
        ? Number((mentor.hourlyRate / 60).toFixed(2))
        : 0);

  useEffect(() => {
    if (isOpen) {
      setMode('choose');
      setTopic('');
      setShareClip(false);
      setError('');
      setErrors({});
      setAvatarFailed(false);
    }
  }, [isOpen, mentor]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isLoading) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isLoading, onClose]);

  if (!isOpen) return null;

  const handleInstantConnect = async (event?: React.FormEvent) => {
    event?.preventDefault();
    if (!topic.trim()) {
      setError('Please enter a topic for the consultation.');
      return;
    }

    setIsLoading(true);
    setError('');
    setErrors({});

    try {
      // Create consultation with immediate scheduled time
      const consultation = await bookConsultation({
        mentorId: mentor.id,
        topic: topic.trim(),
        scheduledAt: new Date(), // Instant = now
        instant: true,
        demoClipConsent: shareClip,
      });

      // Trigger instant connect notification via socket with consultation ID
      onInstantConnect(consultation.id);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorText(err, 'Failed to send instant connect request.'));
    } finally {
      setIsLoading(false);
    }
  };

  const roleLine = [mentor.roleTitle, mentor.company ? `at ${mentor.company}` : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#030408]/60 dark:bg-[#030408]/72 backdrop-blur-lg p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="book-consultation-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isLoading) {
          onClose();
        }
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full sm:max-w-[432px] max-h-[90dvh] flex flex-col overflow-hidden rounded-t-[32px] sm:rounded-[32px] border border-[#0A131A]/[0.09] dark:border-white/[0.12] ring-1 ring-inset ring-white/80 dark:ring-white/[0.08] bg-white/92 dark:bg-[#0A1122]/88 backdrop-blur-2xl backdrop-saturate-150 shadow-[0_24px_64px_-12px_rgba(10,19,26,0.22)] dark:shadow-[0_32px_80px_-12px_rgba(0,0,0,0.78)]"
      >
        {/* Subtle LYNQQ ambient top glow */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-[radial-gradient(85%_100%_at_50%_0%,rgba(0,112,255,0.11),transparent_78%)] dark:bg-[radial-gradient(85%_100%_at_50%_0%,rgba(28,88,245,0.28),transparent_78%)]"
          aria-hidden="true"
        />

        {/* Mobile iOS sheet grab handle */}
        <div className="relative sm:hidden flex justify-center pt-2.5 pb-0.5 shrink-0" aria-hidden="true">
          <span className="w-9 h-1 rounded-full bg-[#0A131A]/15 dark:bg-white/20" />
        </div>

        {/* Header */}
        <header className="relative px-5 sm:px-6 pt-4 sm:pt-6 pb-4 border-b border-[#0A131A]/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3.5 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            {mentor.avatarUrl && !avatarFailed ? (
              <img
                src={apiUrl(mentor.avatarUrl)}
                alt={mentor.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-[52px] h-[52px] rounded-full object-cover ring-1 ring-[#0A131A]/10 dark:ring-white/15 shrink-0"
              />
            ) : (
              <span
                className="w-[52px] h-[52px] rounded-full bg-lynqq-cta-gradient ring-1 ring-[#0A131A]/12 dark:ring-white/15 text-[#0A131A] font-display text-base font-bold flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                {initialsFor(mentor.name)}
              </span>
            )}
            <div className="min-w-0">
              <h2
                id="book-consultation-title"
                className="font-display text-[17px] font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white truncate"
              >
                {mentor.name}
              </h2>
              {roleLine && (
                <p className="mt-0.5 text-xs text-[#0A131A]/60 dark:text-white/60 truncate">
                  {roleLine}
                </p>
              )}
              <div className="mt-1 flex items-center gap-1.5 text-xs font-medium tabular-nums">
                <span
                  className={
                    mentor.isOnline
                      ? 'text-[#0070FF] dark:text-[#73EBFF]'
                      : 'text-[#0A131A]/45 dark:text-white/45'
                  }
                >
                  {mentor.isOnline ? 'Available now' : 'Offline'}
                </span>
                <span aria-hidden="true" className="text-[#0A131A]/25 dark:text-white/25">
                  ·
                </span>
                <span className="text-[#0A131A]/65 dark:text-white/65">
                  Rs {perMinuteRate}/min
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close booking dialog"
            className="min-h-[40px] min-w-[40px] rounded-full bg-[#0A131A]/[0.055] dark:bg-white/[0.08] hover:bg-[#0A131A]/[0.1] dark:hover:bg-white/[0.14] flex items-center justify-center text-[#0A131A]/65 dark:text-white/70 hover:text-[#0A131A] dark:hover:text-white active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
          >
            <X className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="relative flex-1 overflow-y-auto px-5 sm:px-6 py-5 pb-safe sm:pb-6">
          {/* Choose Mode */}
          {mode === 'choose' && (
            <div className="space-y-3.5">
              <p className="text-xs font-medium text-[#0A131A]/55 dark:text-white/55">
                Choose how you&apos;d like to connect
              </p>

              {mentor.isOnline ? (
                <button
                  type="button"
                  onClick={() => setMode('instant')}
                  className="w-full text-left rounded-[24px] border border-[#0A131A]/[0.08] dark:border-white/[0.1] bg-[#0A131A]/[0.03] dark:bg-white/[0.045] hover:border-[#0070FF]/35 dark:hover:border-[#73EBFF]/35 hover:bg-[#0070FF]/[0.045] dark:hover:bg-[#73EBFF]/[0.065] active:scale-[0.99] p-4 sm:p-5 transition-all duration-150 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className="w-11 h-11 rounded-[15px] bg-lynqq-cta-gradient ring-1 ring-[#0A131A]/10 dark:ring-white/15 shadow-[0_6px_18px_rgba(91,140,255,0.24)] text-[#0A131A] flex items-center justify-center shrink-0"
                      aria-hidden="true"
                    >
                      <Video className="w-5 h-5" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-[15px] font-bold tracking-[-0.015em] text-[#0A131A] dark:text-white">
                          Instant Connect
                        </h3>
                        <ChevronRight
                          className="w-4 h-4 text-[#0A131A]/35 dark:text-white/35 group-hover:translate-x-0.5 group-hover:text-[#0070FF] dark:group-hover:text-[#73EBFF] transition-all shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-1 text-xs sm:text-[13px] leading-relaxed text-[#0A131A]/62 dark:text-white/62">
                        Start a live 1-on-1 video session as soon as {mentor.name} accepts your
                        request.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#0A131A]/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs tabular-nums">
                    <span className="font-semibold text-[#0070FF] dark:text-[#73EBFF]">
                      Notified right away
                    </span>
                    <span className="font-medium text-[#0A131A]/60 dark:text-white/60 whitespace-nowrap">
                      Rs {perMinuteRate}/min · Pay as you talk
                    </span>
                  </div>
                </button>
              ) : (
                <div className="rounded-[24px] border border-[#0A131A]/[0.08] dark:border-white/[0.09] bg-[#0A131A]/[0.03] dark:bg-white/[0.035] p-5 text-center space-y-1.5">
                  <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                    {mentor.name} is currently offline
                  </p>
                  <p className="text-xs leading-relaxed text-[#0A131A]/58 dark:text-white/58">
                    Instant Connect opens as soon as they come back online.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Instant Connect Form */}
          {mode === 'instant' && (
            <form onSubmit={handleInstantConnect} className="space-y-4" noValidate>
              <button
                type="button"
                onClick={() => {
                  setError('');
                  setErrors({});
                  setMode('choose');
                }}
                disabled={isLoading}
                className="inline-flex items-center gap-1.5 min-h-[36px] -ml-1 px-1.5 rounded-full text-xs font-semibold text-[#0070FF] dark:text-[#73EBFF] hover:bg-[#0070FF]/[0.07] dark:hover:bg-[#73EBFF]/[0.09] transition-colors cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to options</span>
              </button>

              {/* Unified Session Terms Summary */}
              <div className="rounded-[22px] border border-[#0A131A]/[0.07] dark:border-white/[0.09] bg-[#0A131A]/[0.03] dark:bg-white/[0.045] px-4 py-3.5 space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                    Pay as you talk
                  </span>
                  <span className="font-display text-sm font-bold text-[#0070FF] dark:text-[#73EBFF] tabular-nums whitespace-nowrap">
                    Rs {perMinuteRate}/min
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#0A131A]/62 dark:text-white/62">
                  {mentor.name} receives an instant notification. Billing starts when you join and
                  stops the moment you leave.
                </p>
              </div>

              {/* Topic Field */}
              <div>
                <label
                  htmlFor="instant-connect-topic"
                  className="block text-xs font-semibold text-[#0A131A]/80 dark:text-white/80 mb-2"
                >
                  What would you like to discuss?
                </label>
                <textarea
                  id="instant-connect-topic"
                  value={topic}
                  onChange={(event) => {
                    setTopic(event.target.value);
                    if (error) setError('');
                  }}
                  placeholder="E.g., Need advice on product strategy for my startup..."
                  rows={3}
                  aria-invalid={Boolean(errors.topic)}
                  disabled={isLoading}
                  className={`w-full px-4 py-3 rounded-[20px] border text-sm leading-relaxed resize-none transition-all focus:outline-none disabled:opacity-60 ${
                    errors.topic
                      ? 'bg-white dark:bg-[#0F172A]/85 border-rose-500/80 text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/40 dark:placeholder:text-white/38 focus:ring-4 focus:ring-rose-500/15'
                      : 'bg-[#0A131A]/[0.03] dark:bg-white/[0.05] border-[#0A131A]/[0.1] dark:border-white/[0.11] text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/42 dark:placeholder:text-white/38 focus:bg-white dark:focus:bg-[#0E162B] focus:border-[#0070FF] dark:focus:border-[#73EBFF]/65 focus:ring-4 focus:ring-[#0070FF]/12 dark:focus:ring-[#73EBFF]/12'
                  }`}
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-[18px] border border-[#0A131A]/15 dark:border-white/15 bg-[#0A131A]/[0.03] dark:bg-white/[0.05] px-3.5 py-3 text-left">
                <input
                  type="checkbox"
                  checked={shareClip}
                  onChange={(e) => setShareClip(e.target.checked)}
                  disabled={isLoading}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[#0070FF] cursor-pointer"
                />
                <span className="text-xs leading-relaxed text-[#0A131A]/75 dark:text-white/70">
                  <span className="font-semibold text-[#0A131A] dark:text-white">
                    Share a highlight clip
                  </span>{' '}
                  — allow LYNQQ to publish a short (~60s) clip from this session on{' '}
                  {mentor.name}&apos;s public mentor profile as a demo video. Leave unchecked to keep
                  this session fully private.
                </span>
              </label>

              {error && (
                <div
                  role="alert"
                  className="rounded-[18px] border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 whitespace-pre-line"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || !topic.trim()}
                className="w-full min-h-[50px] px-6 rounded-full bg-lynqq-cta-gradient ring-1 ring-inset ring-white/50 dark:ring-white/30 border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] font-display text-sm font-semibold shadow-[0_8px_26px_rgba(91,140,255,0.28)] dark:shadow-[0_8px_28px_rgba(115,235,255,0.2)] hover:brightness-105 active:scale-[0.985] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                    <span>Sending request…</span>
                  </>
                ) : (
                  <>
                    <Video className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Send Instant Request</span>
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </motion.div>
    </div>
  );
}
