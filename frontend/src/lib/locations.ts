import citiesUrl from 'all-the-cities/cities.pbf?url';
import {decodeCities, type LocationSuggestion} from './locationsData';

/**
 * Offline location search. The compressed city dataset is fetched lazily the
 * first time the location field is used, decoded once, and kept in memory.
 * No API key, maps SDK, or network geocoder is involved.
 */
let loading: Promise<LocationSuggestion[]> | null = null;
let cities: LocationSuggestion[] = [];

async function loadCities(): Promise<LocationSuggestion[]> {
  const [{countries}, response] = await Promise.all([
    import('countries-list'),
    fetch(citiesUrl),
  ]);

  if (!response.ok) {
    throw new Error('Could not load the city list. Please try again.');
  }

  const names: Record<string, string> = {};
  for (const [code, data] of Object.entries(countries)) {
    names[code] = data.name;
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  return await decodeCities(bytes, names);
}

export function ensureLocations(): Promise<void> {
  if (!loading) {
    loading = loadCities()
      .then((loaded) => {
        cities = loaded;
        return loaded;
      })
      .catch((error: unknown) => {
        // Allow a retry if the one-off fetch failed.
        loading = null;
        throw error;
      });
  }
  return loading.then(() => undefined);
}

export function locationsReady(): boolean {
  return cities.length > 0;
}

/** City suggestions with prefix matches first and the most popular cities leading. */
export function searchLocations(query: string, limit = 8): LocationSuggestion[] {
  const term = query.trim().toLocaleLowerCase();
  if (term.length < 2) return [];

  const starts: LocationSuggestion[] = [];
  const contains: LocationSuggestion[] = [];

  for (const city of cities) {
    if (city.keywords.startsWith(term)) {
      starts.push(city);
      if (starts.length >= limit * 4) break;
    } else if (city.keywords.includes(term) && contains.length < limit * 2) {
      contains.push(city);
    }
  }

  return [...starts, ...contains].slice(0, limit);
}
