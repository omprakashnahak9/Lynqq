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

// Bundled ringtone (public/ringtone.wav), looped like a phone call. Browsers
// cannot use the device's own ringtone files, so the app ships its own.
// Best-effort: autoplay policies may block it until the mentor has
// interacted with the app at least once — vibration still rings regardless.
let ringAudio: HTMLAudioElement | null = null;

function startRingtone(): void {
  try {
    if (!ringAudio) {
      ringAudio = new Audio('/ringtone.wav');
      ringAudio.loop = true;
      ringAudio.volume = 0.8;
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

function pulse(): void {
  try {
    navigator.vibrate?.(RING_PATTERN);
  } catch {
    // Vibration unsupported/blocked — ignore.
  }
}

export function startIncomingCallVibration(requestId: string): void {
  ringing.add(requestId);
  startRingtone();
  if (!('vibrate' in navigator) || timer !== null) return;
  pulse();
  timer = window.setInterval(pulse, RING_PATTERN[0] + RING_PATTERN[1]);
}

export function stopIncomingCallVibration(requestId: string): void {
  ringing.delete(requestId);
  if (ringing.size > 0) return;
  stopRingtone();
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
  stopRingtone();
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
