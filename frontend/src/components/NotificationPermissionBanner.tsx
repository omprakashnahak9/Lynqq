import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, X } from 'lucide-react';
import { ensurePushSubscription } from '../lib/push';

const SNOOZE_KEY = (userId: string) => `lynqq-notif-prompt-dismissed-at:${userId}`;
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

type PermissionState = NotificationPermission | 'unsupported';

/**
 * Re-asks users who never granted notification permission (dismissed or
 * blocked the browser prompt at login/signup). Browsers cannot re-prompt
 * once permission is 'denied', so that state shows unblock instructions
 * and re-checks when the user returns to the tab.
 */
export function NotificationPermissionBanner({ userId }: { userId: string }) {
  const [permission, setPermission] = useState<PermissionState>(() => {
    if (!('Notification' in window) || !('PushManager' in window)) return 'unsupported';
    return Notification.permission;
  });
  const [dismissed, setDismissed] = useState(() => {
    try {
      const at = Number(window.localStorage.getItem(SNOOZE_KEY(userId)) ?? 0);
      return at > 0 && Date.now() - at < SNOOZE_MS;
    } catch {
      return false;
    }
  });
  const grantedHandled = useRef(false);

  const refresh = useCallback(() => {
    if (!('Notification' in window)) return;
    setPermission(Notification.permission);
  }, []);

  // Permission changes in browser settings are picked up on tab focus.
  useEffect(() => {
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [refresh]);

  // Already granted: make sure a push subscription exists server-side
  // (covers granted-but-never-subscribed and keys configured later).
  useEffect(() => {
    if (permission !== 'granted' || grantedHandled.current) return;
    grantedHandled.current = true;
    void ensurePushSubscription({ requestPermission: false });
  }, [permission]);

  if (permission === 'unsupported' || permission === 'granted' || dismissed) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(SNOOZE_KEY(userId), String(Date.now()));
    } catch {
      // Ignore storage errors; banner simply reappears next load.
    }
    setDismissed(true);
  };

  const enable = async () => {
    // Click is a user gesture, so the browser prompt may be shown here.
    await ensurePushSubscription({ requestPermission: true });
    refresh();
  };

  const denied = permission === 'denied';

  return (
    <div
      role="alertdialog"
      aria-label="Enable notifications"
      className="fixed inset-x-3 bottom-3 z-[70] mx-auto max-w-md rounded-2xl border border-white/15 bg-[#101828] p-4 text-white shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96"
      style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
          {denied ? <BellOff className="h-5 w-5" /> : <Bell className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {denied ? 'Notifications are blocked' : 'Turn on notifications'}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-white/70">
            {denied
              ? 'LYNQQ needs your permission to alert you about messages, session requests and payments — even when the app is closed. Unblock notifications for this site in your browser settings (padlock/site settings → Notifications → Allow), then tap below.'
              : 'Get instant alerts for messages, session requests, payments and approvals — even when the app is closed. Tap below and choose “Allow”.'}
          </p>
          <div className="mt-3 flex items-center gap-2">
            {denied ? (
              <button
                type="button"
                onClick={refresh}
                className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                I&apos;ve allowed them — re-check
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void enable()}
                className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Enable notifications
              </button>
            )}
            <button
              type="button"
              onClick={dismiss}
              className="rounded-full px-3 py-1.5 text-xs font-medium text-white/70 transition hover:bg-white/10 hover:text-white"
            >
              Remind me later
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss notification prompt"
          className="shrink-0 rounded-full p-1 text-white/60 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
