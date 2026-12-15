/**
 * Call-style alert for incoming instant-connect requests on the mentor's
 * phone/PWA: bundled ringtone looped + phone-call vibration pattern,
 * repeating until the request is accepted, declined, expires, or the app
 * unmounts.
 *
 * Vibration uses ONE long hardware pattern (500ms on / 300ms off, repeated
 * to cover the 5-minute request window) instead of setInterval pulses —
 * interval timers are throttled/deferred on mobile browsers, which made
 * the vibration start noticeably late.
 *
 * `navigator.vibrate` is Android Chrome/PWA only — iOS Safari has no
 * Vibration API, so vibration is a silent no-op there (ringtone still plays).
 */

const RING_ON_MS = 500;
const RING_OFF_MS = 300;
/** Covers the 5-minute instant-connect expiry window. */
const LONG_PATTERN: number[] = Array.from({ length: 375 }, () => RING_ON_MS).flatMap(
  (on, i) => (i === 374 ? [on] : [on, RING_OFF_MS]),
);

const ringing = new Set<string>();
let vibrating = false;

// Bundled ringtone (public/ringtone.mp3), looped like a phone call. Browsers
// cannot use the device's own ringtone files, so the app ships its own.
// Best-effort: autoplay policies may block it until the mentor has
// interacted with the app at least once — vibration still rings regardless.
let ringAudio: HTMLAudioElement | null = null;

function startRingtone(): void {
  try {
    if (!ringAudio) {
      ringAudio = new Audio('/ringtone.mp3');
      ringAudio.loop = true;
      ringAudio.volume = 0.9;
    }
    void ringAudio.play().catch(() => undefined);
  } catch {
    // Ignore — vibration still alerts.
  }
}

function stopRingtone(): void {
  try {
    ringAudio?.pause();
    if (ringAudio) ringAudio.currentTime = 0;
  } catch {
    // Ignore.
  }
}

function startVibration(): void {
  if (!('vibrate' in navigator) || vibrating) return;
  try {
    // Single immediate call: the motor starts now, hardware plays the rest.
    navigator.vibrate(LONG_PATTERN);
    vibrating = true;
  } catch {
    // Vibration unsupported/blocked — ignore.
  }
}

function stopVibration(): void {
  if (!vibrating) return;
  vibrating = false;
  try {
    navigator.vibrate?.(0);
  } catch {
    // Ignore.
  }
}

export function startIncomingCallVibration(requestId: string): void {
  ringing.add(requestId);
  // Vibration first (instant), ringtone second (decode may take a moment).
  startVibration();
  startRingtone();
}

export function stopIncomingCallVibration(requestId: string): void {
  ringing.delete(requestId);
  if (ringing.size > 0) return;
  stopRingtone();
  stopVibration();
}

export function stopAllIncomingCallVibration(): void {
  ringing.clear();
  stopRingtone();
  stopVibration();
}
