import { api } from './api';

/**
 * Web Push subscription flow (browser-closed notifications).
 *
 * 1. Fetch the VAPID public key from the API.
 * 2. Ask notification permission (only from a user gesture chain —
 *    login/signup clicks — unless permission was already granted).
 * 3. Subscribe via the service worker and store the subscription server-side.
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Asks for notification permission synchronously, while the user's tap is
 * still a valid user activation. MUST be called at the top of a click
 * handler (login/signup) — after an `await` (e.g. the auth request,
 * which can take seconds on a cold backend) browsers like Chrome/Android
 * silently drop the prompt and permission stays 'default' forever.
 */
export function requestNotificationPermissionSync(): void {
  try {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    void Notification.requestPermission();
  } catch {
    // Best-effort only.
  }
}

export interface EnsurePushOptions {
  /** Prompt for permission when it is still 'default' (needs user gesture). */
  requestPermission?: boolean;
}

export async function ensurePushSubscription(
  options: EnsurePushOptions = {},
): Promise<boolean> {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      return false;
    }
    if (Notification.permission === 'denied') return false;
    if (Notification.permission === 'default') {
      if (!options.requestPermission) return false;
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return false;
    }

    const { publicKey } = await api.get<{ publicKey: string | null }>('/wallet/push/public-key');
    if (!publicKey) return false;

    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as BufferSource,
      }));

    await api.post('/wallet/push/subscriptions', {
      subscription: subscription.toJSON(),
    });
    return true;
  } catch {
    // Push is best-effort: never break login/app flow because of it.
    return false;
  }
}
