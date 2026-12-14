import { createRequire } from 'node:module';

// web-push ships CJS with named exports only (no default) — requiring it
// avoids the ESM default-export interop crash on newer Node versions.
const webpush = createRequire(import.meta.url)('web-push') as typeof import('web-push');
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { PushSubscription } from '../models/PushSubscription.js';

let configured = false;

function ensureConfigured(): boolean {
  if (configured) return true;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
  return true;
}

export function pushEnabled(): boolean {
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
}

export function vapidPublicKey(): string | null {
  return env.VAPID_PUBLIC_KEY ?? null;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/** Upserts a device's push subscription for the signed-in user. */
export async function savePushSubscription(
  userId: string,
  input: PushSubscriptionInput,
): Promise<void> {
  await PushSubscription.updateOne(
    { endpoint: input.endpoint },
    {
      $set: {
        userId,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
      },
      $setOnInsert: { endpoint: input.endpoint },
    },
    { upsert: true },
  );
}

export async function deletePushSubscription(userId: string, endpoint: string): Promise<void> {
  await PushSubscription.deleteOne({ userId, endpoint });
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
}

/**
 * Sends a web push to every device of a user (works while the browser/PWA
 * is closed — the OS delivers it). Dead endpoints (404/410) are pruned.
 * No-ops with a debug log when VAPID is not configured.
 */
export async function sendPushToUser(userId: string, payload: PushPayload): Promise<void> {
  if (!ensureConfigured()) {
    logger.debug({ userId }, 'Push skipped: VAPID keys not configured');
    return;
  }
  const subscriptions = await PushSubscription.find({ userId }).lean();
  if (subscriptions.length === 0) return;

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url ?? '/',
    icon: '/pwa-192x192.png',
  });

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body,
        );
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await PushSubscription.deleteOne({ _id: sub._id }).catch(() => undefined);
        } else {
          logger.warn({ err: error, userId }, 'Push delivery failed for a device');
        }
      }
    }),
  );
}
