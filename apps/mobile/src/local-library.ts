import { FluxLibrary } from 'app-fluxlibrary'
import { parseMediaName, seasonFolderInfo, type ParsedMediaName } from '@flux/media-core'
import type { Collection, Episode, SeasonInfo, Title } from '@/data/catalog'
import {
  fetchTmdbCertification,
  fetchTmdbSeasonEpisodes,
  findLocalTmdbMatch,
  getMetadataPreferences,
  loadOnlineTitle,
  onlineId,
} from '@/online'

export type LibraryFolderKind = 'movies' | 'tv'

export type LibraryFile = {
  uri: string
  name: string
  relativePath: string
  size: number
  modifiedAt: number
}

export type LibraryRoot = {
  uri: string
  name: string
  kind?: LibraryFolderKind
  files: LibraryFile[]
}

let scanner: FluxLibrary | null = null

export function nativeLibrary() {
  if (!scanner) scanner = new FluxLibrary()
  return scanner
}

export function getInstalledAppInfo(): { version: string; build: number } {
  try {
    const library = nativeLibrary()
    const version =
      typeof library.installedVersion === 'function' ? library.installedVersion().trim() : ''
    const rawBuild = typeof library.installedBuild === 'function' ? library.installedBuild() : 0
    const build = Number.isFinite(rawBuild) && rawBuild > 0 ? Math.trunc(rawBuild) : 0
    return { version, build }
  } catch {
    return { version: '', build: 0 }
  }
}

export function getInstalledAppVersionLabel(): string {
  const { version, build } = getInstalledAppInfo()
  if (version && build > 0) return `v${version} (${build})`
  if (version) return `v${version}`
  if (build > 0) return `Build ${build}`
  return ''
}

function fnv1a32(value: string): number {
  let hash = 0x811c9dc5
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/** Order-independent fingerprint matching native Kotlin/Swift folderFingerprint(). */
export function rootFilesFingerprint(files: readonly LibraryFile[]): string {
  let count = 0
  let maxModified = 0
  let sumHash = 0
  let xorHash = 0
  for (const file of files) {
    const size = file.size || 0
    const modified = file.modifiedAt || 0
    const hash = fnv1a32(`${file.relativePath || ''}\0${size}\0${modified}`)
    count += 1
    sumHash = (sumHash + hash) >>> 0
    xorHash = (xorHash ^ hash) >>> 0
    if (modified > maxModified) maxModified = modified
  }
  return `${count}:${maxModified}:${sumHash.toString(16)}:${xorHash.toString(16)}`
}

/**
 * Cheaply checks whether a watched folder differs from the last scanned snapshot.
 * Returns `true` when a full scan should run, `false` when unchanged or unavailable.
 */
export async function hasLibraryFolderChanged(root: LibraryRoot): Promise<boolean> {
  const library = nativeLibrary()
  if (typeof library.folderFingerprint !== 'function') return true
  try {
    const remote = await library.folderFingerprint(root.uri)
    if (!remote) return false
    return remote !== rootFilesFingerprint(root.files)
  } catch {
    return false
  }
}

export async function pickLibraryFolder(
  kind: LibraryFolderKind = 'movies',
): Promise<LibraryRoot | null> {
  const library = nativeLibrary()
  const uri = await library.pickFolder()
  if (!uri) return null
  const raw = await library.scanFolder(uri)
  return parseRoot(raw, kind)
}

const scansInFlight = new Map<string, Promise<string>>()

export async function refreshLibraryFolder(root: LibraryRoot): Promise<LibraryRoot | null> {
  try {
    let scan = scansInFlight.get(root.uri)
    if (!scan) {
      scan = nativeLibrary()
        .scanFolder(root.uri)
        .finally(() => scansInFlight.delete(root.uri))
      scansInFlight.set(root.uri, scan)
    }
    const refreshed = parseRoot(await scan, root.kind ?? 'movies')
    if (!refreshed) return null
    const previousByUri = new Map(root.files.map((file) => [file.uri, file]))
    let unchanged = refreshed.name === root.name && refreshed.files.length === root.files.length
    refreshed.files = refreshed.files.map((file, index) => {
      const previous = previousByUri.get(file.uri)
      const sameFile =
        previous &&
        file.name === previous.name &&
        file.relativePath === previous.relativePath &&
        file.size === previous.size &&
        file.modifiedAt === previous.modifiedAt
      const next = sameFile ? previous : file
      unchanged &&= next === root.files[index]
      return next
    })
    return unchanged ? root : refreshed
  } catch {
    return null
  }
}

function parseRoot(raw: string, kind: LibraryFolderKind): LibraryRoot | null {
  try {
    const value = JSON.parse(raw) as Partial<LibraryRoot>
    if (!value.uri || !Array.isArray(value.files)) return null
    return {
      uri: value.uri,
      name: value.name || 'Media folder',
      kind,
      files: value.files.filter((file): file is LibraryFile =>
        Boolean(
          file &&
            typeof file.uri === 'string' &&
            typeof file.name === 'string' &&
            (typeof file.relativePath === 'string' || file.relativePath == null),
        ),
      ),
    }
  } catch {
    return null
  }
}

function hashUri(uri: string) {
  let hash = 2166136261
  for (let index = 0; index < uri.length; index += 1) {
    hash ^= uri.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function scannedTitleId(uri: string) {
  return `local-file-${hashUri(uri)}`
}

export function scannedSeriesId(rootUri: string, directory: string) {
  return `local-series-${hashUri(`${rootUri}::${directory}`)}`
}

export function seriesLocation(relativePath: string): { directory: string; season: number | null } {
  const folders = relativePath
    .split(/[\\/]+/)
    .slice(0, -1)
    .filter(Boolean)
  for (let index = folders.length - 1; index >= 0; index -= 1) {
    const info = seasonFolderInfo(folders[index]!)
    if (info) {
      const directory = folders.slice(0, index).join('/') || info.prefix || ''
      return { directory, season: info.season }
    }
  }
  return { directory: folders.join('/'), season: null }
}

const parsedFiles = new WeakMap<
  LibraryFile,
  { rootName: string; kind: LibraryFolderKind; media: ParsedMediaName }
>()

function parseLibraryFile(file: LibraryFile, kind: LibraryFolderKind, rootName: string) {
  const cached = parsedFiles.get(file)
  if (cached?.rootName === rootName && cached.kind === kind) return cached.media
  const media = parseMediaName(file.relativePath || file.name, kind, rootName)
  parsedFiles.set(file, { rootName, kind, media })
  return media
}

export type EpisodeMetaOverride = {
  name?: string
  overview?: string
  runtime?: number
  stillPath?: string
  airDate?: string
}

/** Metadata chosen in Library report / Media folders → Identify / edit. */
export type LocalMatch = Pick<
  Title,
  | 'tmdbId'
  | 'kind'
  | 'name'
  | 'year'
  | 'rating'
  | 'certification'
  | 'runtime'
  | 'genres'
  | 'overview'
  | 'posterPath'
  | 'director'
  | 'cast'
  | 'castArtwork'
  | 'country'
  | 'backdropPath'
  | 'logoPath'
  | 'releaseDate'
  | 'tmdbCollection'
> & {
  seasons?: SeasonInfo[]
  episodeMeta?: Record<number, Record<number, EpisodeMetaOverride>>
  season?: number
  episode?: number
  certificationRegion?: string
}

function* buildTvTitle(
  seriesId: string,
  root: LibraryRoot,
  directory: string,
  files: LibraryFile[],
  matches: Record<string, LocalMatch>,
): Generator<undefined, Title> {
  const seriesMatch = matches[seriesId]
  const firstFile = files[0]
  const firstParsed = firstFile ? parseLibraryFile(firstFile, 'tv', root.name) : undefined
  const folderLeaf = directory ? directory.split('/').at(-1) : root.name
  const fallbackName = seriesMatch?.name || firstParsed?.title || folderLeaf || root.name
  const fallbackYear = seriesMatch?.year ?? firstParsed?.year ?? 0
  const episodesBySeason: Record<number, Episode[]> = {}

  let latest = 0
  for (const [index, file] of files.entries()) {
    const parsed =
      index === 0 && firstParsed ? firstParsed : parseLibraryFile(file, 'tv', root.name)
    const fileMatch = matches[scannedTitleId(file.uri)]
    const epSeason = fileMatch?.season ?? parsed.season ?? 1
    const epNumber = fileMatch?.episode ?? parsed.episode ?? index + 1
    const meta = seriesMatch?.episodeMeta?.[epSeason]?.[epNumber]
    const episode: Episode = {
      id: `${seriesId}-s${epSeason}e${epNumber}-${hashUri(file.uri)}`,
      titleId: seriesId,
      season: epSeason,
      episode: epNumber,
      name: meta?.name || parsed.episodeTitle || `Episode ${epNumber}`,
      overview:
        meta?.overview || `${file.name}${file.relativePath ? ` · ${file.relativePath}` : ''}`,
      runtime: meta?.runtime || seriesMatch?.runtime || 0,
      stillPath: meta?.stillPath || seriesMatch?.posterPath || '',
      airDate: meta?.airDate,
      filePath: file.uri,
    }
    const list = episodesBySeason[epSeason] ?? []
    list.push(episode)
    episodesBySeason[epSeason] = list
    latest = Math.max(latest, file.modifiedAt || 0)
    yield undefined
  }

  const seasons: SeasonInfo[] = Object.keys(episodesBySeason)
    .map(Number)
    .sort((a, b) => a - b)
    .map((seasonNumber) => {
      episodesBySeason[seasonNumber]!.sort(
        (a, b) => a.episode - b.episode || a.name.localeCompare(b.name),
      )
      const matchedSeason = seriesMatch?.seasons?.find((entry) => entry.number === seasonNumber)
      return {
        number: seasonNumber,
        episodes: episodesBySeason[seasonNumber]!.length,
        year: matchedSeason?.year ?? fallbackYear,
      }
    })

  const base: Title = {
    id: seriesId,
    tmdbId: 0,
    kind: 'series',
    name: fallbackName,
    year: fallbackYear,
    rating: 0,
    certification: '',
    runtime: 0,
    genres: [],
    overview: `Scanned from ${root.name}${directory ? `/${directory}` : ''} · ${files.length} ${files.length === 1 ? 'episode' : 'episodes'}.`,
    posterPath: '',
    director: '',
    cast: [],
    country: '',
    addedAt: latest || Date.now(),
    collectionIds: [],
    source: 'local',
    localFolder: { rootUri: root.uri, directory },
    seasons,
    onlineEpisodes: episodesBySeason,
  }
  if (!seriesMatch) return base
  const { seasons: _s, episodeMeta: _e, season: _sn, episode: _ep, ...matchRest } = seriesMatch
  return {
    ...base,
    ...matchRest,
    id: seriesId,
    kind: 'series',
    source: 'local',
    localFolder: base.localFolder,
    seasons,
    onlineEpisodes: episodesBySeason,
  }
}

export function* iterateScannedTitles(
  roots: LibraryRoot[],
  matches: Record<string, LocalMatch>,
  include?: (id: string) => boolean,
): Generator<Title | undefined> {
  for (const root of roots) {
    if (root.kind === 'tv') {
      const groups = new Map<string, LibraryFile[]>()
      for (const file of root.files) {
        const { directory } = seriesLocation(file.relativePath || file.name)
        const existing = groups.get(directory) ?? []
        existing.push(file)
        groups.set(directory, existing)
        yield undefined
      }
      for (const [directory, files] of groups.entries()) {
        const seriesId = scannedSeriesId(root.uri, directory)
        if (include && !include(seriesId)) {
          yield undefined
          continue
        }
        const title = yield* buildTvTitle(seriesId, root, directory, files, matches)
        yield title
      }
      continue
    }

    for (const file of root.files) {
      const id = scannedTitleId(file.uri)
      if (include && !include(id)) {
        yield undefined
        continue
      }
      const parsed = parseLibraryFile(file, 'movies', root.name)
      const match = matches[id]
      const { directory } = seriesLocation(file.relativePath || file.name)
      const base: Title = {
        id,
        tmdbId: 0,
        kind: 'movie',
        name: parsed.title || file.name.replace(/\.[^.]+$/, ''),
        year: parsed.year ?? 0,
        rating: 0,
        certification: '',
        runtime: 0,
        genres: [],
        overview: `Scanned from ${root.name}${file.relativePath ? ` · ${file.relativePath}` : ''}.`,
        posterPath: '',
        director: '',
        cast: [],
        country: '',
        addedAt: file.modifiedAt || Date.now(),
        collectionIds: [],
        source: 'local',
        filePath: file.uri,
        localFolder: { rootUri: root.uri, directory },
      }
      if (!match) {
        yield base
        continue
      }
      if (match.kind === 'series') {
        const epSeason = match.season ?? parsed.season ?? 1
        const epNumber = match.episode ?? parsed.episode ?? 1
        const meta = match.episodeMeta?.[epSeason]?.[epNumber]
        const episode: Episode = {
          id: `${id}-s${epSeason}e${epNumber}`,
          titleId: id,
          season: epSeason,
          episode: epNumber,
          name: meta?.name || parsed.episodeTitle || `Episode ${epNumber}`,
          overview: meta?.overview || base.overview,
          runtime: meta?.runtime || match.runtime || 0,
          stillPath: meta?.stillPath || match.posterPath || '',
          airDate: meta?.airDate,
          filePath: file.uri,
        }
        const { seasons: _s, episodeMeta: _e, season: _sn, episode: _ep, ...matchRest } = match
        yield {
          ...base,
          ...matchRest,
          id,
          kind: 'series',
          source: 'local',
          filePath: file.uri,
          localFolder: base.localFolder,
          seasons: [{ number: epSeason, episodes: 1, year: match.year || base.year }],
          onlineEpisodes: { [epSeason]: [episode] },
        }
        continue
      }
      const { seasons: _s, episodeMeta: _e, season: _sn, episode: _ep, ...matchRest } = match
      yield {
        ...base,
        ...matchRest,
        id,
        source: 'local',
        filePath: file.uri,
        localFolder: base.localFolder,
      }
    }
  }
}

export function matchFrom(
  title: Title,
  kind: 'movie' | 'series',
  episodeMeta?: Record<number, Record<number, EpisodeMetaOverride>>,
): LocalMatch {
  const { certificationRegion } = getMetadataPreferences()
  return {
    tmdbId: title.tmdbId,
    kind,
    name: title.name,
    year: title.year,
    rating: title.rating,
    certification: title.certification,
    certificationRegion,
    runtime: title.runtime,
    genres: title.genres,
    overview: title.overview,
    posterPath: title.posterPath,
    director: title.director,
    cast: title.cast,
    castArtwork: title.castArtwork,
    country: title.country,
    backdropPath: title.backdropPath,
    logoPath: title.logoPath,
    releaseDate: title.releaseDate,
    seasons: title.seasons,
    tmdbCollection: title.tmdbCollection,
    episodeMeta,
  }
}

export async function matchScannedRoots(
  roots: LibraryRoot[],
  existing: Record<string, LocalMatch>,
) {
  const { certificationRegion } = getMetadataPreferences()
  const pending: Title[] = []
  const needsMatch = (id: string) => {
    const saved = existing[id]
    if (!saved) return true
    if (saved.kind === 'movie' && saved.tmdbId > 0 && saved.tmdbCollection === undefined)
      return true
    if (saved.tmdbId > 0 && saved.certificationRegion !== certificationRegion) return true
    return false
  }
  let deadline = Date.now() + 4
  for (const title of iterateScannedTitles(roots, {}, needsMatch)) {
    if (title) pending.push(title)
    if (Date.now() >= deadline) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
      deadline = Date.now() + 4
    }
  }
  if (!pending.length) return {}
  const byRoot = new Map(
    roots.map((root) => [
      root.uri,
      {
        name: root.name,
        files: new Map(root.files.map((file) => [file.uri, file])),
      },
    ]),
  )
  const matched: Record<string, LocalMatch> = {}
  for (let offset = 0; offset < pending.length; offset += 4) {
    const results = await Promise.allSettled(
      pending.slice(offset, offset + 4).map(async (title) => {
        const saved = existing[title.id]
        if (saved) {
          const needsCollection = saved.kind === 'movie' && saved.tmdbCollection === undefined
          if (needsCollection) {
            const detail = await loadOnlineTitle(onlineId('movie', saved.tmdbId))
            if (detail) {
              matched[title.id] = {
                ...saved,
                certification: detail.certification,
                certificationRegion,
                tmdbCollection: detail.tmdbCollection ?? null,
              }
            }
          } else {
            const cert = await fetchTmdbCertification(
              saved.kind === 'series' ? 'tv' : 'movie',
              saved.tmdbId,
              certificationRegion,
            )
            matched[title.id] = {
              ...saved,
              certification: cert || '',
              certificationRegion,
            }
          }
          return
        }
        const root = byRoot.get(title.localFolder?.rootUri ?? '')
        const uri = title.filePath ?? Object.values(title.onlineEpisodes ?? {})[0]?.[0]?.filePath
        const file = uri ? root?.files.get(uri) : undefined
        if (!root || !file) return
        const kind = title.kind === 'series' ? 'tv' : 'movies'
        const parsed = parseLibraryFile(file, kind, root.name)
        const detail = await findLocalTmdbMatch(kind === 'tv' ? 'tv' : 'movie', parsed)
        if (!detail) return
        const episodeMeta: NonNullable<LocalMatch['episodeMeta']> = {}
        for (const season of title.seasons ?? []) {
          const episodes = await fetchTmdbSeasonEpisodes(detail.tmdbId, season.number).catch(
            () => [],
          )
          episodeMeta[season.number] = Object.fromEntries(
            episodes.map((episode) => [episode.episode, episode]),
          )
        }
        matched[title.id] = matchFrom(detail, title.kind, episodeMeta)
      }),
    )
    // Stop after a wholly failed batch. Files are still available locally and the next scan can retry.
    if (results.every((result) => result.status === 'rejected')) break
  }
  return matched
}

export function mergeScannedMatches(
  current: Record<string, LocalMatch>,
  identified: Record<string, LocalMatch>,
) {
  let next = current
  for (const [id, match] of Object.entries(identified)) {
    const saved = current[id]
    if (!saved) {
      if (next === current) next = { ...current }
      next[id] = match
      continue
    }
    if (saved.tmdbId !== match.tmdbId) continue
    const collectionChanged =
      saved.kind === 'movie' &&
      saved.tmdbCollection === undefined &&
      match.tmdbCollection !== undefined
    const regionChanged =
      match.certificationRegion !== undefined &&
      saved.certificationRegion !== match.certificationRegion
    const certBackfilled =
      match.certificationRegion !== undefined &&
      !saved.certification &&
      Boolean(match.certification)
    if (!collectionChanged && !regionChanged && !certBackfilled) continue
    if (next === current) next = { ...current }
    next[id] = {
      ...saved,
      ...(collectionChanged ? { tmdbCollection: match.tmdbCollection ?? null } : {}),
      ...(regionChanged || certBackfilled
        ? {
            certification: match.certification,
            certificationRegion: match.certificationRegion,
          }
        : {}),
    }
  }
  return next
}

export function tmdbCollections(titles: Title[]): Collection[] {
  const years = new Map(titles.map((title) => [title.id, title.year]))
  const grouped = new Map<number, Collection>()
  for (const title of titles) {
    const metadata = title.tmdbCollection
    if (!metadata || title.kind !== 'movie') continue
    let collection = grouped.get(metadata.id)
    if (!collection) {
      collection = { id: `tmdb-${metadata.id}`, name: metadata.name, overview: '', titleIds: [] }
      grouped.set(metadata.id, collection)
    }
    collection.titleIds.push(title.id)
  }
  return Array.from(grouped.values(), (collection) => ({
    ...collection,
    titleIds: collection.titleIds.sort((a, b) => (years.get(a) ?? 0) - (years.get(b) ?? 0)),
  })).filter((collection) => collection.titleIds.length > 1)
}

export type LocalTitleDeleteTargets = {
  rootUri: string
  fileUris: string[]
  seriesFolders: string[]
}

/** Collects video files (and ancestor relative folders for series) owned by a local title. */
export function localTitleDeleteTargets(
  title: Title,
  roots: LibraryRoot[],
): LocalTitleDeleteTargets | null {
  if (title.source !== 'local') return null
  const rootUri = title.localFolder?.rootUri
  if (!rootUri) return null
  if (title.kind === 'movie') {
    return title.filePath ? { rootUri, fileUris: [title.filePath], seriesFolders: [] } : null
  }
  const seen = new Set<string>()
  const fileUris: string[] = []
  const push = (uri: string | undefined) => {
    if (!uri || seen.has(uri)) return
    seen.add(uri)
    fileUris.push(uri)
  }
  for (const episode of Object.values(title.onlineEpisodes ?? {}).flat()) {
    push(episode.filePath)
  }
  push(title.filePath)
  if (!fileUris.length) return null
  const root = roots.find((entry) => entry.uri === rootUri)
  const fileByUri = new Map((root?.files ?? []).map((file) => [file.uri, file]))
  const folderSet = new Set<string>()
  for (const fileUri of fileUris) {
    const relativePath = fileByUri.get(fileUri)?.relativePath
    if (!relativePath) continue
    const parts = relativePath.split(/[\\/]+/).filter(Boolean).slice(0, -1)
    for (let index = 1; index <= parts.length; index += 1) {
      folderSet.add(parts.slice(0, index).join('/'))
    }
  }
  const seriesFolders = Array.from(folderSet).sort((a, b) => {
    const depthDiff = b.split('/').length - a.split('/').length
    return depthDiff !== 0 ? depthDiff : a.localeCompare(b)
  })
  return { rootUri, fileUris, seriesFolders }
}
