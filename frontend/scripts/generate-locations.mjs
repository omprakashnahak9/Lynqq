/**
 * Generates the offline location data shipped in `public/locations/`.
 *
 * Source: `countries-states-cities` (MIT), from the open
 * dr5hn/countries-states-cities-database dataset. The upstream city file is
 * 34 MB with many unused fields, so we keep only country, state and city names
 * and split cities into one small file per country for lazy loading.
 *
 *   npm run generate:locations
 */
import {mkdirSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';

const require = createRequire(import.meta.url);
const countries = require('countries-states-cities/dist/lib/countries.json');
const states = require('countries-states-cities/dist/lib/states.json');
const cities = require('countries-states-cities/dist/lib/cities.json');

const outputDir = join(process.cwd(), 'public', 'locations');
const citiesDir = join(outputDir, 'cities');
rmSync(outputDir, {recursive: true, force: true});
mkdirSync(citiesDir, {recursive: true});

const byCode = (a, b) => a.name.localeCompare(b.name);

const countryList = countries
  .map((country) => ({code: country.iso2, name: country.name}))
  .filter((country) => country.code)
  .sort(byCode);
writeFileSync(join(outputDir, 'countries.json'), JSON.stringify(countryList));

const stateList = states
  .map((state) => ({
    id: state.id,
    name: state.name,
    country: state.country_code,
    code: state.state_code || '',
  }))
  .filter((state) => state.country)
  .sort((a, b) => a.country.localeCompare(b.country) || byCode(a, b));
writeFileSync(join(outputDir, 'states.json'), JSON.stringify(stateList));

/** country code -> state code -> unique city names */
const grouped = new Map();
for (const city of cities) {
  const country = city.country_code;
  if (!country) continue;
  const state = city.state_code || '';
  const name = typeof city.name === 'string' ? city.name.trim() : '';
  if (!name) continue;

  if (!grouped.has(country)) grouped.set(country, new Map());
  const byState = grouped.get(country);
  if (!byState.has(state)) byState.set(state, new Set());
  byState.get(state).add(name);
}

let cityCount = 0;
for (const [country, byState] of grouped) {
  const output = {};
  for (const [state, names] of byState) {
    output[state] = [...names].sort((a, b) => a.localeCompare(b));
    cityCount += names.size;
  }
  writeFileSync(join(citiesDir, `${country}.json`), JSON.stringify(output));
}

const files = readdirSync(citiesDir).length;
const bytes = countryList.length + stateList.length;
console.log(
  `Generated ${countryList.length} countries, ${stateList.length} states, ` +
    `${cityCount} city entries in ${files} files (index bytes: ${bytes}).`,
);
