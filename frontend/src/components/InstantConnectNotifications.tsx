import React, { useEffect, useState } from 'react';
import { Video } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { usePresenceSocket } from '../hooks/usePresenceSocket';
import { acceptConsultation, declineConsultation, joinConsultation } from '../lib/consultations';

const RESPONSE_WINDOW_SECONDS = 5 * 60;

interface InstantConnectNotificationsProps {
  onJoinCall: (consultationId: string, roomId: string, iceServers: any[]) => void;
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

function formatCountdown(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function InstantConnectNotifications({ onJoinCall }: InstantConnectNotificationsProps) {
  const {
    instantConnectNotifications,
    acceptInstantConnect,
    declineInstantConnect,
    clearNotification,
  } = usePresenceSocket();

  // 5-minute response window countdown (server auto-declines at zero).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (instantConnectNotifications.length === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [instantConnectNotifications.length]);

  const remainingFor = (notification: { timestamp: string }): number => {
    const expiresAt = new Date(notification.timestamp).getTime() + RESPONSE_WINDOW_SECONDS * 1000;
    return Math.max(0, Math.floor((expiresAt - now) / 1000));
  };

  const [busyByRequest, setBusyByRequest] = useState<Record<string, 'accept' | 'decline'>>({});
  const [errorByRequest, setErrorByRequest] = useState<Record<string, string>>({});

  const handleAccept = async (notification: (typeof instantConnectNotifications)[number]) => {
    const { requestId, consultationId, from } = notification;
    if (busyByRequest[requestId]) return;

    setErrorByRequest((prev) => {
      if (!(requestId in prev)) return prev;
      const next = { ...prev };
      delete next[requestId];
      return next;
    });
    setBusyByRequest((prev) => ({ ...prev, [requestId]: 'accept' }));

    try {
      // Accept in the DB FIRST, then notify via socket — otherwise the member
      // receives the socket event and tries to join while the consultation is
      // still 'pending' (409 "mentor has not accepted yet").
      await acceptConsultation(consultationId);
      acceptInstantConnect(requestId, from.id);

      // Join the meeting
      const joinData = await joinConsultation(consultationId);

      // Notify parent to open meeting room
      onJoinCall(consultationId, joinData.roomId, joinData.iceServers);

      clearNotification(requestId);
    } catch (error) {
      console.error(
        'Failed to accept instant connect:',
        error instanceof Error ? error.message : String(error),
      );
      setErrorByRequest((prev) => ({
        ...prev,
        [requestId]: 'Could not start the session. Please try again.',
      }));
    } finally {
      setBusyByRequest((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    }
  };

  const handleDecline = async (notification: (typeof instantConnectNotifications)[number]) => {
    const { requestId, consultationId, from } = notification;
    if (busyByRequest[requestId]) return;

    setBusyByRequest((prev) => ({ ...prev, [requestId]: 'decline' }));
    try {
      // Decline in the DB first so the member's wallet hold is refunded.
      await declineConsultation(consultationId);
    } catch (error) {
      console.error(
        'Failed to decline instant connect:',
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      declineInstantConnect(requestId, from.id);
      clearNotification(requestId);
      setBusyByRequest((prev) => {
        const next = { ...prev };
        delete next[requestId];
        return next;
      });
    }
  };

  if (instantConnectNotifications.length === 0) {
    return null;
  }

  return (
    <div
      className="fixed inset-x-3 top-[calc(1rem+env(safe-area-inset-top,0px))] z-[70] space-y-3 sm:inset-x-auto sm:right-6 sm:top-20 sm:w-full sm:max-w-[360px]"
      role="region"
      aria-label="Instant consultation requests"
    >
      <AnimatePresence initial={false}>
        {instantConnectNotifications.map((notification) => {
          const remaining = remainingFor(notification);
          const progress = Math.min(1, Math.max(0, remaining / RESPONSE_WINDOW_SECONDS));
          const isExpired = remaining === 0;
          const isLowTime = remaining > 0 && remaining <= 60;
          const busyAction = busyByRequest[notification.requestId];
          const requestError = errorByRequest[notification.requestId];

          return (
            <motion.article
              key={notification.requestId}
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="relative w-full overflow-hidden rounded-3xl border border-[#0A131A]/20 dark:border-white/[0.14] bg-white/95 dark:bg-[#0A1020]/94 backdrop-blur-xl p-4 sm:p-5 shadow-[0_16px_42px_rgba(10,19,26,0.14)] dark:shadow-[0_22px_52px_rgba(0,0,0,0.62)]"
            >
              {/* Subtle top countdown progress hairline */}
              <div
                className="absolute inset-x-0 top-0 h-[2.5px] bg-[#0A131A]/[0.06] dark:bg-white/[0.06]"
                aria-hidden="true"
              >
                <div
                  className="h-full w-full origin-left bg-lynqq-cta-gradient transition-transform duration-1000 ease-linear"
                  style={{ transform: `scaleX(${progress})` }}
                />
              </div>

              {/* Clean unboxed metadata header */}
              <div className="flex items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#0070FF] dark:text-[#73EBFF]">
                  Instant consultation
                </span>
                <span
                  className={`font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                    isExpired
                      ? 'text-slate-400 dark:text-slate-500'
                      : isLowTime
                        ? 'text-amber-600 dark:text-amber-300'
                        : 'text-[#0A131A]/65 dark:text-white/65'
                  }`}
                >
                  {isExpired ? 'Expired' : `${formatCountdown(remaining)} left`}
                </span>
              </div>

              {/* Caller identity */}
              <div className="mt-3.5 flex items-center gap-3">
                <span
                  className="w-11 h-11 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/15 dark:border-transparent text-[#0A131A] font-display text-sm font-bold flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  {initialsFor(notification.from.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-[15px] font-bold tracking-[-0.015em] text-[#0A131A] dark:text-white truncate">
                    {notification.from.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-[#0A131A]/65 dark:text-white/65 truncate">
                    Wants to start a 1-on-1 video session
                  </p>
                </div>
              </div>

              {requestError && (
                <p
                  role="alert"
                  className="mt-3 text-xs font-medium text-rose-600 dark:text-rose-300"
                >
                  {requestError}
                </p>
              )}

              {/* Actions */}
              <div className="mt-4 flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleAccept(notification)}
                  disabled={isExpired || Boolean(busyAction)}
                  className="flex-1 min-h-[44px] px-4 rounded-full bg-lynqq-cta-gradient border border-[#0A131A]/25 dark:border-transparent text-[#0A131A] font-display text-xs sm:text-sm font-semibold shadow-[0_6px_20px_rgba(115,235,255,0.22)] hover:brightness-105 active:scale-[0.98] transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                >
                  <Video className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{busyAction === 'accept' ? 'Joining…' : 'Accept'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDecline(notification)}
                  disabled={Boolean(busyAction)}
                  className="min-h-[44px] px-5 rounded-full border border-[#0A131A]/20 dark:border-white/[0.14] bg-transparent hover:bg-[#0A131A]/[0.05] dark:hover:bg-white/[0.08] text-[#0A131A]/80 dark:text-white/80 font-display text-xs sm:text-sm font-semibold active:scale-[0.98] transition-all cursor-pointer inline-flex items-center justify-center whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0070FF]"
                >
                  {busyAction === 'decline' ? 'Declining…' : 'Decline'}
                </button>
              </div>
            </motion.article>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
