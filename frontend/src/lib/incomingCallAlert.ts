/**
 * Call-style vibration for incoming instant-connect requests on the mentor's
 * phone/PWA: pulses like a ringing phone (500ms on / 300ms off) until the
 * request is accepted, declined, expires, or the app unmounts.
 * `navigator.vibrate` is Android Chrome/PWA only — iOS Safari has no
 * Vibration API, so this is a silent no-op there (the banner/notification
 * still alert the mentor).
 */

const RING_PATTERN: number[] = [500, 300];
const ringing = new Set<string>();
let timer: number | null = null;

function pulse(): void {
  try {
    navigator.vibrate?.(RING_PATTERN);
  } catch {
    // Vibration unsupported/blocked — ignore.
  }
}

export function startIncomingCallVibration(requestId: string): void {
  if (!('vibrate' in navigator)) return;
  ringing.add(requestId);
  if (timer !== null) return;
  pulse();
  timer = window.setInterval(pulse, RING_PATTERN[0] + RING_PATTERN[1]);
}

export function stopIncomingCallVibration(requestId: string): void {
  ringing.delete(requestId);
  if (ringing.size > 0) return;
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  try {
    navigator.vibrate?.(0);
  } catch {
    // Ignore.
  }
}

export function stopAllIncomingCallVibration(): void {
  ringing.clear();
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
  try {
    navigator.vibrate?.(0);
  } catch {
    // Ignore.
  }
}
