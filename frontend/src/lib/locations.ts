/**
 * Offline country / state / city data generated from the MIT-licensed
 * `countries-states-cities` dataset. Files live in `public/locations` and are
 * fetched only when the location field is used. No maps SDK, API key, or
 * geocoding service is involved.
 */

export interface LocationCountry {
  code: string;
  name: string;
}

export interface LocationState {
  id: number;
  name: string;
  country: string;
  code: string;
}

export type LocationCities = Record<string, string[]>;

let countriesCache: Promise<LocationCountry[]> | null = null;
let statesCache: Promise<LocationState[]> | null = null;
const citiesCache = new Map<string, Promise<LocationCities>>();

async function loadJson<T>(path: string): Promise<T> {
  const base = import.meta.env.BASE_URL || '/';
  const response = await fetch(`${base}locations/${path}`);
  if (!response.ok) {
    throw new Error('Could not load location data. Please try again.');
  }
  return (await response.json()) as T;
}

export function getCountries(): Promise<LocationCountry[]> {
  countriesCache ??= loadJson<LocationCountry[]>('countries.json');
  return countriesCache;
}

export function getStates(): Promise<LocationState[]> {
  statesCache ??= loadJson<LocationState[]>('states.json');
  return statesCache;
}

export function getCities(countryCode: string): Promise<LocationCities> {
  let cached = citiesCache.get(countryCode);
  if (!cached) {
    cached = loadJson<LocationCities>(`cities/${countryCode}.json`);
    citiesCache.set(countryCode, cached);
  }
  return cached;
}

/** Flattens a country's city groups for countries without states. */
export function allCities(cities: LocationCities): string[] {
  return [...new Set(Object.values(cities).flat())].sort((a, b) =>
    a.localeCompare(b),
  );
}

/** Converts a country code (e.g. "US") into a regional-indicator flag emoji. */
export function getCountryFlag(code: string): string {
  const normalized = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalized)) return normalized;
  return normalized
    .split('')
    .map((char) => String.fromCodePoint(127397 + (char.charCodeAt(0) - 65)))
    .join('');
}
