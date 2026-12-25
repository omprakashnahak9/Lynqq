/**
 * Live country / state / city lookups from free public APIs (no API key):
 * - Countries: `country-list` dataset via jsDelivr CDN (11 KB, code + name)
 *   — RestCountries' free v3.1 API was deprecated to keyed access.
 * - States & cities: CountriesNow (`countriesnow.space/api/v0.1/countries/*`)
 *
 * Results are cached in-memory per page load, exactly like the previous
 * bundled-JSON approach — but the data is fetched fresh from the source
 * instead of shipping ~2.4 MB of static files in the bundle.
 */

export interface LocationCountry {
  code: string;
  name: string;
}

export interface LocationState {
  id: number;
  name: string;
  country: string;
  /** State name doubles as the cities-record key (see getCities). */
  code: string;
}

export type LocationCities = Record<string, string[]>;

const COUNTRIES_URL = 'https://cdn.jsdelivr.net/npm/country-list@2/data.json';
const COUNTRIES_NOW_BASE = 'https://countriesnow.space/api/v0.1/countries';
const FETCH_TIMEOUT_MS = 10_000;

let countriesCache: Promise<LocationCountry[]> | null = null;
const citiesCache = new Map<string, Promise<LocationCities>>();

interface CountryListEntry {
  code?: string;
  name?: string;
}

interface CountriesNowStatesResponse {
  error?: boolean;
  data?: { name?: string; states?: Array<{ name?: string }> };
}

interface CountriesNowCitiesResponse {
  error?: boolean;
  data?: Array<{ name?: string; cities?: string[] }> | string[];
}

interface CountriesNowStatesResponse {
  error?: boolean;
  data?: { name?: string; states?: Array<{ name?: string }> };
}

interface CountriesNowStateCitiesResponse {
  error?: boolean;
  data?: string[];
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error('Could not load location data. Please try again.');
  }
  return (await response.json()) as T;
}

export function getCountries(): Promise<LocationCountry[]> {
  countriesCache ??= fetchJson<CountryListEntry[]>(COUNTRIES_URL).then((rows) =>
    rows
      .filter((row) => row.code && row.name)
      .map((row) => ({
        code: row.code!,
        // Dataset writes e.g. "United Arab Emirates (the)" — strip suffix.
        name: row.name!.replace(/\s*\(the\)$/i, '').trim(),
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  return countriesCache;
}

async function getCountryName(code: string): Promise<string> {
  const countries = await getCountries();
  return countries.find((c) => c.code.toUpperCase() === code.toUpperCase())?.name ?? code;
}

export function getCities(countryCode: string): Promise<LocationCities> {
  const key = countryCode.toUpperCase();
  let cached = citiesCache.get(key);
  if (!cached) {
    cached = (async () => {
      const countryName = await getCountryName(key);
      const post = <T>(path: string, body: Record<string, string>) =>
        fetchJson<T>(`${COUNTRIES_NOW_BASE}${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });

      // Preferred: states first, then cities per state (grouped record).
      // CountriesNow's flat /cities list has no state grouping for many
      // countries (e.g. India), so it is only the fallback.
      try {
        const statesPayload = await post<CountriesNowStatesResponse>('/states', {
          country: countryName,
        });
        const stateNames = (statesPayload.data?.states ?? [])
          .map((s) => s.name)
          .filter((n): n is string => Boolean(n));
        if (stateNames.length > 0) {
          const perState = await Promise.all(
            stateNames.map(async (stateName) => {
              try {
                const res = await post<CountriesNowStateCitiesResponse>('/state/cities', {
                  country: countryName,
                  state: stateName,
                });
                return [stateName, res.data ?? []] as const;
              } catch {
                return [stateName, []] as const;
              }
            }),
          );
          return Object.fromEntries(perState);
        }
      } catch {
        // Fall through to the flat cities list below.
      }

      const payload = await post<CountriesNowCitiesResponse>('/cities', {
        country: countryName,
      });
      if (payload.error || !Array.isArray(payload.data)) {
        throw new Error('Could not load cities for this country.');
      }
      const record: LocationCities = {};
      if (payload.data.length > 0 && typeof payload.data[0] === 'string') {
        // Flat city list — one unnamed group; onboarding flattens it.
        record[''] = payload.data as string[];
      } else {
        for (const group of payload.data as Array<{ name?: string; cities?: string[] }>) {
          if (group.name && Array.isArray(group.cities)) {
            record[group.name] = group.cities;
          }
        }
      }
      return record;
    })();
    citiesCache.set(key, cached);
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
