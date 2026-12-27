/** The on-device maturity policy shared by Settings and the catalog. */
export type FamilyLevel = 'off' | 'little' | 'older' | 'teen'

export const familyLevelLabels: Record<FamilyLevel, string> = {
  off: 'Off',
  little: 'Little kids · 7+',
  older: 'Older kids · 10+',
  teen: 'Teens · 14+',
}

export const familyLevelDescriptions: Record<FamilyLevel, string> = {
  off: 'Every title can be shown.',
  little: 'Only G / U, TV-Y, TV-Y7, TV-G, FSK 6 and similar ratings.',
  older: 'Up to PG, TV-PG, 10 and similar ratings.',
  teen: 'Up to PG-13, TV-14, 12A, U/A 13+ and similar ratings. R, NC-17, TV-MA and 18+ stay hidden.',
}

export const familyLevels: FamilyLevel[] = ['off', 'little', 'older', 'teen']

/** Highest age allowed for each level. `null` disables the filter. */
export function familyMaxAge(level: FamilyLevel): number | null {
  if (level === 'little') return 7
  if (level === 'older') return 10
  if (level === 'teen') return 14
  return null
}

const certificationAges: Record<string, number> = {
  U: 0,
  UC: 0,
  G: 0,
  TP: 0,
  'TV-Y': 0,
  'TV-G': 0,
  'TV-Y7': 7,
  'TV-Y7-FV': 7,
  C: 0,
  P: 0,
  C8: 8,
  PG: 10,
  'TV-PG': 10,
  PG12: 12,
  UA: 13,
  'U/A': 13,
  'PG-13': 13,
  '14A': 14,
  'TV-14': 14,
  M: 15,
  'MA15+': 15,
  'MA 15+': 15,
  'R15+': 15,
  R: 17,
  '18A': 18,
  R18: 18,
  'R18+': 18,
  'R 18+': 18,
  'X18+': 18,
  A: 18,
  'NC-17': 18,
  'TV-MA': 18,
  S: 18,
}

const unratedLabels = new Set(['NR', 'NOT RATED', 'UNRATED', 'UR', 'NONE', 'CTC'])

/** Numeric age for a movie or TV certificate. */
export function certificationAge(value: unknown): number | null {
  const label = String(value ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ')
  if (!label || unratedLabels.has(label)) return null
  if (label in certificationAges) return certificationAges[label]!
  const match = /^(?:(?:U\/?A|FSK)\s*)?(0|6|7|9|10|12|13|14|15|16|17|18|21)(?:A|\+)?$/.exec(label)
  return match ? Number(match[1]) : null
}

/** Upper-bound US MPAA movie certificate used for TMDB family-safe discovery. */
export function familyUsMovieCeiling(level: FamilyLevel): string | null {
  if (level === 'little') return 'G'
  if (level === 'older') return 'PG'
  if (level === 'teen') return 'PG-13'
  return null
}

export function familyAllows(
  certification: string | null | undefined,
  level: FamilyLevel,
  blockUnrated: boolean,
): boolean {
  const maxAge = familyMaxAge(level)
  if (maxAge == null) return true
  const age = certificationAge(certification)
  if (age == null) return !blockUnrated
  if (age >= 18) return false
  return age <= maxAge
}

/** Rating systems offered in Settings. Certificates come from TMDB. */
export const familyRegions: [string, string][] = [
  ['US', 'United States'],
  ['IN', 'India'],
  ['GB', 'United Kingdom'],
  ['CA', 'Canada'],
  ['AU', 'Australia'],
  ['JP', 'Japan'],
  ['DE', 'Germany'],
  ['FR', 'France'],
]

export function familyRegionLabel(region: string) {
  return familyRegions.find(([code]) => code === region)?.[1] ?? region
}

/**
 * Local PIN digest. This only guards the on-device family switch; it is not
 * used as a password or sent anywhere.
 */
export function hashFamilyPin(pin: string) {
  let hash = 2166136261
  for (const character of `flux-family:${pin}`) {
    hash ^= character.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function verifyFamilyPin(pin: string, digest: string) {
  return Boolean(digest) && hashFamilyPin(pin) === digest
}
