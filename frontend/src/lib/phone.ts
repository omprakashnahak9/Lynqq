/**
 * Country-wise phone rules (mirrors backend/src/utils/phone.ts).
 * lengths = valid national digit counts (trunk 0 stripped).
 */
export interface PhoneCountry {
  iso: string;
  name: string;
  dialCode: string;
  lengths: [number, number];
  firstDigit?: RegExp;
  aliases?: string[];
}

export const PHONE_COUNTRIES: PhoneCountry[] = [
  { iso: 'IN', name: 'India', dialCode: '+91', lengths: [10, 10], firstDigit: /^[6-9]/ },
  { iso: 'US', name: 'United States', dialCode: '+1', lengths: [10, 10], aliases: ['usa', 'america'] },
  { iso: 'CA', name: 'Canada', dialCode: '+1', lengths: [10, 10] },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44', lengths: [10, 10], aliases: ['uk', 'britain', 'england'] },
  { iso: 'AE', name: 'UAE', dialCode: '+971', lengths: [9, 9], aliases: ['united arab emirates', 'dubai', 'abu dhabi'] },
  { iso: 'SA', name: 'Saudi Arabia', dialCode: '+966', lengths: [9, 9], aliases: ['ksa'] },
  { iso: 'QA', name: 'Qatar', dialCode: '+974', lengths: [8, 8] },
  { iso: 'KW', name: 'Kuwait', dialCode: '+965', lengths: [8, 8] },
  { iso: 'SG', name: 'Singapore', dialCode: '+65', lengths: [8, 8] },
  { iso: 'AU', name: 'Australia', dialCode: '+61', lengths: [9, 9] },
  { iso: 'DE', name: 'Germany', dialCode: '+49', lengths: [10, 11], aliases: ['deutschland'] },
  { iso: 'FR', name: 'France', dialCode: '+33', lengths: [9, 9] },
  { iso: 'PK', name: 'Pakistan', dialCode: '+92', lengths: [10, 10] },
  { iso: 'BD', name: 'Bangladesh', dialCode: '+880', lengths: [10, 10] },
  { iso: 'NP', name: 'Nepal', dialCode: '+977', lengths: [10, 10] },
  { iso: 'LK', name: 'Sri Lanka', dialCode: '+94', lengths: [9, 9] },
  { iso: 'MY', name: 'Malaysia', dialCode: '+60', lengths: [9, 10] },
  { iso: 'ID', name: 'Indonesia', dialCode: '+62', lengths: [9, 13] },
  { iso: 'PH', name: 'Philippines', dialCode: '+63', lengths: [10, 10] },
  { iso: 'JP', name: 'Japan', dialCode: '+81', lengths: [10, 11] },
  { iso: 'KR', name: 'South Korea', dialCode: '+82', lengths: [10, 11], aliases: ['korea'] },
  { iso: 'CN', name: 'China', dialCode: '+86', lengths: [11, 11] },
  { iso: 'BR', name: 'Brazil', dialCode: '+55', lengths: [10, 11] },
  { iso: 'MX', name: 'Mexico', dialCode: '+52', lengths: [10, 10] },
  { iso: 'ZA', name: 'South Africa', dialCode: '+27', lengths: [9, 9] },
  { iso: 'NG', name: 'Nigeria', dialCode: '+234', lengths: [10, 10] },
  { iso: 'KE', name: 'Kenya', dialCode: '+254', lengths: [9, 9] },
];

export function phoneCountryByIso(iso: string): PhoneCountry | undefined {
  return PHONE_COUNTRIES.find((c) => c.iso === iso.toUpperCase());
}

/** Filters and ranks supported phone countries by name, ISO, alias, or dial code. */
export function filterPhoneCountries(rawQuery: string): PhoneCountry[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return PHONE_COUNTRIES;

  const digitsQuery = query.replace(/\D/g, '');
  const isCodeLike = /^\+?\d+$/.test(query);

  const scored: Array<{ country: PhoneCountry; rank: number; order: number }> = [];

  PHONE_COUNTRIES.forEach((country, order) => {
    const nameLower = country.name.toLowerCase();
    const isoLower = country.iso.toLowerCase();
    const dialDigits = country.dialCode.slice(1);
    const aliases = country.aliases ?? [];

    let rank = Number.POSITIVE_INFINITY;

    if (
      country.dialCode === query ||
      (digitsQuery.length > 0 && isCodeLike && dialDigits === digitsQuery) ||
      isoLower === query ||
      nameLower === query ||
      aliases.includes(query)
    ) {
      rank = 0;
    } else if (
      country.dialCode.startsWith(query) ||
      (digitsQuery.length > 0 && isCodeLike && dialDigits.startsWith(digitsQuery)) ||
      nameLower.startsWith(query) ||
      aliases.some((alias) => alias.startsWith(query))
    ) {
      rank = 1;
    } else if (
      nameLower.includes(query) ||
      isoLower.includes(query) ||
      aliases.some((alias) => alias.includes(query)) ||
      country.dialCode.includes(query) ||
      (digitsQuery.length > 0 && dialDigits.includes(digitsQuery))
    ) {
      rank = 2;
    }

    if (Number.isFinite(rank)) {
      scored.push({ country, rank, order });
    }
  });

  scored.sort((a, b) => a.rank - b.rank || a.order - b.order);
  return scored.map((entry) => entry.country);
}

/** Guess the user's country from browser locale, defaulting to India. */
export function guessPhoneCountryIso(): string {
  try {
    const region = new URLSearchParams(window.location.search).get('country');
    if (region && phoneCountryByIso(region)) return region.toUpperCase();
    const locale = navigator.language || '';
    const parts = locale.split('-');
    const regionPart = parts.length > 1 ? parts[parts.length - 1].toUpperCase() : '';
    if (regionPart && phoneCountryByIso(regionPart)) return regionPart;
  } catch {
    // Fall through to the default below.
  }
  return 'IN';
}

/** Returns a user-facing error string, or null when the number is valid. */
export function validatePhoneNumber(countryIso: string, rawNumber: string): string | null {
  const rule = phoneCountryByIso(countryIso);
  if (!rule) return 'Select your country code.';
  let digits = rawNumber.replace(/\D/g, '');
  const dialDigits = rule.dialCode.replace('+', '');
  if (digits.startsWith(dialDigits) && digits.length > rule.lengths[1]) {
    digits = digits.slice(dialDigits.length);
  }
  if (digits.startsWith('0')) digits = digits.slice(1);
  const [min, max] = rule.lengths;
  if (digits.length < min || digits.length > max) {
    return `Enter a valid ${rule.name} phone number (${min === max ? min : `${min}–${max}`} digits).`;
  }
  if (rule.firstDigit && !rule.firstDigit.test(digits)) {
    return `Enter a valid ${rule.name} phone number.`;
  }
  return null;
}

export function toE164Phone(countryIso: string, rawNumber: string): string | undefined {
  const rule = phoneCountryByIso(countryIso);
  if (!rule || validatePhoneNumber(countryIso, rawNumber)) return undefined;
  let digits = rawNumber.replace(/\D/g, '');
  const dialDigits = rule.dialCode.replace('+', '');
  if (digits.startsWith(dialDigits) && digits.length > rule.lengths[1]) {
    digits = digits.slice(dialDigits.length);
  }
  if (digits.startsWith('0')) digits = digits.slice(1);
  return `${rule.dialCode}${digits}`;
}
