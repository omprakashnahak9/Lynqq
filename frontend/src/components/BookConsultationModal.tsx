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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#030408]/70 backdrop-blur-md p-0 sm:p-4"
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
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="w-full sm:max-w-[440px] max-h-[90dvh] flex flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl border border-[#0A131A]/18 dark:border-white/[0.14] bg-white/98 dark:bg-[#0A1020]/96 backdrop-blur-xl shadow-[0_24px_60px_rgba(10,19,26,0.22)] dark:shadow-[0_28px_70px_rgba(0,0,0,0.72)]"
      >
        {/* Mobile sheet grab handle */}
        <div className="sm:hidden flex justify-center pt-3 shrink-0" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[#0A131A]/15 dark:bg-white/15" />
        </div>

        {/* Header */}
        <header className="px-5 sm:px-6 pt-4 sm:pt-6 pb-4 border-b border-[#0A131A]/[0.08] dark:border-white/[0.08] flex items-center justify-between gap-3.5 shrink-0">
          <div className="flex items-center gap-3.5 min-w-0">
            {mentor.avatarUrl && !avatarFailed ? (
              <img
                src={apiUrl(mentor.avatarUrl)}
                alt={mentor.name}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-13 h-13 rounded-full object-cover border border-[#0A131A]/12 dark:border-white/[0.14] shrink-0"
              />
            ) : (
              <span
                className="w-13 h-13 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] font-display text-base font-bold flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                {initialsFor(mentor.name)}
              </span>
            )}
            <div className="min-w-0">
              <h2
                id="book-consultation-title"
                className="font-display text-lg font-bold tracking-[-0.02em] text-[#0A131A] dark:text-white truncate"
              >
                {mentor.name}
              </h2>
              {roleLine && (
                <p className="mt-0.5 text-xs text-[#0A131A]/65 dark:text-white/65 truncate">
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
                <span className="text-[#0A131A]/70 dark:text-white/70">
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
            className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#0A131A]/60 dark:text-white/60 hover:text-[#0A131A] dark:hover:text-white hover:bg-[#0A131A]/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 pb-safe sm:pb-6">
          {/* Choose Mode */}
          {mode === 'choose' && (
            <div className="space-y-3.5">
              <p className="text-xs font-medium text-[#0A131A]/60 dark:text-white/55">
                Choose how you&apos;d like to connect
              </p>

              {mentor.isOnline ? (
                <button
                  type="button"
                  onClick={() => setMode('instant')}
                  className="w-full text-left rounded-2xl border border-[#0A131A]/14 dark:border-white/[0.12] bg-[#F7F9FC] dark:bg-white/[0.04] hover:border-[#0070FF]/55 dark:hover:border-[#73EBFF]/45 hover:bg-[#0070FF]/[0.04] dark:hover:bg-[#73EBFF]/[0.06] p-4 sm:p-5 transition-all duration-150 cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                >
                  <div className="flex items-start gap-3.5">
                    <span
                      className="w-11 h-11 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] flex items-center justify-center shrink-0"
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
                          className="w-4 h-4 text-[#0A131A]/40 dark:text-white/40 group-hover:translate-x-0.5 group-hover:text-[#0070FF] dark:group-hover:text-[#73EBFF] transition-all shrink-0"
                          aria-hidden="true"
                        />
                      </div>
                      <p className="mt-1 text-xs sm:text-[13px] leading-relaxed text-[#0A131A]/65 dark:text-white/65">
                        Start a live 1-on-1 video session as soon as {mentor.name} accepts your
                        request.
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#0A131A]/[0.07] dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs tabular-nums">
                    <span className="font-medium text-[#0070FF] dark:text-[#73EBFF]">
                      Notified right away
                    </span>
                    <span className="font-medium text-[#0A131A]/65 dark:text-white/65 whitespace-nowrap">
                      Rs {perMinuteRate}/min · Pay as you talk
                    </span>
                  </div>
                </button>
              ) : (
                <div className="rounded-2xl border border-[#0A131A]/12 dark:border-white/[0.1] bg-[#F7F9FC] dark:bg-white/[0.03] p-5 text-center space-y-1.5">
                  <p className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                    {mentor.name} is currently offline
                  </p>
                  <p className="text-xs leading-relaxed text-[#0A131A]/60 dark:text-white/60">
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
                className="inline-flex items-center gap-1.5 min-h-[32px] text-xs font-semibold text-[#0A131A]/65 dark:text-white/65 hover:text-[#0A131A] dark:hover:text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Back to options</span>
              </button>

              {/* Unified Session Terms Summary */}
              <div className="rounded-2xl border border-[#0A131A]/10 dark:border-white/[0.1] bg-[#F7F9FC] dark:bg-white/[0.04] p-4 space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-display text-sm font-semibold text-[#0A131A] dark:text-white">
                    Pay as you talk
                  </span>
                  <span className="font-display text-sm font-bold text-[#0070FF] dark:text-[#73EBFF] tabular-nums whitespace-nowrap">
                    Rs {perMinuteRate}/min
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#0A131A]/65 dark:text-white/65">
                  {mentor.name} receives an instant notification. Billing starts when you join and
                  stops the moment you leave.
                </p>
              </div>

              {/* Topic Field */}
              <div>
                <label
                  htmlFor="instant-connect-topic"
                  className="block text-xs font-semibold text-[#0A131A]/85 dark:text-white/85 mb-2"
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
                  className={`w-full px-4 py-3 rounded-2xl border text-sm leading-relaxed resize-none transition-colors focus:outline-none disabled:opacity-60 ${
                    errors.topic
                      ? 'bg-white dark:bg-[#12151E]/90 border-rose-500 text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/45 dark:placeholder:text-white/40 focus:ring-2 focus:ring-rose-500/20'
                      : 'bg-white dark:bg-[#12151E]/90 border-[#0A131A]/25 dark:border-white/[0.12] text-[#0A131A] dark:text-white placeholder:text-[#0A131A]/45 dark:placeholder:text-white/40 focus:border-[#0070FF] dark:focus:border-[#73EBFF]/65 focus:ring-2 focus:ring-[#0070FF]/15 dark:focus:ring-[#73EBFF]/15'
                  }`}
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-500/25 bg-rose-500/[0.08] px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-300 whitespace-pre-line"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading || !topic.trim()}
                className="w-full min-h-[48px] px-6 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] font-display text-sm font-semibold shadow-[0_6px_24px_rgba(115,235,255,0.22)] hover:brightness-105 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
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
