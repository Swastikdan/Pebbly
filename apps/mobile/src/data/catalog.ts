import type { ArtworkCast } from '@/data/tmdb-artwork'

export type MediaKind = 'movie' | 'series'

export type SeasonInfo = { number: number; episodes: number; year: number }

export type Title = {
  id: string
  tmdbId: number
  kind: MediaKind
  name: string
  year: number
  rating: number
  certification: string
  runtime: number
  genres: string[]
  overview: string
  tagline?: string
  posterPath: string
  director: string
  cast: string[]
  castArtwork?: ArtworkCast[]
  country: string
  seasons?: SeasonInfo[]
  addedAt: number
  collectionIds: string[]
  tmdbCollection?: { id: number; name: string } | null
  /** Online catalog entries carry their own artwork and detail state. */
  source?: 'local' | 'online' | 'server'
  /** Absolute local file path when a scanned library supplies one. */
  filePath?: string
  /** Source folder coordinates for grouped local titles. */
  localFolder?: { rootUri: string; directory: string }
  /** Flux Server identity for titles streamed from a paired server. */
  server?: {
    publicId: string
    itemId: number
    fileId: number | null
    playFileId: number | null
    parentId: number | null
  }
  /** Progress reported by Flux Server for a server-backed title. */
  serverWatch?: { position: number; duration: number; played: boolean }
  backdropPath?: string
  backdropGallery?: string[]
  trailer?: string
  logoPath?: string
  releaseDate?: string
  nextEpisode?: { season: number; episode: number; name: string; date: string }
  onlineEpisodes?: Record<number, Episode[]>
  onlineSeasonsLoaded?: number[]
  onlineDetailsLoaded?: boolean
}

export type Collection = {
  id: string
  name: string
  overview: string
  titleIds: string[]
}

const onlineById = new Map<string, Title>()
const savedOnlineById = new Map<string, Title>()
const MAX_RECENT_ONLINE_TITLES = 768
let savedOnlineIds: ReadonlySet<string> = new Set()
const scannedById = new Map<string, Title>()
const serverById = new Map<string, Title>()

export function isStoredTitle(value: unknown): value is Title {
  if (!value || typeof value !== 'object') return false
  const title = value as Partial<Title>
  return (
    typeof title.id === 'string' &&
    typeof title.name === 'string' &&
    (title.kind === 'movie' || title.kind === 'series') &&
    typeof title.overview === 'string' &&
    typeof title.posterPath === 'string' &&
    Array.isArray(title.genres) &&
    Array.isArray(title.cast) &&
    Array.isArray(title.collectionIds) &&
    (title.seasons === undefined ||
      (Array.isArray(title.seasons) &&
        title.seasons.every((season) => season && typeof season.number === 'number'))) &&
    (title.onlineEpisodes === undefined ||
      (title.onlineEpisodes &&
        typeof title.onlineEpisodes === 'object' &&
        Object.values(title.onlineEpisodes).every(
          (episodes) =>
            Array.isArray(episodes) &&
            episodes.every(
              (episode) =>
                episode && typeof episode.name === 'string' && typeof episode.episode === 'number',
            ),
        ))) &&
    (title.onlineSeasonsLoaded === undefined || Array.isArray(title.onlineSeasonsLoaded))
  )
}

export function registerOnlineTitle(title: Title) {
  if (savedOnlineIds.has(title.id)) {
    savedOnlineById.set(title.id, title)
    return title
  }
  onlineById.delete(title.id)
  onlineById.set(title.id, title)
  if (onlineById.size > MAX_RECENT_ONLINE_TITLES) {
    const oldest = onlineById.keys().next().value
    if (oldest !== undefined) onlineById.delete(oldest)
  }
  return title
}

export function setSavedOnlineTitleIds(ids: ReadonlySet<string>) {
  savedOnlineIds = ids
  for (const [id, title] of savedOnlineById) {
    if (ids.has(id)) continue
    savedOnlineById.delete(id)
    registerOnlineTitle(title)
  }
  for (const id of ids) {
    const title = onlineById.get(id)
    if (!title) continue
    onlineById.delete(id)
    savedOnlineById.set(id, title)
  }
}

export function setScannedTitles(titles: Title[]) {
  scannedById.clear()
  for (const title of titles) scannedById.set(title.id, title)
}

export function setServerTitles(titles: Title[]) {
  serverById.clear()
  for (const title of titles) serverById.set(title.id, title)
}

export function registerServerTitle(title: Title) {
  const existing = serverById.get(title.id)
  serverById.set(title.id, existing ? { ...existing, ...title } : title)
  return serverById.get(title.id)!
}

export function getTitle(id: string): Title | undefined {
  return scannedById.get(id) ?? savedOnlineById.get(id) ?? onlineById.get(id) ?? serverById.get(id)
}

export type Episode = {
  id: string
  titleId: string
  season: number
  episode: number
  name: string
  overview: string
  runtime: number
  stillPath: string
  /** Release date reported by TMDB, `YYYY-MM-DD`. */
  airDate?: string
  /** Flux Server file and item ids for direct playback and progress sync. */
  fileId?: number | null
  itemId?: number | null
  /** Progress reported by Flux Server for this episode. */
  serverWatch?: { position: number; duration: number; played: boolean }
  /** Local video URI for episodes scanned from a device folder. */
  filePath?: string
}

export function episodesFor(title: Title, seasonNumber: number): Episode[] {
  return title.onlineEpisodes?.[seasonNumber] ?? []
}

/** Combines local/server seasons with TMDB seasons so missing online seasons and full episode counts appear in hybrid mode. */
export function mergeHybridSeasons(
  localSeasons: SeasonInfo[] = [],
  onlineSeasons: SeasonInfo[] = [],
): SeasonInfo[] {
  const byNumber = new Map<number, SeasonInfo>()
  for (const season of onlineSeasons) {
    byNumber.set(season.number, season)
  }
  for (const season of localSeasons) {
    const remote = byNumber.get(season.number)
    byNumber.set(
      season.number,
      remote
        ? {
            number: season.number,
            episodes: Math.max(season.episodes, remote.episodes),
            year: remote.year || season.year,
          }
        : season,
    )
  }
  return Array.from(byNumber.values()).sort((a, b) => a.number - b.number)
}

/** Merges offline/local episodes with TMDB episodes while preserving local file paths. */
export function mergeHybridEpisodes(
  localEpisodes: Episode[],
  onlineEpisodes: Episode[],
): Episode[] {
  const byEpisode = new Map<number, Episode>()
  for (const episode of onlineEpisodes) {
    byEpisode.set(episode.episode, episode)
  }
  for (const local of localEpisodes) {
    const remote = byEpisode.get(local.episode)
    byEpisode.set(
      local.episode,
      remote
        ? {
            ...local,
            name:
              !local.name || /^Episode \d+$/i.test(local.name)
                ? remote.name || local.name
                : local.name,
            overview: local.overview || remote.overview,
            runtime: local.runtime > 0 ? local.runtime : remote.runtime,
            stillPath: local.stillPath || remote.stillPath,
            airDate: local.airDate ?? remote.airDate,
          }
        : local,
    )
  }
  return Array.from(byEpisode.values()).sort((a, b) => a.episode - b.episode)
}

export function episodeName(title: Title, season: number, episode: number) {
  return (
    episodesFor(title, season).find((entry) => entry.episode === episode)?.name ??
    `Episode ${episode}`
  )
}

export function titleHasFile(title: Title, season?: number, episode?: number): boolean {
  if (title.source === 'online') return false
  const matches = (item: Episode) => episode == null || item.episode === episode
  const entries =
    season == null ? Object.values(title.onlineEpisodes ?? {}).flat() : episodesFor(title, season)
  if (title.source === 'server') {
    if (title.kind === 'series' && episode != null && entries.length) {
      return entries.some((item) => matches(item) && item.fileId != null)
    }
    return (
      title.server?.fileId != null ||
      title.server?.playFileId != null ||
      entries.some((item) => item.fileId != null)
    )
  }
  return title.kind === 'movie'
    ? Boolean(title.filePath)
    : entries.some((item) => matches(item) && Boolean(item.filePath))
}

export function nextLibraryEpisode(title: Title, season: number, episode: number) {
  const seasons = (title.seasons ?? []).filter((entry) => entry.number >= season)
  for (const entry of seasons) {
    const next = episodesFor(title, entry.number).find(
      (item) => entry.number !== season || item.episode > episode,
    )
    if (next) return next
  }
}

export function seasonCount(title: Title) {
  return title.seasons?.length ?? 0
}

export function totalEpisodes(title: Title) {
  return title.seasons?.reduce((total, season) => total + season.episodes, 0) ?? 0
}

export function mediaKey(title: Pick<Title, 'id' | 'kind' | 'tmdbId'>): string {
  return title.tmdbId ? `${title.kind === 'series' ? 'tv' : 'movie'}:${title.tmdbId}` : title.id
}

export function uniqueTitles(titles: Title[]): Title[] {
  const seen = new Set<string>()
  return titles.filter((title) => {
    const key = mediaKey(title)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function relatedTitles(title: Title, library: Title[], limit = 12): Title[] {
  return library
    .filter((entry) => mediaKey(entry) !== mediaKey(title))
    .map((entry) => ({
      entry,
      score: entry.genres.filter((genre) => title.genres.includes(genre)).length,
    }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.entry.rating - a.entry.rating)
    .slice(0, limit)
    .map(({ entry }) => entry)
}

export function dateFromOffset(offset: number): string {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function dayLabel(date: string) {
  const target = new Date(`${date}T12:00:00`)
  const today = new Date(`${dateFromOffset(0)}T12:00:00`)
  const offset = Math.round((target.getTime() - today.getTime()) / 86_400_000)
  const name =
    offset === 0
      ? 'Today'
      : offset === 1
        ? 'Tomorrow'
        : offset === -1
          ? 'Yesterday'
          : target.toLocaleDateString(undefined, { weekday: 'long' })
  return {
    name,
    date: target.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    past: offset < 0,
  }
}
