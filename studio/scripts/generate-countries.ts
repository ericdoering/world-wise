
import {writeFileSync} from 'node:fs'
import {parse} from 'csv-parse/sync'

const DATA_URL =
  'https://raw.githubusercontent.com/mledoze/countries/master/countries.json'

const POPULATION_YEAR = new Date().getFullYear()

const POPULATION_SOURCE = 'UN World Population Prospects 2024'

const POPULATION_URL =
  'https://ourworldindata.org/grapher/un-population-projection-medium-variant.csv'

type SourceCountry = {
  name: {common: string}
  cca2?: string
  cca3?: string
  unMember?: boolean
  region?: string
  subregion?: string
  capital?: string[]
  currencies?: Record<string, {name: string; symbol?: string}>
  languages?: Record<string, string>
}

type PopulationRow = {
  Entity: string
  Code: string
  Year: string
  Population: string
  'Population (Projected)': string
}

// ─────────────────────────────────────────────
// KOSOVO FALLBACK
// ─────────────────────────────────────────────

const kosovo: SourceCountry = {
  name: {common: 'Kosovo'},
  cca2: 'XK',
  cca3: 'XKX',
  unMember: false,
  region: 'Europe',
  subregion: 'Southern Europe',
  capital: ['Pristina'],
  currencies: {
    EUR: {name: 'Euro', symbol: '€'},
  },
  languages: {
    sqi: 'Albanian',
    srp: 'Serbian',
  },
}

// ─────────────────────────────────────────────
// CONTINENT MAPPING
// ─────────────────────────────────────────────

function continentFor(country: SourceCountry): string {
  if (country.region === 'Americas') {
    return country.subregion === 'South America'
      ? 'south-america'
      : 'north-america'
  }

  const mapping: Record<string, string> = {
    Africa: 'africa',
    Asia: 'asia',
    Europe: 'europe',
    Oceania: 'oceania',
    Antarctic: 'antarctica',
    Antarctica: 'antarctica',
  }

  const continent = mapping[country.region ?? '']

  if (!continent) {
    throw new Error(
      `Unknown continent for ${country.name.common}`,
    )
  }

  return continent
}

// ─────────────────────────────────────────────
// SLUG GENERATION
// ─────────────────────────────────────────────

function makeSlug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

// ─────────────────────────────────────────────
// POPULATION DATA
// ─────────────────────────────────────────────

async function fetchPopulations(): Promise<Map<string, number>> {
  console.log(`Fetching population data for ${POPULATION_YEAR}...`)

  const response = await fetch(POPULATION_URL)

  if (!response.ok) {
    throw new Error(
      `Population fetch failed: ${response.status}`,
    )
  }

  const csv = await response.text()

  const rows = parse(csv, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
  }) as PopulationRow[]

  if (!rows.length) {
    throw new Error('Population dataset is empty')
  }

  const columns = Object.keys(rows[0])

  console.log('CSV columns:', columns)
  console.log(`Total CSV rows: ${rows.length}`)

  // Verify the actual columns provided by Our World in Data.
  if (
    !columns.includes('Population (Projected)') ||
    !columns.includes('Population')
  ) {
    throw new Error(
      `Unexpected population columns: ${columns.join(', ')}`,
    )
  }

  const populations = new Map<string, number>()

  // Handle countries with alternative names or country codes.
  const countryAliases: Record<string, string> = {
    Kosovo: 'XKX',
    Vatican: 'VAT',
    'Vatican City': 'VAT',
    'Holy See': 'VAT',
    Taiwan: 'TWN',
    'Taiwan (Province of China)': 'TWN',
    'China, Taiwan Province of China': 'TWN',
    Palestine: 'PSE',
    'State of Palestine': 'PSE',
    'Occupied Palestinian Territory': 'PSE',
  }

  for (const row of rows) {
    // Only use records from the requested year.
    if (Number(row.Year) !== POPULATION_YEAR) {
      continue
    }

    let code = row.Code?.trim().toUpperCase()

    // Normalize alternative country codes.
    if (code === 'OWID_KOS' || code === 'XK') {
      code = 'XKX'
    }

    // Normalize alternative country names.
    const alias = countryAliases[row.Entity?.trim()]

    if (alias) {
      code = alias
    }

    // Exclude continents, income groups, and other aggregates.
    if (!code || !/^[A-Z]{3}$/.test(code)) {
      continue
    }

    // Prefer projected population data.
    // Fall back to historical data for the same year.
    const projected = Number(row['Population (Projected)'])
    const historical = Number(row.Population)

    const population =
      Number.isFinite(projected) && projected > 0
        ? projected
        : historical

    if (Number.isFinite(population) && population > 0) {
      populations.set(code, Math.round(population))
    }
  }

  if (populations.size === 0) {
    throw new Error(
      `No population records found for ${POPULATION_YEAR}`,
    )
  }

  console.log(
    `Loaded ${populations.size} population records for ${POPULATION_YEAR}`,
  )

  // Debugging: verify important country matches.
  console.log('Population samples:')
  console.log('Afghanistan:', populations.get('AFG'))
  console.log('United States:', populations.get('USA'))
  console.log('India:', populations.get('IND'))
  console.log('China:', populations.get('CHN'))
  console.log('Taiwan:', populations.get('TWN'))
  console.log('Kosovo:', populations.get('XKX'))
  console.log('Vatican:', populations.get('VAT'))
  console.log('Palestine:', populations.get('PSE'))

  return populations
}

// ─────────────────────────────────────────────
// GENERATE COUNTRY DOCUMENTS
// ─────────────────────────────────────────────

async function main() {
  console.log('Fetching country data...')

  const response = await fetch(DATA_URL)

  if (!response.ok) {
    throw new Error(
      `Country fetch failed: ${response.status}`,
    )
  }

  const source = (await response.json()) as SourceCountry[]

  const populations = await fetchPopulations()

  // Include 193 UN members plus:
  // Vatican City, Palestine, Taiwan, and Kosovo.
  const selected = source.filter(
    (country) =>
      country.unMember === true ||
      ['VAT', 'PSE', 'TWN', 'XKX'].includes(country.cca3 ?? ''),
  )

  if (!selected.some((country) => country.cca3 === 'XKX')) {
    selected.push(kosovo)
  }

  if (selected.length !== 197) {
    throw new Error(
      `Expected 197 countries, found ${selected.length}. Review source membership.`,
    )
  }

  console.log(`Selected ${selected.length} countries`)

  // Check that all countries have population data
  // before generating any documents.
  const missingPopulations = selected.filter(
    (country) => !populations.has(country.cca3 ?? ''),
  )

  if (missingPopulations.length > 0) {
    throw new Error(
      `Missing populations for ${missingPopulations.length} countries:\n${missingPopulations
        .map(
          (country) =>
            `${country.name.common} (${country.cca3})`,
        )
        .join('\n')}`,
    )
  }

  const documents = selected.map((country) => {
    const name = country.name.common
    const slug = makeSlug(name)
    const code = country.cca3

    if (!code) {
      throw new Error(`Missing country code: ${name}`)
    }

    // ─────────────────────────────────────────
    // POPULATION
    // ─────────────────────────────────────────

    const population = populations.get(code)

    if (population === undefined) {
      throw new Error(
        `Missing population for ${name} (${code})`,
      )
    }

    // ─────────────────────────────────────────
    // CURRENCY
    // ─────────────────────────────────────────

    const currencyEntry = Object.entries(
      country.currencies ?? {},
    )[0]

    const currency = currencyEntry
      ? {
          _type: 'object',
          name: currencyEntry[1].name,
          code: currencyEntry[0],
          symbol: currencyEntry[1].symbol ?? '',
        }
      : undefined

    // ─────────────────────────────────────────
    // CAPITAL
    // ─────────────────────────────────────────

    const capital =
      country.capital?.[0] ??
      (code === 'NRU' ? 'Yaren' : undefined)

    if (!capital) {
      throw new Error(`Missing capital: ${name}`)
    }

    // ─────────────────────────────────────────
    // FLAG IMAGE
    // ─────────────────────────────────────────

    const flagImage = country.cca2
      ? {
          _type: 'image',
          _sanityAsset:
            `image@https://flagcdn.com/w320/${country.cca2.toLowerCase()}.png`,
        }
      : undefined

    // ─────────────────────────────────────────
    // SANITY DOCUMENT
    // ─────────────────────────────────────────

    return {
      _id: `country-${code.toLowerCase()}`,
      _type: 'country',

      name,

      slug: {
        _type: 'slug',
        current: slug,
      },

      continent: continentFor(country),
      region: country.subregion ?? '',
      capital,

      population,
      populationYear: POPULATION_YEAR,
      populationSource: POPULATION_SOURCE,

      officialLanguages: Object.values(
        country.languages ?? {},
      ),

      ...(currency ? {currency} : {}),
      ...(flagImage ? {flagImage} : {}),
    }
  })

  // ─────────────────────────────────────────────
  // VALIDATION
  // ─────────────────────────────────────────────

  const slugs = documents.map((doc) => doc.slug.current)

  if (new Set(slugs).size !== documents.length) {
    throw new Error('Duplicate slugs found')
  }

  const ids = documents.map((doc) => doc._id)

  if (new Set(ids).size !== documents.length) {
    throw new Error('Duplicate document IDs found')
  }

  const validPopulations = documents.filter(
    (doc) =>
      Number.isSafeInteger(doc.population) &&
      doc.population > 0,
  )

  if (validPopulations.length !== documents.length) {
    throw new Error(
      'One or more countries have invalid population values',
    )
  }

  // ─────────────────────────────────────────────
  // WRITE NDJSON FILE
  // ─────────────────────────────────────────────

  writeFileSync(
    'countries.ndjson',
    documents.map((doc) => JSON.stringify(doc)).join('\n') + '\n',
    'utf8',
  )

  console.log('')
  console.log('----------------------------------------')
  console.log('Country generation successful!')
  console.log(`Generated documents: ${documents.length}`)
  console.log(`Valid populations: ${validPopulations.length}`)
  console.log(`Population year: ${POPULATION_YEAR}`)
  console.log(`Population source: ${POPULATION_SOURCE}`)
  console.log('Output file: countries.ndjson')
  console.log('----------------------------------------')
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
