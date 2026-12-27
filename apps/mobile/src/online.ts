import { chooseMatch, entryYear, exactTitle, type ParsedMediaName } from '@flux/media-core'
/**
 * Live TMDB catalog for online mode. The mobile app bundles the same public
 * read token; no Flux server is involved.
 */
import {
  getTitle,
  isStoredTitle,
  registerOnlineTitle,
  type Episode,
  type SeasonInfo,
  type Title,
} from '@/data/catalog'
import { readJson, writeJson, writeText } from '@/storage'
import { clearPersistedQueries, queryClient, queryKeys } from '@/query'
import { familyUsMovieCeiling, type FamilyLevel } from '@/family'
import { FluxLibrary } from 'app-fluxlibrary'

const BASE = 'https://api.themoviedb.org/3'

/** TMDB copy sometimes carries bidi marks or a BOM that Archivo cannot draw. */
function cleanText(value?: string | null) {
  return (value ?? '')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, '')
    .trim()
}
let metadataLanguage = 'en-US'
let metadataRegion = 'US'
let certificationRegion = 'US'

/** Applies the Settings → Metadata and Kids & family region choices to TMDB requests. */
export function setMetadataPreferences(language: string, region: string, familyRegion?: string) {
  metadataLanguage = language || 'en-US'
  metadataRegion = region || 'US'
  certificationRegion = familyRegion || metadataRegion
}

export function getMetadataPreferences() {
  return { language: metadataLanguage, region: metadataRegion, certificationRegion }
}

const TOKEN =
  'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiJmNmY4NDVmNGMwNTEyODliODA2Y2U1ZmQ1NDM0YWFjMSIsIm5iZiI6MTY4MDcxMTAwNS43NDIsInN1YiI6IjY0MmQ5ZDVkNTgzNjFiMDBiNGMwMGE0NyIsInNjb3BlcyI6WyJhcGlfcmVhZCJdLCJ2ZXJzaW9uIjoxfQ._OusvvlgAPpHSAbL0UUk-cub5ZIEkRl0lETaseNawaY'
const CACHE_MS = 10 * 60_000

type CacheEntry = { at: number; value: unknown }
const cache = new Map<string, CacheEntry>()
const DETAIL_CACHE_KEY = 'flux.tmdb-details.v1'
const DETAIL_CACHE_MAX_LENGTH = 2 * 1024 * 1024
let savedMetadata: Record<string, CacheEntry> | undefined
let cacheGeneration = 0
let network: FluxLibrary | undefined
let metadataWrite: ReturnType<typeof setTimeout> | undefined

function metadataCache() {
  return (savedMetadata ??= readJson<Record<string, CacheEntry>>(
    DETAIL_CACHE_KEY,
    {},
    DETAIL_CACHE_MAX_LENGTH,
  ))
}

function rememberMetadata(path: string, entry: CacheEntry) {
  const latest = metadataCache()
  delete latest[path]
  latest[path] = entry
  const keys = Object.keys(latest)
  for (const key of keys.slice(0, Math.max(0, keys.length - 96))) delete latest[key]
  if (metadataWrite === undefined) {
    metadataWrite = setTimeout(() => {
      metadataWrite = undefined
      const retained: string[] = []
      let length = 2
      for (const key of Object.keys(latest).reverse()) {
        const property = `${JSON.stringify(key)}:${JSON.stringify(latest[key])}`
        if (length + property.length + 1 > DETAIL_CACHE_MAX_LENGTH) {
          delete latest[key]
          continue
        }
        retained.push(property)
        length += property.length + 1
      }
      writeText(DETAIL_CACHE_KEY, `{${retained.reverse().join(',')}}`)
    }, 350)
  }
}

const inFlight = new Map<string, Promise<unknown>>()

/** Clears TMDB responses cached in memory; saved library records stay put. */
export function clearOnlineCache() {
  cache.clear()
  cacheGeneration += 1
  clearTimeout(metadataWrite)
  metadataWrite = undefined
  savedMetadata = {}
  writeJson(DETAIL_CACHE_KEY, savedMetadata)
  inFlight.clear()
  legacyHome = null
  writeJson(HOME_CACHE_KEY, null)
  clearPersistedQueries(['online'])
  clearPersistedQueries(['person'])
}

/** Round-trips a small TMDB request so Settings can verify connectivity. */
export async function testTmdbConnection() {
  await get('/configuration')
}

function get<T>(path: string, persist = false, signal?: AbortSignal, force = false): Promise<T> {
  if (signal) return requestTmdb<T>(path, persist, 1, signal, force)
  if (!force) {
    const pending = inFlight.get(path)
    if (pending) return pending as Promise<T>
  }
  const request = requestTmdb<T>(path, persist, 1, undefined, force).finally(() => {
    if (inFlight.get(path) === request) inFlight.delete(path)
  })
  inFlight.set(path, request)
  return request
}

async function requestTmdb<T>(
  path: string,
  persist: boolean,
  attempts = 1,
  signal?: AbortSignal,
  force = false,
): Promise<T> {
  if (signal?.aborted) throw new Error('Request cancelled.')
  const saved = persist ? metadataCache()[path] : undefined
  const cached = cache.get(path) ?? saved
  if (!force && cached && Date.now() - cached.at < (saved ? 24 * 60 * 60_000 : CACHE_MS))
    return cached.value as T
  if (persist && !(network ??= new FluxLibrary()).isOnline()) {
    if (cached) return cached.value as T
    throw new Error('TMDB is unavailable offline.')
  }
  const generation = cacheGeneration
  let lastError: unknown = null
  for (let attempt = 0; attempt <= attempts; attempt += 1) {
    if (attempt)
      await new Promise<void>((resolve) => setTimeout(() => resolve(), 300 * 2 ** (attempt - 1)))
    if (signal?.aborted) throw new Error('Request cancelled.')
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    const timer = setTimeout(() => controller.abort(), 5000)
    try {
      const response = await fetch(`${BASE}${path}`, {
        headers: { accept: 'application/json', authorization: `Bearer ${TOKEN}` },
        signal: controller.signal,
      })
      if (!response.ok) {
        lastError = new Error(`TMDB returned ${response.status}.`)
        if (response.status >= 500 && attempt < attempts) continue
        throw lastError
      }
      const value = (await response.json()) as T
      if (signal?.aborted) throw new Error('Request cancelled.')
      if (generation !== cacheGeneration) return value
      const entry = { at: Date.now(), value }
      if (persist) rememberMetadata(path, entry)
      cache.set(path, entry)
      if (cache.size > 64) {
        const oldest = cache.keys().next().value
        if (oldest) cache.delete(oldest)
      }
      return value
    } catch (error) {
      lastError = error
      if (attempt >= attempts) break
    } finally {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
    }
  }
  if (signal?.aborted) throw new Error('Request cancelled.')
  if (saved) return saved.value as T
  throw lastError instanceof Error ? lastError : new Error('TMDB is unreachable.')
}

type TmdbMedia = {
  belongs_to_collection?: { id: number; name: string } | null
  id: number
  media_type?: string
  title?: string
  name?: string
  original_title?: string
  original_name?: string
  release_date?: string
  first_air_date?: string
  next_episode_to_air?: {
    season_number: number
    episode_number: number
    name: string
    air_date: string
  }
  poster_path?: string | null
  backdrop_path?: string | null
  overview?: string
  tagline?: string | null
  vote_average?: number
  genre_ids?: number[]
  genres?: { id: number; name: string }[]
  adult?: boolean
  runtime?: number
  episode_run_time?: number[]
  origin_country?: string[]
  seasons?: { season_number: number; episode_count: number; air_date?: string | null }[]
  credits?: {
    cast?: { id?: number; name: string; character?: string; profile_path?: string | null }[]
    crew?: { id?: number; name: string; job?: string }[]
  }
  created_by?: { name: string }[]
  images?: {
    logos?: { file_path: string; iso_639_1?: string | null }[]
    backdrops?: { file_path: string }[]
    posters?: { file_path: string }[]
  }
  videos?: { results?: { key?: string; site?: string; type?: string; official?: boolean }[] }
  release_dates?: { results?: { iso_3166_1: string; release_dates: { certification: string }[] }[] }
  content_ratings?: { results?: { iso_3166_1: string; rating: string }[] }
}

function yearOf(date: string | undefined) {
  const year = Number(String(date ?? '').slice(0, 4))
  return Number.isFinite(year) && year > 1800 ? year : null
}

export function onlineId(kind: 'movie' | 'tv', tmdbId: number) {
  return `online-${kind}-${tmdbId}`
}

export function parseOnlineId(id: string): { kind: 'movie' | 'tv'; tmdbId: number } | null {
  const match = /^online-(movie|tv)-(\d+)$/.exec(id)
  if (!match) return null
  const tmdbId = Number(match[2])
  return Number.isSafeInteger(tmdbId) && tmdbId > 0
    ? { kind: match[1] as 'movie' | 'tv', tmdbId }
    : null
}

function mapMedia(media: TmdbMedia, fallback: 'movie' | 'tv'): Title | null {
  const title = toTitle(media, fallback)
  if (!title) return null
  const existing = getTitle(title.id)
  return registerOnlineTitle({
    ...existing,
    ...title,
    tmdbCollection: existing?.tmdbCollection ?? title.tmdbCollection,
    certification: existing?.certification || title.certification,
    runtime: existing?.runtime || title.runtime,
    genres: existing?.genres.length ? existing.genres : title.genres,
    cast: existing?.cast.length ? existing.cast : title.cast,
    castArtwork: existing?.castArtwork ?? title.castArtwork,
    director: existing?.director || title.director,
    country: existing?.country || title.country,
    seasons: existing?.seasons ?? title.seasons,
    logoPath: existing?.logoPath ?? title.logoPath,
    tagline: existing?.tagline ?? title.tagline,
    onlineDetailsLoaded: existing?.onlineDetailsLoaded,
    onlineEpisodes: existing?.onlineEpisodes,
    onlineSeasonsLoaded: existing?.onlineSeasonsLoaded,
  })
}

function toTitle(media: TmdbMedia, fallback: 'movie' | 'tv'): Title | null {
  const kind = media.media_type === 'tv' || fallback === 'tv' ? 'series' : 'movie'
  const date = media.release_date ?? media.first_air_date
  const name = media.title || media.name || media.original_title || media.original_name
  if (!name) return null
  const title: Title = {
    id: onlineId(kind === 'series' ? 'tv' : 'movie', media.id),
    tmdbId: media.id,
    kind,
    name,
    year: yearOf(date) ?? 0,
    rating: typeof media.vote_average === 'number' ? Math.round(media.vote_average * 10) / 10 : 0,
    certification: '',
    runtime: 0,
    genres: media.genres?.map((genre) => genre.name) ?? [],
    overview: cleanText(media.overview),
    posterPath: media.poster_path ?? '',
    director: media.created_by?.map((person) => person.name).join(', ') ?? '',
    cast: media.credits?.cast?.slice(0, 12).map((person) => person.name) ?? [],
    country: media.origin_country?.[0] ?? '',
    addedAt: Date.now(),
    collectionIds: [],
    tmdbCollection: media.belongs_to_collection,
    source: 'online',
    backdropPath: media.backdrop_path ?? undefined,
    releaseDate: date ?? undefined,
  }
  return title
}

function isListable(media: TmdbMedia) {
  if (media.media_type === 'person' || media.adult === true) return false
  const date = media.release_date ?? media.first_air_date
  if (!date) return true
  const today = new Date()
  const key = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  return date <= key
}

function listTitles(body: { results?: TmdbMedia[] }, fallback: 'movie' | 'tv') {
  return (body.results ?? [])
    .filter(isListable)
    .map((media) => mapMedia(media, fallback))
    .filter((title): title is Title => Boolean(title))
}

function interleave<T>(lists: T[][], limit = 20): T[] {
  const merged: T[] = []
  const longest = Math.max(0, ...lists.map((list) => list.length))
  for (let index = 0; index < longest && merged.length < limit; index += 1) {
    for (const list of lists) {
      const item = list[index]
      if (item != null && merged.length < limit) merged.push(item)
    }
  }
  return merged
}

export type OnlineHomeRow = { key: string; title: string; items: Title[] }

export type OnlineHome = { rows: OnlineHomeRow[]; featured: Title[] }
const HOME_CACHE_KEY = 'flux.online-home.v1'
const HOME_SHELVES = [
  { key: 'trending-day', title: 'Trending today', lists: [['/trending/all/day', 'movie']] },
  {
    key: 'popular',
    title: 'Popular',
    lists: [
      ['/movie/popular', 'movie'],
      ['/tv/popular', 'tv'],
    ],
  },
  {
    key: 'top-rated',
    title: 'Top rated',
    lists: [
      ['/movie/top_rated', 'movie'],
      ['/tv/top_rated', 'tv'],
    ],
  },
  { key: 'airing-now', title: 'Airing now', lists: [['/tv/on_the_air', 'tv']] },
] as const
let legacyHome: OnlineHome | null | undefined

export function cachedOnlineHome(
  language = metadataLanguage,
  region = metadataRegion,
): OnlineHome | null {
  const current = queryClient.getQueryData<OnlineHome>(queryKeys.onlineHome(language, region))
  if (current) return current
  if (language !== 'en-US' || region !== 'US') return null
  if (legacyHome === undefined) {
    const saved = readJson<Partial<OnlineHome> | null>(HOME_CACHE_KEY, null, 512 * 1024)
    // The old snapshot had no locale key, so its ratings cannot be reused.
    const readTitles = (items: unknown) =>
      Array.isArray(items)
        ? items
            .filter(isStoredTitle)
            .map((title) => ({ ...title, certification: '', onlineDetailsLoaded: false }))
        : []
    const rows = (Array.isArray(saved?.rows) ? saved.rows : [])
      .filter((row) => row && typeof row.key === 'string' && typeof row.title === 'string')
      .map((row) => ({ ...row, items: readTitles(row.items) }))
      .filter((row) => row.items.length)
    const featured = readTitles(saved?.featured)
    legacyHome = rows.length || featured.length ? { rows, featured } : null
    for (const title of [...featured, ...rows.flatMap((row) => row.items)]) {
      if (!getTitle(title.id)) registerOnlineTitle(title)
    }
  }
  return legacyHome
}

type TmdbCertEntry = {
  iso_3166_1: string
  rating?: string
  release_dates?: { certification: string }[]
}

function pickCertification(
  results: TmdbCertEntry[] | undefined,
  kind: 'movie' | 'tv',
  region: string,
): string {
  if (!results?.length) return ''
  const read = (entry: TmdbCertEntry) => {
    if (kind === 'tv') return entry.rating?.trim() || ''
    return (
      entry.release_dates?.find((date) => date.certification?.trim())?.certification.trim() || ''
    )
  }
  const preferred = region.trim().toUpperCase()
  for (const country of [preferred, 'US']) {
    if (!country) continue
    const match = results.find((entry) => entry.iso_3166_1.toUpperCase() === country && read(entry))
    if (match) return read(match)
  }
  const fallback = results.find((entry) => read(entry))
  return fallback ? read(fallback) : ''
}

export async function fetchOnlineTrending(
  force = false,
  familyLevel: FamilyLevel = 'off',
): Promise<Title[]> {
  const { language, certificationRegion: certRegion } = getMetadataPreferences()
  const ceiling = familyUsMovieCeiling(familyLevel)
  if (ceiling) {
    const body = await get<{ results?: TmdbMedia[] }>(
      `/discover/movie?language=${encodeURIComponent(language)}&include_adult=false&sort_by=popularity.desc&vote_count.gte=50&certification_country=US&certification.lte=${encodeURIComponent(ceiling)}`,
      false,
      undefined,
      force,
    )
    const items = listTitles(body, 'movie').slice(0, 20)
    // Hydrate exact regional certificates so family filtering uses real ratings.
    const hydrated = await Promise.all(
      items.map(async (item) => {
        if (item.certification) return item
        const cert = await fetchTmdbCertification('movie', item.tmdbId, certRegion).catch(() => '')
        if (!cert) return item
        const next = { ...item, certification: cert }
        registerOnlineTitle(next)
        return next
      }),
    )
    return hydrated
  }
  const body = await get<{ results?: TmdbMedia[] }>(
    `/trending/all/day?language=${language}`,
    false,
    undefined,
    force,
  )
  return listTitles(body, 'movie')
}

export async function fetchTmdbCertification(
  kind: 'movie' | 'tv',
  tmdbId: number,
  region = certificationRegion,
): Promise<string> {
  if (!tmdbId) return ''
  const path = kind === 'tv' ? `/tv/${tmdbId}/content_ratings` : `/movie/${tmdbId}/release_dates`
  const body = await get<{ results?: TmdbCertEntry[] }>(path, true)
  return pickCertification(body.results, kind, region)
}

export async function fetchOnlineHome(
  language: string,
  region: string,
  signal?: AbortSignal,
): Promise<OnlineHome> {
  const generation = cacheGeneration
  const queryKey = queryKeys.onlineHome(language, region)
  const saved = cachedOnlineHome(language, region)
  const rows = new Map(saved?.rows.map((row) => [row.key, row]))
  let featured = saved?.featured ?? []
  let successes = 0

  const current = () =>
    !signal?.aborted &&
    generation === cacheGeneration &&
    language === metadataLanguage &&
    region === metadataRegion
  const snapshot = (): OnlineHome => ({
    rows: HOME_SHELVES.flatMap(({ key }) => {
      const row = rows.get(key)
      return row ? [row] : []
    }),
    featured,
  })

  // Only catalog rows belong to Home's loading path. HeroCarousel owns the
  // active and upcoming slide's detail and artwork requests.
  await Promise.allSettled(
    HOME_SHELVES.flatMap((shelf) => {
      const results: (Title[] | undefined)[] = []
      const previous = rows.get(shelf.key)?.items ?? []
      return shelf.lists.map(async ([path, kind], index) => {
        const body = await get<{ results?: TmdbMedia[] }>(
          `${path}?language=${encodeURIComponent(language)}`,
          false,
          signal,
          true,
        )
        if (!current()) return
        if (!Array.isArray(body.results)) throw new Error('Invalid TMDB catalog response.')
        results[index] = body.results.filter(isListable).flatMap((item) => {
          const title = toTitle(item, kind)
          if (!title) return []
          const detail = queryClient.getQueryData<Title>(
            queryKeys.onlineTitle(title.id, language, region),
          )
          const scoped = detail ?? title
          if (detail || !getTitle(scoped.id)) registerOnlineTitle(scoped)
          return [scoped]
        })
        successes += 1
        // Use the previous counterpart while one half of a mixed shelf is
        // pending or unavailable, without retaining items from successful lists.
        const items = interleave(
          shelf.lists.map(
            ([, listKind], listIndex) =>
              results[listIndex] ??
              previous.filter((item) => item.kind === (listKind === 'tv' ? 'series' : 'movie')),
          ),
        )
        if (items.length) rows.set(shelf.key, { key: shelf.key, title: shelf.title, items })
        else rows.delete(shelf.key)
        if (shelf.key === 'trending-day') featured = items.slice(0, 5)
        queryClient.setQueryData(queryKey, snapshot())
      })
    }),
  )

  if (!current()) throw new Error('Request cancelled.')
  if (!successes) throw new Error('TMDB is unreachable.')
  return snapshot()
}

export async function searchOnline(
  query: string,
  kind?: 'movie' | 'tv',
  signal?: AbortSignal,
  familyLevel: FamilyLevel = 'off',
): Promise<Title[]> {
  const trimmed = query.trim()
  if (!trimmed) return []
  const path =
    kind === 'movie'
      ? `/search/movie?query=${encodeURIComponent(trimmed)}&include_adult=false&language=${metadataLanguage}&page=1`
      : kind === 'tv'
        ? `/search/tv?query=${encodeURIComponent(trimmed)}&include_adult=false&language=${metadataLanguage}&page=1`
        : `/search/multi?query=${encodeURIComponent(trimmed)}&include_adult=false&language=${metadataLanguage}&page=1`
  const body = await get<{ results?: TmdbMedia[] }>(path, false, signal)
  const items = (body.results ?? [])
    .filter((media) => (kind ? true : media.media_type === 'movie' || media.media_type === 'tv'))
    .filter(isListable)
    .map((media) => mapMedia(media, kind ?? (media.media_type === 'tv' ? 'tv' : 'movie')))
    .filter((title): title is Title => Boolean(title))
    .filter((title) => Boolean(title.posterPath || title.backdropPath))
  if (familyLevel === 'off' || !items.length) return items
  const certRegion = certificationRegion
  const head = await Promise.all(
    items.slice(0, 12).map(async (item) => {
      if (item.certification) return item
      const cert = await fetchTmdbCertification(
        item.kind === 'series' ? 'tv' : 'movie',
        item.tmdbId,
        certRegion,
      ).catch(() => '')
      if (!cert) return item
      const next = { ...item, certification: cert }
      registerOnlineTitle(next)
      return next
    }),
  )
  return head
}

export async function findLocalTmdbMatch(kind: 'movie' | 'tv', parsed: ParsedMediaName) {
  let id = parsed.explicitId
  if (!id && parsed.title) {
    const params = new URLSearchParams({
      query: parsed.title,
      include_adult: 'false',
      language: metadataLanguage,
    })
    if (parsed.year) params.set(kind === 'tv' ? 'first_air_date_year' : 'year', String(parsed.year))
    const body = await get<{ results?: TmdbMedia[] }>(`/search/${kind}?${params}`)
    id = chooseMatch(
      parsed.year,
      (body.results ?? [])
        .filter((entry) => !entry.adult)
        .map((entry) => ({
          id: entry.id,
          year: entryYear(entry),
          exact: exactTitle(parsed.title, entry),
        })),
    )
  }
  return id ? loadOnlineTitle(onlineId(kind, id)) : null
}

export async function tmdbImdbId(kind: 'movie' | 'tv', id: number) {
  return (await get<{ imdb_id?: string }>(`/${kind}/${id}/external_ids`)).imdb_id
}

// The appended title response only contains images matching the user's language.
// Request the full collection only on Details, keeping carousel prefetches small.
export async function loadOnlineArtwork(id: string) {
  const identity = parseOnlineId(id)
  if (!identity) return null
  const images = await get<NonNullable<TmdbMedia['images']>>(
    `/${identity.kind}/${identity.tmdbId}/images`,
  )
  return {
    posters: (images.posters ?? []).map((image) => image.file_path),
    backdrops: (images.backdrops ?? []).map((image) => image.file_path),
  }
}

/** Fill a list title with full detail, artwork and TV seasons. */
export async function loadOnlineTitle(id: string, force = false): Promise<Title | null> {
  const identity = parseOnlineId(id)
  const existing = getTitle(id)
  if (!identity || (existing && existing.source !== 'online')) return existing ?? null
  const { language, region, certificationRegion: certRegion } = getMetadataPreferences()
  const generation = cacheGeneration
  const detail = await get<TmdbMedia>(
    `/${identity.kind}/${identity.tmdbId}?append_to_response=images,credits,videos,${identity.kind === 'tv' ? 'content_ratings' : 'release_dates'}&language=${language}&include_image_language=${language.split('-')[0]},null`,
    true,
    undefined,
    force,
  )
  const mapped = toTitle({ ...detail, media_type: identity.kind }, identity.kind)
  if (!mapped) return existing ?? null
  const logo =
    detail.images?.logos?.find((entry) => entry.iso_639_1 === 'en') ?? detail.images?.logos?.[0]
  const trailers = (detail.videos?.results ?? []).filter(
    (video) =>
      video.site === 'YouTube' && video.type === 'Trailer' && /^[\w-]{11}$/.test(video.key ?? ''),
  )
  const trailer = trailers.find((video) => video.official) ?? trailers[0]
  const backdrops = [...new Set(detail.images?.backdrops?.map((image) => image.file_path))].filter(
    (path) => path && path !== detail.backdrop_path,
  )
  const seasons: SeasonInfo[] =
    identity.kind === 'tv'
      ? (detail.seasons ?? [])
          .filter((season) => season.season_number > 0)
          .map((season) => ({
            number: season.season_number,
            episodes: season.episode_count,
            year: yearOf(season.air_date ?? undefined) ?? mapped.year,
          }))
      : []
  const next = detail.next_episode_to_air
  const certifications =
    identity.kind === 'tv' ? detail.content_ratings?.results : detail.release_dates?.results
  const certification = pickCertification(certifications, identity.kind, certRegion)
  const latest = getTitle(id)
  const updated: Title = {
    ...latest,
    ...mapped,
    certification: certification || mapped.certification,
    runtime: detail.runtime ?? detail.episode_run_time?.[0] ?? mapped.runtime,
    tmdbCollection: detail.belongs_to_collection ?? null,
    genres: detail.genres?.map((genre) => genre.name) ?? mapped.genres,
    tagline: detail.tagline?.trim() || latest?.tagline || existing?.tagline,
    cast: detail.credits?.cast?.slice(0, 16).map((person) => person.name) ?? mapped.cast,
    castArtwork: detail.credits?.cast?.slice(0, 16).map((person) => ({
      id: person.id,
      name: person.name,
      character: person.character ?? '',
      profile: person.profile_path ?? null,
    })),
    nextEpisode:
      next?.air_date && next.season_number > 0
        ? {
            season: next.season_number,
            episode: next.episode_number,
            name: next.name,
            date: next.air_date,
          }
        : undefined,
    director:
      identity.kind === 'movie'
        ? (detail.credits?.crew?.find((person) => person.job === 'Director')?.name ??
          mapped.director)
        : detail.created_by?.map((person) => person.name).join(', ') || mapped.director,
    country: detail.origin_country?.[0] ?? mapped.country,
    seasons: seasons.length ? seasons : (latest?.seasons ?? existing?.seasons),
    logoPath: logo?.file_path,
    trailer: trailer?.key,
    backdropGallery: backdrops.slice(0, 3),
    backdropPath: detail.backdrop_path ?? mapped.backdropPath,
    onlineDetailsLoaded: true,
    onlineEpisodes: latest?.onlineEpisodes,
    onlineSeasonsLoaded: latest?.onlineSeasonsLoaded,
  }
  if (generation !== cacheGeneration) return updated
  if (language === metadataLanguage && region === metadataRegion) registerOnlineTitle(updated)
  queryClient.setQueryData(queryKeys.onlineTitle(id, language, region), updated)
  return updated
}

export type OnlineCollection = {
  id: number
  name: string
  overview: string
  parts: Title[]
}

export async function fetchOnlineCollection(
  collectionId: number,
  force = false,
): Promise<OnlineCollection> {
  const body = await get<{
    id?: number
    name?: string
    overview?: string
    parts?: TmdbMedia[]
  }>(`/collection/${collectionId}?language=${metadataLanguage}`, true, undefined, force)
  const seen = new Set<number>()
  const parts: Title[] = []
  for (const media of body.parts ?? []) {
    if (!media.id || media.adult === true || seen.has(media.id)) continue
    seen.add(media.id)
    const mapped = mapMedia(media, 'movie')
    if (mapped) parts.push(mapped)
  }
  parts.sort((a, b) => {
    const aKey = a.releaseDate ?? (a.year ? `${a.year}-99-99` : '9999-99-99')
    const bKey = b.releaseDate ?? (b.year ? `${b.year}-99-99` : '9999-99-99')
    return aKey.localeCompare(bKey)
  })
  return {
    id: body.id ?? collectionId,
    name: body.name?.trim() || 'Collection',
    overview: cleanText(body.overview),
    parts,
  }
}

export async function fetchOnlineRecommendations(
  title: Title,
  limit = 12,
  force = false,
): Promise<Title[]> {
  if (!title.tmdbId) return []
  const kind = title.kind === 'series' ? 'tv' : 'movie'
  const path = `/${kind}/${title.tmdbId}`
  const query = `language=${metadataLanguage}&page=1`
  const body = await get<{ results?: TmdbMedia[] }>(
    `${path}/recommendations?${query}`,
    true,
    undefined,
    force,
  )
  const results = body.results?.length
    ? body.results
    : (await get<{ results?: TmdbMedia[] }>(`${path}/similar?${query}`, true, undefined, force))
        .results
  return (results ?? [])
    .filter(isListable)
    .map((media) => mapMedia(media, kind))
    .filter((item): item is Title => Boolean(item))
    .filter((item) => item.tmdbId !== title.tmdbId)
    .slice(0, limit)
}

export async function fetchTmdbSeasonEpisodes(
  tmdbId: number,
  seasonNumber: number,
): Promise<
  {
    episode: number
    name: string
    overview: string
    runtime?: number
    stillPath?: string
    airDate?: string
  }[]
> {
  const body = await get<{
    episodes?: {
      episode_number: number
      name: string
      overview?: string
      runtime?: number | null
      still_path?: string | null
      air_date?: string | null
    }[]
  }>(`/tv/${tmdbId}/season/${seasonNumber}?language=${metadataLanguage}`)
  return (body.episodes ?? []).map((entry) => ({
    episode: entry.episode_number,
    name: entry.name || `Episode ${entry.episode_number}`,
    overview: cleanText(entry.overview),
    runtime: entry.runtime ?? undefined,
    stillPath: entry.still_path ?? undefined,
    airDate: entry.air_date ?? undefined,
  }))
}

export async function loadOnlineSeason(
  titleOrId: Pick<Title, 'id'> & Partial<Pick<Title, 'runtime' | 'posterPath'>>,
  seasonNumber: number,
  force = false,
): Promise<Episode[]> {
  const identity = parseOnlineId(titleOrId.id)
  if (!identity || identity.kind !== 'tv') return []
  const body = await get<{
    episodes?: {
      episode_number: number
      name: string
      overview?: string
      runtime?: number | null
      still_path?: string | null
      air_date?: string | null
    }[]
  }>(
    `/tv/${identity.tmdbId}/season/${seasonNumber}?language=${metadataLanguage}`,
    true,
    undefined,
    force,
  )
  const current = getTitle(titleOrId.id)
  const fallbackRuntime = current?.runtime ?? titleOrId.runtime ?? 0
  const fallbackPoster = current?.posterPath ?? titleOrId.posterPath ?? ''
  const episodes: Episode[] = (body.episodes ?? []).map((entry) => ({
    id: `${titleOrId.id}-s${seasonNumber}e${entry.episode_number}`,
    titleId: titleOrId.id,
    season: seasonNumber,
    episode: entry.episode_number,
    name: entry.name || `Episode ${entry.episode_number}`,
    overview: cleanText(entry.overview),
    runtime: entry.runtime ?? fallbackRuntime,
    stillPath: entry.still_path ?? fallbackPoster,
    airDate: entry.air_date ?? undefined,
  }))
  const latest = getTitle(titleOrId.id)
  if (latest) {
    registerOnlineTitle({
      ...latest,
      onlineEpisodes: { ...latest.onlineEpisodes, [seasonNumber]: episodes },
      onlineSeasonsLoaded: [...new Set([...(latest.onlineSeasonsLoaded ?? []), seasonNumber])],
    })
  }
  return episodes
}

export type CalendarEpisode = {
  season: number
  episode: number
  name: string
  airDate: string
}

/**
 * Episodes of a show that aired between `from` and `to` (inclusive,
 * `YYYY-MM-DD`). Old seasons are skipped so a long-running show does not
 * trigger dozens of requests.
 */
export type PersonCredit = {
  title: Title
  role: string
  popularity: number
}

export type PersonDetails = {
  id: number
  name: string
  profilePath: string | null
  knownFor: string
  birthday: string
  deathday: string
  placeOfBirth: string
  biography: string
  credits: PersonCredit[]
}

type TmdbPersonCredit = TmdbMedia & {
  character?: string
  job?: string
  popularity?: number
}

type TmdbPerson = {
  id: number
  name?: string
  profile_path?: string | null
  known_for_department?: string | null
  birthday?: string | null
  deathday?: string | null
  place_of_birth?: string | null
  biography?: string | null
  combined_credits?: {
    cast?: TmdbPersonCredit[]
    crew?: TmdbPersonCredit[]
  }
}

export async function loadPersonDetails(person: {
  id?: number
  name: string
}): Promise<PersonDetails | null> {
  let personId = person.id
  if (!personId && person.name.trim()) {
    const search = await get<{ results?: { id: number; name?: string }[] }>(
      `/search/person?query=${encodeURIComponent(person.name.trim())}&include_adult=false&language=${metadataLanguage}&page=1`,
      true,
    )
    const needle = person.name.trim().toLowerCase()
    const exact = search.results?.find((entry) => entry.name?.trim().toLowerCase() === needle)
    personId = (exact ?? search.results?.[0])?.id
  }
  if (!personId) return null

  const detail = await get<TmdbPerson>(
    `/person/${personId}?append_to_response=combined_credits&language=${metadataLanguage}`,
    true,
  )
  const seen = new Map<string, PersonCredit>()
  const ingest = (entry: TmdbPersonCredit, role: string) => {
    if (entry.media_type !== 'movie' && entry.media_type !== 'tv') return
    if (!isListable(entry) || (!entry.poster_path && !entry.backdrop_path)) return
    const title = toTitle(entry, entry.media_type)
    if (!title) return
    const key = `${entry.media_type}:${entry.id}`
    const popularity = typeof entry.popularity === 'number' ? entry.popularity : 0
    const existing = seen.get(key)
    if (!existing) {
      seen.set(key, { title, role, popularity })
    } else if (!existing.role && role) {
      existing.role = role
    }
  }

  for (const credit of detail.combined_credits?.cast ?? []) {
    ingest(credit, credit.character?.trim() ?? '')
  }
  for (const credit of detail.combined_credits?.crew ?? []) {
    ingest(credit, credit.job?.trim() ?? '')
  }

  const credits = [...seen.values()].sort((a, b) => b.popularity - a.popularity).slice(0, 24)

  return {
    id: detail.id,
    name: detail.name || person.name,
    profilePath: detail.profile_path ?? null,
    knownFor: detail.known_for_department ?? '',
    birthday: detail.birthday ?? '',
    deathday: detail.deathday ?? '',
    placeOfBirth: detail.place_of_birth ?? '',
    biography: detail.biography?.trim() ?? '',
    credits,
  }
}

export async function fetchEpisodeCalendar(
  title: Title,
  from: string,
  to: string,
  force = false,
): Promise<CalendarEpisode[]> {
  const detail = (await loadOnlineTitle(title.id, force)) ?? title
  const currentYear = new Date().getFullYear()
  const seasons = (detail.seasons ?? []).filter(
    (season) =>
      season.number > 0 && season.year >= currentYear - 1 && season.year <= currentYear + 1,
  )
  const output: CalendarEpisode[] = []
  await Promise.all(
    seasons.map(async (season) => {
      const episodes = await loadOnlineSeason(detail, season.number, force).catch(() => [])
      for (const episode of episodes) {
        if (!episode.airDate || episode.airDate < from || episode.airDate > to) continue
        output.push({
          season: episode.season,
          episode: episode.episode,
          name: episode.name,
          airDate: episode.airDate,
        })
      }
    }),
  )
  return output.sort((a, b) => a.airDate.localeCompare(b.airDate) || a.episode - b.episode)
}

export async function browsePebblyCatalog(
  kind: 'movie' | 'tv',
  filter: 'genre' | 'keyword' | 'upcoming',
  term: string,
  page: number,
) {
  const params = new URLSearchParams({
    include_adult: 'false',
    language: metadataLanguage,
    page: String(page),
    sort_by: 'popularity.desc',
  })
  if (filter === 'upcoming') {
    params.set(
      kind === 'movie' ? 'primary_release_date.gte' : 'first_air_date.gte',
      new Date().toISOString().slice(0, 10),
    )
  } else {
    const choices =
      filter === 'keyword'
        ? (
            await get<{ results: { id: number; name: string }[] }>(
              `/search/keyword?query=${encodeURIComponent(term)}`,
            )
          ).results
        : (
            await get<{ genres: { id: number; name: string }[] }>(
              `/genre/${kind}/list?language=${metadataLanguage}`,
            )
          ).genres
    const match =
      choices.find((c) => c.name.toLowerCase() === term.toLowerCase()) ??
      choices.find((c) => c.name.toLowerCase().includes(term.toLowerCase()))
    if (!match) throw new Error('No matching ' + filter + '. Try another name.')
    params.set(filter === 'genre' ? 'with_genres' : 'with_keywords', String(match.id))
  }
  const body = await get<{ results: TmdbMedia[]; total_pages: number }>(
    `/discover/${kind}?${params.toString()}`,
  )
  return {
    more: page < Math.min(body.total_pages, 500),
    titles: body.results
      .filter((m) => !m.adult)
      .map((m) => mapMedia(m, kind))
      .filter((t): t is Title => Boolean(t)),
  }
}
