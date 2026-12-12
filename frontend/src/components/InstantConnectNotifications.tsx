import React, { useEffect, useState } from 'react';
import { Video, X, Check } from 'lucide-react';
import { usePresenceSocket } from '../hooks/usePresenceSocket';
import { acceptConsultation, declineConsultation, joinConsultation } from '../lib/consultations';

interface InstantConnectNotificationsProps {
  onJoinCall: (consultationId: string, roomId: string, iceServers: any[]) => void;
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
    const expiresAt = new Date(notification.timestamp).getTime() + 5 * 60 * 1000;
    return Math.max(0, Math.floor((expiresAt - now) / 1000));
  };

  const [acceptError, setAcceptError] = useState('');

  const handleAccept = async (notification: any) => {
    setAcceptError('');
    try {
      const consultationId = notification.consultationId;

      // Accept in the DB FIRST, then notify via socket — otherwise the member
      // receives the socket event and tries to join while the consultation is
      // still 'pending' (409 "mentor has not accepted yet").
      await acceptConsultation(consultationId);
      acceptInstantConnect(notification.requestId, notification.from.id);

      // Join the meeting
      const joinData = await joinConsultation(consultationId);

      // Notify parent to open meeting room
      onJoinCall(consultationId, joinData.roomId, joinData.iceServers);

      clearNotification(notification.requestId);
    } catch (error) {
      console.error('Failed to accept instant connect:', (error instanceof Error ? error.message : String(error)));
      setAcceptError('Failed to start meeting. Please try again.');
    }
  };

  const handleDecline = async (notification: any) => {
    try {
      // Decline in the DB first so the member's wallet hold is refunded.
      await declineConsultation(notification.consultationId);
    } catch (error) {
      console.error('Failed to decline instant connect:', (error instanceof Error ? error.message : String(error)));
    }
    declineInstantConnect(notification.requestId, notification.from.id);
    clearNotification(notification.requestId);
  };

  if (instantConnectNotifications.length === 0) {
    return null;
  }

  return (
    <div className="fixed inset-x-3 top-4 z-[70] space-y-3 sm:inset-x-auto sm:right-6 sm:top-20 sm:w-full sm:max-w-sm">
      {instantConnectNotifications.map((notification) => (
        <div
          key={notification.requestId}
          className="w-full bg-white dark:bg-slate-800 rounded-xl shadow-2xl border-2 border-green-500 p-4 animate-in slide-in-from-right"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-full bg-green-500 flex items-center justify-center flex-shrink-0">
              <Video className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-900 dark:text-white truncate">
                  {notification.from.name}
                </h3>
                <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse flex-shrink-0" />
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                wants to connect instantly
              </p>
              <p className="text-sm text-slate-700 dark:text-slate-300 mt-2 font-medium">
                Instant consultation request
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                {remainingFor(notification) > 0 ? (
                  <>
                    Respond within{' '}
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {Math.floor(remainingFor(notification) / 60)}:
                      {String(remainingFor(notification) % 60).padStart(2, '0')}
                    </span>{' '}
                    or it expires automatically
                  </>
                ) : (
                  'Expired — awaiting cleanup…'
                )}
              </p>
              {acceptError && (
                <p role="alert" className="mt-2 text-xs font-medium text-rose-500">
                  {acceptError}
                </p>
              )}
              <div className="flex items-center gap-2 mt-3">
                <button
                  onClick={() => handleAccept(notification)}
                  disabled={remainingFor(notification) === 0}
                  className="flex-1 px-3 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-sm font-medium transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Check className="w-4 h-4" />
                  Accept
                </button>
                <button
                  onClick={() => handleDecline(notification)}
                  className="flex-1 px-3 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-300 text-sm font-medium transition-colors flex items-center justify-center gap-1.5"
                >
                  <X className="w-4 h-4" />
                  Decline
                </button>
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
