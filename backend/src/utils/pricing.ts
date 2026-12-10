/**
 * Pricing helpers shared by mentor profiles, bookings and live billing.
 *
 * Mentors publish a per-minute rate. Legacy applications only stored an hourly
 * rate, so every read falls back to converting the hourly value. Booking snapshots
 * the effective paise rate on the consultation so later mentor edits never change
 * the price of a session that is already under way.
 */

export const MIN_PER_MINUTE_PAISE = 100; // Rs 1 / minute
export const MAX_PER_MINUTE_PAISE = 100_000; // Rs 1,000 / minute
export const MIN_BILLING_MINUTES = 1;

export function perMinuteFromHourly(hourlyRateRupees: number): number {
  if (!Number.isFinite(hourlyRateRupees) || hourlyRateRupees <= 0) return 0;
  return Math.max(MIN_PER_MINUTE_PAISE, Math.round((hourlyRateRupees * 100) / 60));
}

export function hourlyFromPerMinute(perMinutePaise: number): number {
  if (!Number.isFinite(perMinutePaise) || perMinutePaise <= 0) return 0;
  return Math.max(1, Math.round((perMinutePaise / 100) * 60));
}

export function effectivePerMinutePaise(application: {
  perMinuteRatePaise?: number | null;
  hourlyRate?: number | null;
}): number {
  const stored = application.perMinuteRatePaise;
  if (Number.isFinite(stored) && (stored as number) > 0) {
    return Math.round(stored as number);
  }
  return perMinuteFromHourly(application.hourlyRate ?? 0);
}

/** Rupees with at most two decimals, e.g. 3.33. */
export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

/** Formats a paise amount for short UI labels without trailing .00 noise. */
export function formatRupees(paise: number): string {
  const rupees = paiseToRupees(paise);
  return Number.isInteger(rupees) ? String(rupees) : rupees.toFixed(2);
}
