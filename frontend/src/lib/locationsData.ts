/** Minimal surface of `pbf` that the city decoder needs. */
interface PbfReader {
  pos: number;
  length: number;
  readSVarint(): number;
  readString(): string;
  readVarint(): number;
  skip(tag: number): void;
  readMessage<T>(read: (tag: number, value: T, pbf: PbfReader) => void, value: T): T;
}

type PbfCtor = new (buffer: Uint8Array) => PbfReader;

/** `pbf` v3 exposes a named `PbfReader`; older bundles expose a default. */
async function pbfConstructor(): Promise<PbfCtor> {
  const module = (await import('pbf')) as unknown as {
    PbfReader?: PbfCtor;
    default?: PbfCtor;
  };
  const Reader = module.PbfReader ?? module.default;
  if (!Reader) throw new Error('City data reader is unavailable.');
  return Reader;
}

/** A city choice as it is stored in `location`: "City, Country". */
export interface LocationSuggestion {
  label: string;
  city: string;
  country: string;
  countryCode: string;
  population: number;
  /** Name plus alternate spellings, used only for matching. */
  keywords: string;
}

interface RawCity {
  name: string;
  altName: string;
  country: string;
  population: number;
}

/**
 * Field numbers of the `all-the-cities` protobuf. Every field must be consumed
 * even when we do not use it, otherwise the stream desynchronises.
 */
function readCity(tag: number, city: RawCity, pbf: PbfReader): void {
  switch (tag) {
    case 1: // cityId
    case 10: // longitude delta
    case 11: // latitude delta
      pbf.readSVarint();
      break;
    case 2:
      city.name = pbf.readString();
      break;
    case 3:
      city.country = pbf.readString();
      break;
    case 4:
      city.altName = pbf.readString();
      break;
    case 5: // muni
    case 6: // muniSub
    case 7: // featureCode
    case 8: // adminCode
      pbf.readString();
      break;
    case 9:
      city.population = pbf.readVarint();
      break;
    default:
      pbf.skip(tag);
  }
}

/**
 * Decodes the compact city dataset into unique, human-readable choices.
 * Sorted by population so well-known cities appear first.
 */
export async function decodeCities(
  bytes: Uint8Array,
  countryNames: Record<string, string>,
): Promise<LocationSuggestion[]> {
  const Pbf = await pbfConstructor();
  const pbf = new Pbf(bytes);
  const suggestions: LocationSuggestion[] = [];
  const seen = new Set<string>();

  while (pbf.pos < pbf.length) {
    const raw = pbf.readMessage<RawCity>(readCity, {
      name: '',
      altName: '',
      country: '',
      population: 0,
    });

    const name = raw.name?.trim();
    const country = countryNames[raw.country];
    if (!name || name.length < 2 || name.length > 60 || !country) continue;

    const label = `${name}, ${country}`;
    if (seen.has(label)) continue;
    seen.add(label);

    suggestions.push({
      label,
      city: name,
      country,
      countryCode: raw.country,
      population: raw.population || 0,
      keywords: `${name} ${raw.altName ?? ''}`.trim().toLocaleLowerCase(),
    });
  }

  suggestions.sort(
    (a, b) => b.population - a.population || a.label.localeCompare(b.label),
  );
  return suggestions;
}
