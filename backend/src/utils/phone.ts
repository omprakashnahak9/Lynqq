import { AppError } from './AppError.js';

/**
 * Country-wise phone rules for signup + Razorpay prefill.
 * `lengths` are valid national-significant digit counts (trunk 0 stripped).
 */
export interface PhoneCountryRule {
  iso: string;
  name: string;
  dialCode: string;
  lengths: [number, number];
  /** Optional first-digit rule for the national number. */
  firstDigit?: RegExp;
}

export const PHONE_COUNTRIES: Record<string, PhoneCountryRule> = {
  IN: { iso: 'IN', name: 'India', dialCode: '+91', lengths: [10, 10], firstDigit: /^[6-9]/ },
  US: { iso: 'US', name: 'United States', dialCode: '+1', lengths: [10, 10] },
  CA: { iso: 'CA', name: 'Canada', dialCode: '+1', lengths: [10, 10] },
  GB: { iso: 'GB', name: 'United Kingdom', dialCode: '+44', lengths: [10, 10] },
  AE: { iso: 'AE', name: 'UAE', dialCode: '+971', lengths: [9, 9] },
  SA: { iso: 'SA', name: 'Saudi Arabia', dialCode: '+966', lengths: [9, 9] },
  QA: { iso: 'QA', name: 'Qatar', dialCode: '+974', lengths: [8, 8] },
  KW: { iso: 'KW', name: 'Kuwait', dialCode: '+965', lengths: [8, 8] },
  SG: { iso: 'SG', name: 'Singapore', dialCode: '+65', lengths: [8, 8] },
  AU: { iso: 'AU', name: 'Australia', dialCode: '+61', lengths: [9, 9] },
  DE: { iso: 'DE', name: 'Germany', dialCode: '+49', lengths: [10, 11] },
  FR: { iso: 'FR', name: 'France', dialCode: '+33', lengths: [9, 9] },
  PK: { iso: 'PK', name: 'Pakistan', dialCode: '+92', lengths: [10, 10] },
  BD: { iso: 'BD', name: 'Bangladesh', dialCode: '+880', lengths: [10, 10] },
  NP: { iso: 'NP', name: 'Nepal', dialCode: '+977', lengths: [10, 10] },
  LK: { iso: 'LK', name: 'Sri Lanka', dialCode: '+94', lengths: [9, 9] },
  MY: { iso: 'MY', name: 'Malaysia', dialCode: '+60', lengths: [9, 10] },
  ID: { iso: 'ID', name: 'Indonesia', dialCode: '+62', lengths: [9, 13] },
  PH: { iso: 'PH', name: 'Philippines', dialCode: '+63', lengths: [10, 10] },
  JP: { iso: 'JP', name: 'Japan', dialCode: '+81', lengths: [10, 11] },
  KR: { iso: 'KR', name: 'South Korea', dialCode: '+82', lengths: [10, 11] },
  CN: { iso: 'CN', name: 'China', dialCode: '+86', lengths: [11, 11] },
  BR: { iso: 'BR', name: 'Brazil', dialCode: '+55', lengths: [10, 11] },
  MX: { iso: 'MX', name: 'Mexico', dialCode: '+52', lengths: [10, 10] },
  ZA: { iso: 'ZA', name: 'South Africa', dialCode: '+27', lengths: [9, 9] },
  NG: { iso: 'NG', name: 'Nigeria', dialCode: '+234', lengths: [10, 10] },
  KE: { iso: 'KE', name: 'Kenya', dialCode: '+254', lengths: [9, 9] },
};

export function phoneRuleFor(countryIso: string): PhoneCountryRule | null {
  return PHONE_COUNTRIES[countryIso.toUpperCase()] ?? null;
}

/**
 * Normalizes a national number for a country into E.164 (+<dial><digits>).
 * Accepts digits with spaces/dashes, an optional trunk leading 0, and an
 * already-prefixed country code. Throws a user-facing validation error.
 */
export function normalizePhone(countryIsoRaw: string, rawNumber: string): string {
  const rule = phoneRuleFor(countryIsoRaw ?? '');
  if (!rule) {
    throw AppError.validation('Select your country code.');
  }
  let digits = (rawNumber ?? '').replace(/\D/g, '');
  const dialDigits = rule.dialCode.replace('+', '');
  if (digits.startsWith(dialDigits) && digits.length > rule.lengths[1]) {
    digits = digits.slice(dialDigits.length);
  }
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  const [min, max] = rule.lengths;
  if (digits.length < min || digits.length > max) {
    throw AppError.validation(
      `Enter a valid ${rule.name} phone number (${min === max ? min : `${min}–${max}`} digits).`,
    );
  }
  if (rule.firstDigit && !rule.firstDigit.test(digits)) {
    throw AppError.validation(`Enter a valid ${rule.name} phone number.`);
  }
  return `${rule.dialCode}${digits}`;
}
