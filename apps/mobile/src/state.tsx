import { FluxStorage } from 'app-fluxstorage'
import { Platform } from 'nitro-ui-core'
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  getTitle,
  isStoredTitle,
  mediaKey,
  registerOnlineTitle,
  setServerTitles as setCatalogServerTitles,
  setSavedOnlineTitleIds,
  setScannedTitles,
  type Title,
} from '@/data/catalog'
import { type FamilyLevel, familyAllows } from '@/family'
import { configureHaptics, type HapticFrequency, type HapticStrength } from '@/haptics'
import {
  hasLibraryFolderChanged,
  iterateScannedTitles,
  type LibraryFolderKind,
  type LibraryRoot,
  type LocalMatch,
  localTitleDeleteTargets,
  matchScannedRoots,
  mergeScannedMatches,
  nativeLibrary,
  pickLibraryFolder,
  refreshLibraryFolder,
  scannedSeriesId,
} from '@/local-library'
import {
  downloadedTitleIds,
  forgetOfflineMeta,
  parseOfflineKey,
  pruneOfflineMeta,
} from '@/offline-downloads'
import {
  fetchTmdbCertification,
  loadOnlineTitle,
  onlineId,
  parseOnlineId,
  setMetadataPreferences,
} from '@/online'
import {
  cancelPebblyLinkRequest,
  loadPebblyCollections,
  loadPebblyWatchlist,
  type EpisodeMark,
  type ViewingSession,
  episodeBatch,
  episodeKey,
  mergeEpisodeMarks,
  pebblyAction,
  PEBBLY_LINK_KEY,
  PEBBLY_URL,
  type PebblyCollection,
  type PebblyCollectionChange,
  type PebblyItem,
  type PebblyLinkChallenge,
  type PebblyPushItem,
  PebblyResponseError,
  type PebblyTitle,
  parsePebblyLink,
  pebblyBaseUrl,
  seriesComplete,
  pebblyPlaybackStatus,
  pollPebblyLink,
  pushPebblyWatchlist,
  queuePebblyEdit,
  startPebblyLink,
} from '@/pebbly'
import { posterUrl, setPosterSize } from '@/remote-image'
import {
  clearServerWatch,
  loadServerDetail,
  loadServerHome,
  loadServerTitles,
  loadServerTmdbCollections,
  loadServerWatchlist,
  reportServerProgress,
  type ServerHome,
  type ServerTmdbCollection,
  setServerWatched,
  setServerWatchlist,
} from '@/server/catalog'
import { type OfflineDownload, queueServerDownload } from '@/server/downloads'
import { getServerSession } from '@/server/session'
import {
  authenticateServer,
  connectServerSession,
  disconnectServerSession,
  type ServerAuth,
  type ServerSession,
  ServerUnauthorizedError,
} from '@/server/transport'
import {
  isForeground,
  isRecord,
  readJson,
  readText,
  removeValue,
  writeJson,
  writeText,
} from '@/storage'
import { isWatchMood, isWatchStatus, type WatchMood, type WatchStatus } from '@/watchlist'

export type LibrarySource = 'all' | 'device' | 'server'

export type Preferences = {
  source: LibrarySource
  autoNext: boolean
  autoSubtitles: boolean
  backgroundPlay: boolean
  seekSeconds: number
  skipMarkers: 'off' | 'button' | 'automatic'
  playbackRate: number
  audioLanguage: string
  subtitleLanguage: string

  familyLevel: FamilyLevel
  familyBlockUnrated: boolean
  familyRegion: string
  familyPin: string
  metadataLanguage: string
  metadataRegion: string
  posterSize: 'w342' | 'w500' | 'w780' | 'original'
  metadataEnabled: boolean
  artworkFetching: boolean
  autoUpdate: boolean
  hapticsEnabled: boolean
  hapticStrength: HapticStrength
  hapticFrequency: HapticFrequency
  serverUrl: string
  connected: boolean
  onboardingCompleted: boolean
}

export type Progress = {
  position: number
  duration: number
  season?: number
  episode?: number
}

export type CustomCollection = {
  id: string
  name: string
  titleIds: string[]
  visibility?: PebblyCollection['visibility']
  description?: string | null
  color?: string | null
  sortType?: PebblyCollection['sortType']
  readonly?: boolean
}

export type HiddenSnapshot = {
  name: string
  year: number
  kind: 'movie' | 'series'
  posterPath: string
}

type PebblyWatchlist = {
  items: PebblyItem[]
  pending: PebblyPushItem[]
  collections?: PebblyCollection[]
  episodes?: EpisodeMark[]
  episodeQueue?: EpisodeMark[]
  sessions?: ViewingSession[]
  collectionQueue?: PebblyCollectionChange[]
}

const emptyPebblyWatchlist: PebblyWatchlist = { items: [], pending: [] }

export type PebblyConnection = {
  url: string
  token: string
  lastSyncAt: number | null
}

export type PebblyPhase = 'off' | 'connecting' | 'syncing' | 'connected' | 'error'

type AppState = {
  preferences: Preferences
  online: boolean
  watchlist: string[]
  watchStatuses: Record<string, WatchStatus>
  moods: Record<string, WatchMood | null>
  pebbly: PebblyConnection
  watchlistLoading: boolean
  pebblyPhase: PebblyPhase
  pebblyError: string
  pebblyChallenge: PebblyLinkChallenge | null
  collectionsSynced: boolean
  hidden: string[]
  hiddenSnapshots: Record<string, HiddenSnapshot>
  recentSearches: string[]
  customCollections: CustomCollection[]
  matches: Record<string, LocalMatch>
  libraryRoots: LibraryRoot[]
  localTitles: Title[]
  localCatalogLoading: boolean
  libraryTitles: Title[]
  libraryCatalog: Title[]
  offlineDownloads: OfflineDownload[]
  offlineDownloadsLoaded: boolean
  refreshDownloads: () => Promise<OfflineDownload[]>
  pauseDownload: (key: string) => Promise<void>
  resumeDownload: (item: OfflineDownload) => Promise<void>
  cancelDownload: (key: string) => Promise<void>
  onlineCatalogRevision: number
  localCatalogRevision: number
  hydrateOnlineTitles: (ids: string[]) => void
  serverSession: ServerSession | null
  serverHome: ServerHome | null
  serverTitles: Title[]
  serverTmdbCollections: ServerTmdbCollection[]
  requestServerCollections: () => void
  serverStatus: 'disconnected' | 'loading' | 'connected' | 'error'
  serverError: string
  connectServer: (address: string, auth: ServerAuth) => Promise<void>
  disconnectServer: () => Promise<void>
  refreshServer: () => Promise<void>
  syncServerTitleDetail: (title: Title) => void
  recordViewing: (id: string, next: Progress, seconds: number) => void
  syncServerProgress: (id: string, next: Progress, itemIdOverride?: number) => void
  syncServerTitleWatched: (id: string, watched: boolean) => void
  clearServerTitleWatch: (id: string) => void
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => void
  setWatchStatus: (id: string, status: WatchStatus) => void
  removeWatchlist: (id: string) => void
  isWatchlisted: (id: string) => boolean
  syncedProgressFor: (id: string) => number | undefined
  watchStatusFor: (id: string) => WatchStatus | null
  moodFor: (id: string) => WatchMood | null
  setMood: (id: string, mood: WatchMood | null) => void
  connectPebbly: (url: string, token: string) => Promise<void>
  startPebblyDeviceLink: (url?: string) => Promise<PebblyLinkChallenge>
  pollPebblyDeviceLink: () => Promise<boolean>
  cancelPebblyLink: () => void
  disconnectPebbly: () => void
  syncPebbly: () => Promise<void>
  toggleHidden: (id: string) => void
  isHidden: (id: string) => boolean
  rememberSearch: (query: string) => void
  isFamilyAllowed: (title: Title) => boolean
  familyRatingsLoading: boolean
  createCollection: (name: string, titleIds?: string[]) => string
  renameCollection: (id: string, name: string) => void
  deleteCollection: (id: string) => void
  addToCollection: (id: string, titleId: string) => void
  removeFromCollection: (id: string, titleId: string) => void
  moveCollectionTitle: (id: string, titleId: string, direction: -1 | 1) => void
  addLibraryFolder: (kind?: LibraryFolderKind, replaceUri?: string) => Promise<boolean>
  refreshLibrary: (
    uri?: string,
  ) => Promise<{ scanned: number; videos: number; unavailable: string[]; missing: number }>
  removeLibraryFolder: (uri: string) => void
  deleteLibraryFile: (rootUri: string, fileUri: string) => Promise<void>
  deleteLocalTitle: (title: Title) => Promise<void>
  setLibraryFolderKind: (uri: string, kind: LibraryFolderKind) => void
  applyLocalMatch: (id: string, match: LocalMatch) => void
  applyFolderSeriesMatch: (rootUri: string, directory: string, match: LocalMatch) => void
  clearLocalMatch: (id: string) => void
}

const defaultPreferences: Preferences = {
  source: 'all',
  autoNext: true,
  autoSubtitles: true,
  backgroundPlay: false,
  seekSeconds: 10,
  skipMarkers: 'button',
  playbackRate: 1,
  audioLanguage: 'File default',
  subtitleLanguage: 'English',
  familyLevel: 'off',
  familyBlockUnrated: true,
  familyRegion: 'US',
  familyPin: '',
  metadataLanguage: 'en-US',
  metadataRegion: 'US',
  posterSize: 'w500',
  metadataEnabled: true,
  artworkFetching: true,
  autoUpdate: false,
  hapticsEnabled: true,
  hapticStrength: 'standard',
  hapticFrequency: 'standard',
  serverUrl: '',
  connected: false,
  onboardingCompleted: false,
}

const KEYS = {
  preferences: 'flux.preferences.v1',
  progress: 'flux.progress.v1',
  watchedEpisodes: 'flux.watched-episodes.v1',
  watchlist: 'flux.watchlist.v1',
  watchStatuses: 'flux.watchlist.status.v1',
  moods: 'flux.watchlist.moods.v1',
  pebblyWatchlist: 'flux.pebbly.watchlist.v1',
  pebbly: 'flux.pebbly.v2',
  hidden: 'flux.hidden.v1',
  hiddenSnapshots: 'flux.hidden.snapshots.v1',
  searches: 'flux.searches.v1',
  collections: 'flux.collections.v1',
  savedTitles: 'flux.saved-titles.v1',
  matches: 'flux.matches.v1',
  library: 'flux.library.v1',
  pebblyChallenge: 'flux.pebbly.challenge.v1',
  serverWatchOutbox: 'flux.server-watch-outbox.v1',
} as const

type ServerWatchOp =
  | { kind: 'progress'; itemId: number; position: number; duration: number; played: boolean }
  | { kind: 'played'; itemId: number; played: boolean }
  | { kind: 'clear'; itemId: number }

type PlaybackProgress = {
  progress: Record<string, Progress>
  progressFor: (id: string) => Progress | undefined
  setProgress: (id: string, progress: Progress) => void
  isEpisodeWatched: (id: string, season: number, episode: number) => boolean
  setEpisodeWatched: (id: string, season: number, episode: number, watched: boolean) => void
  setEpisodesWatched: (
    id: string,
    episodes: ReadonlyArray<{ season: number; episode: number }>,
    watched: boolean,
  ) => void
}

function episodeWatchKey(season: number, episode: number) {
  return `s${season}e${episode}`
}

const PlaybackProgressContext = createContext<PlaybackProgress | null>(null)
const AppContext = createContext<AppState | null>(null)
const EMPTY_TITLES: Title[] = []

function normalizePreferences(value: unknown): Preferences {
  const saved = isRecord(value) ? (value as Partial<Preferences>) : {}
  const level = saved.familyLevel as string | undefined
  const familyLevel: FamilyLevel =
    level === 'kids'
      ? 'older'
      : level === 'teens'
        ? 'teen'
        : level === 'little' || level === 'older' || level === 'teen' || level === 'off'
          ? level
          : typeof saved.familyPin === 'string' && saved.familyPin
            ? 'little'
            : 'off'
  const validated = Object.fromEntries(
    (Object.keys(defaultPreferences) as (keyof Preferences)[])
      .filter(
        (key) =>
          typeof saved[key] === typeof defaultPreferences[key] &&
          (typeof saved[key] !== 'number' || Number.isFinite(saved[key])),
      )
      .map((key) => [key, saved[key]]),
  ) as Partial<Preferences>
  return {
    ...defaultPreferences,
    ...validated,
    source: saved.source === 'device' || saved.source === 'server' ? saved.source : 'all',
    hapticStrength:
      saved.hapticStrength === 'light' || saved.hapticStrength === 'strong'
        ? saved.hapticStrength
        : 'standard',
    hapticFrequency:
      saved.hapticFrequency === 'less' || saved.hapticFrequency === 'more'
        ? saved.hapticFrequency
        : 'standard',
    skipMarkers:
      saved.skipMarkers === 'off' || saved.skipMarkers === 'automatic'
        ? saved.skipMarkers
        : 'button',
    posterSize:
      saved.posterSize === 'w342' || saved.posterSize === 'w780' || saved.posterSize === 'original'
        ? saved.posterSize
        : 'w500',
    // Older Beta builds used two levels; map them onto the reference app's four.
    familyLevel,
  }
}

function readStringList(key: string): string[] {
  return readJson<unknown[]>(key, []).filter((value): value is string => typeof value === 'string')
}

function readLibraryRoots(): LibraryRoot[] {
  return readJson<LibraryRoot[]>(KEYS.library, []).flatMap((root) => {
    if (
      !root ||
      typeof root.uri !== 'string' ||
      typeof root.name !== 'string' ||
      !Array.isArray(root.files)
    )
      return []
    const files = root.files.filter(
      (file) =>
        file &&
        typeof file.name === 'string' &&
        typeof file.uri === 'string' &&
        (typeof file.relativePath === 'string' || file.relativePath == null),
    )
    return [files.length === root.files.length ? root : { ...root, files }]
  })
}

function readLocalMatches(): Record<string, LocalMatch> {
  return Object.fromEntries(
    Object.entries(readJson<Record<string, LocalMatch>>(KEYS.matches, {})).filter(
      ([, match]) =>
        isRecord(match) &&
        typeof match.name === 'string' &&
        Array.isArray(match.genres) &&
        Array.isArray(match.cast) &&
        (!match.seasons ||
          (Array.isArray(match.seasons) &&
            match.seasons.every((season) => season && typeof season.number === 'number'))),
    ),
  )
}

function readPebblyWatchlist(): PebblyWatchlist {
  const saved = readJson(KEYS.pebblyWatchlist, emptyPebblyWatchlist)
  const validTitle = (title: { tmdbId?: unknown; mediaType?: unknown }) =>
    Boolean(
      title &&
      typeof title.tmdbId === 'number' &&
      (title.mediaType === 'movie' || title.mediaType === 'tv'),
    )
  const validSnapshot = (title: PebblyTitle | PebblyItem) =>
    validTitle(title) &&
    [title.title, title.image, title.releaseDate, title.overview].every(
      (value) => value == null || typeof value === 'string',
    )
  return {
    items: Array.isArray(saved.items) ? saved.items.filter(validSnapshot) : [],
    pending: Array.isArray(saved.pending) ? saved.pending.filter(validSnapshot) : [],
    collections: Array.isArray(saved.collections)
      ? saved.collections
          .filter(
            (entry) =>
              entry &&
              typeof entry.id === 'string' &&
              typeof entry.name === 'string' &&
              Array.isArray(entry.items),
          )
          .map((entry) => ({ ...entry, items: entry.items.filter(validSnapshot) }))
      : undefined,
    episodes: Array.isArray(saved.episodes) ? saved.episodes : undefined,
    episodeQueue: Array.isArray(saved.episodeQueue) ? saved.episodeQueue : [],
    sessions: Array.isArray(saved.sessions) ? saved.sessions : [],
    collectionQueue: Array.isArray(saved.collectionQueue)
      ? saved.collectionQueue.filter((change) => {
          if (!change || typeof change.id !== 'string') return false
          switch (change.op) {
            case 'create':
            case 'rename':
              return typeof change.name === 'string'
            case 'add':
            case 'remove':
              return validTitle(change.item)
            case 'reorder':
              return Array.isArray(change.items) && change.items.every(validTitle)
            case 'delete':
              return true
            default:
              return false
          }
        })
      : undefined,
  }
}

function usePersistedJson<T>(key: string, value: T) {
  const initialRef = useRef(value)
  useEffect(() => {
    if (initialRef.current === value) return
    initialRef.current = value
    writeJson(key, value)
  }, [key, value])
}

function pebblyConnectionValue(): PebblyConnection {
  const legacy = 'flux.pebbly.v1'
  const saved = readJson<Partial<PebblyConnection>>(
    KEYS.pebbly,
    readJson<Partial<PebblyConnection>>(legacy, {}),
  )
  if (readText(legacy)) {
    writeJson(KEYS.pebbly, saved)
    if (readText(KEYS.pebbly)) removeValue(legacy)
  }
  return {
    url: typeof saved.url === 'string' && saved.url ? saved.url : PEBBLY_URL,
    token: typeof saved.token === 'string' ? saved.token : '',
    lastSyncAt: typeof saved.lastSyncAt === 'number' ? saved.lastSyncAt : null,
  }
}

export function pebblyIdentity(id: string): Pick<PebblyItem, 'tmdbId' | 'mediaType'> | null {
  const title = getTitle(id)
  if (title?.tmdbId)
    return { tmdbId: title.tmdbId, mediaType: title.kind === 'series' ? 'tv' : 'movie' }
  const parsed = parseOnlineId(id)
  return parsed ? { tmdbId: parsed.tmdbId, mediaType: parsed.kind } : null
}

function pebblyKey(item: Pick<PebblyItem, 'tmdbId' | 'mediaType'>) {
  return `${item.mediaType}:${item.tmdbId}`
}

export function rememberPebblyTitle(item: PebblyItem | PebblyTitle) {
  const id = onlineId(item.mediaType, item.tmdbId)
  if (getTitle(id)) return
  const date = item.releaseDate
  registerOnlineTitle({
    id,
    tmdbId: item.tmdbId,
    source: 'online',
    kind: item.mediaType === 'tv' ? 'series' : 'movie',
    name: item.title || `${item.mediaType === 'tv' ? 'TV show' : 'Movie'} #${item.tmdbId}`,
    posterPath: item.image ?? '',
    year: Number(date?.slice(0, 4)) || 0,
    releaseDate: date ?? undefined,
    rating: item.rating ?? 0,
    overview: item.overview ?? '',
    certification: '',
    runtime: 0,
    genres: [],
    director: '',
    cast: [],
    country: '',
    collectionIds: [],
    addedAt: 'updatedAt' in item ? item.updatedAt : Date.now(),
  })
}

function pebblyPushItem(
  title: Title | undefined,
  identity: { tmdbId: number; mediaType: 'movie' | 'tv' },
  inWatchlist: boolean,
  status?: WatchStatus,
): PebblyPushItem {
  return {
    tmdbId: identity.tmdbId,
    mediaType: identity.mediaType,
    inWatchlist,
    ...(inWatchlist && status ? { progressStatus: status } : {}),
    ...(title?.name ? { title: title.name.slice(0, 500) } : {}),
    ...(title?.posterPath ? { image: posterUrl(title.posterPath).slice(0, 2048) } : {}),
    ...(title?.rating ? { rating: title.rating } : {}),
    ...(title?.releaseDate ? { releaseDate: title.releaseDate } : {}),
    ...(title?.overview ? { overview: title.overview.slice(0, 5000) } : {}),
  }
}

function collectionItem(id: string): PebblyTitle | null {
  const identity = pebblyIdentity(id)
  if (!identity) return null
  const { inWatchlist: _, ...item } = pebblyPushItem(getTitle(id), identity, true)
  return item
}

function applyCollectionChanges(
  collections: PebblyCollection[],
  changes: PebblyCollectionChange[],
) {
  const byId = new Map(collections.map((collection) => [collection.id, collection]))
  for (const change of changes) {
    const collection = byId.get(change.id)
    if (collection?.readonly) continue
    if (change.op === 'create' && !collection) {
      byId.set(change.id, { id: change.id, name: change.name, readonly: false, items: [] })
    }
    if (!collection) continue
    switch (change.op) {
      case 'rename':
        byId.set(change.id, { ...collection, name: change.name })
        break
      case 'delete':
        byId.delete(change.id)
        break
      case 'add':
        if (!collection.items.some((item) => pebblyKey(item) === pebblyKey(change.item))) {
          byId.set(change.id, { ...collection, items: [...collection.items, change.item] })
        }
        break
      case 'remove':
        byId.set(change.id, {
          ...collection,
          items: collection.items.filter((item) => pebblyKey(item) !== pebblyKey(change.item)),
        })
        break
      case 'reorder': {
        const positions = new Map(change.items.map((item, index) => [pebblyKey(item), index]))
        byId.set(change.id, {
          ...collection,
          items: [...collection.items].sort(
            (a, b) =>
              (positions.get(pebblyKey(a)) ?? Infinity) - (positions.get(pebblyKey(b)) ?? Infinity),
          ),
        })
        break
      }
    }
  }
  return [...byId.values()]
}

function pebblyWatchlistEqual(a: PebblyWatchlist, b: PebblyWatchlist): boolean {
  if (a === b) return true
  if (
    a.episodeQueue !== b.episodeQueue ||
    a.sessions !== b.sessions ||
    (a.episodes !== b.episodes && JSON.stringify(a.episodes) !== JSON.stringify(b.episodes))
  )
    return false
  if (a.items.length !== b.items.length || a.pending.length !== b.pending.length) return false
  if ((a.collections?.length ?? -1) !== (b.collections?.length ?? -1)) return false
  if ((a.collectionQueue?.length ?? 0) !== (b.collectionQueue?.length ?? 0)) return false
  for (let i = 0; i < a.items.length; i += 1) {
    const x = a.items[i]!
    const y = b.items[i]!
    if (
      x.tmdbId !== y.tmdbId ||
      x.mediaType !== y.mediaType ||
      x.inWatchlist !== y.inWatchlist ||
      x.progressStatus !== y.progressStatus ||
      x.reaction !== y.reaction ||
      x.updatedAt !== y.updatedAt ||
      x.title !== y.title ||
      x.image !== y.image
    ) {
      return false
    }
  }
  return (
    JSON.stringify(a.pending) === JSON.stringify(b.pending) &&
    JSON.stringify(a.collections) === JSON.stringify(b.collections) &&
    JSON.stringify(a.collectionQueue) === JSON.stringify(b.collectionQueue)
  )
}

function mergeTitlesById(current: Title[], incoming: Title[]): Title[] {
  if (!incoming.length) return current
  const byId = new Map<string, Title>()
  for (const title of current) byId.set(title.id, title)
  for (const title of incoming) byId.set(title.id, title)
  return Array.from(byId.values())
}

export function AppProvider({ children }: PropsWithChildren) {
  const [preferences, setPreferences] = useState<Preferences>(() =>
    normalizePreferences(readJson<Partial<Preferences>>(KEYS.preferences, {})),
  )
  useLayoutEffect(() => {
    configureHaptics(
      preferences.hapticsEnabled,
      preferences.hapticStrength,
      preferences.hapticFrequency,
    )
  }, [preferences.hapticsEnabled, preferences.hapticStrength, preferences.hapticFrequency])
  const [foreground, setForeground] = useState(isForeground)
  const [online, setOnline] = useState(() => nativeLibrary().isOnline())
  const handlePebblyLink = useRef<(() => void) | undefined>(undefined)
  useEffect(() => {
    FluxStorage.setActivityListener((visible) => {
      setForeground(visible)
      if (visible) handlePebblyLink.current?.()
    })
    return () => FluxStorage.setActivityListener()
  }, [])

  const [offlineDownloads, setOfflineDownloads] = useState<OfflineDownload[]>([])
  const [offlineDownloadsLoaded, setOfflineDownloadsLoaded] = useState(
    () => Platform.OS !== 'android',
  )
  const downloadSnapshot = useRef<{ raw: string; items: OfflineDownload[] } | undefined>(undefined)
  const downloadRequest = useRef(0)
  const refreshDownloads = useCallback(async (): Promise<OfflineDownload[]> => {
    if (Platform.OS !== 'android') return []
    const request = ++downloadRequest.current
    try {
      const raw = await nativeLibrary().listDownloads()
      const previous = downloadSnapshot.current
      if (raw === previous?.raw) return previous.items
      const items = JSON.parse(raw) as OfflineDownload[]
      if (request === downloadRequest.current) {
        downloadSnapshot.current = { raw, items }
        setOfflineDownloads(items)
        if (!previous) pruneOfflineMeta(items)
      }
      return items
    } catch {
      return []
    } finally {
      setOfflineDownloadsLoaded(true)
    }
  }, [])
  useEffect(() => {
    if (foreground) void refreshDownloads()
  }, [foreground, refreshDownloads])
  const hasPendingDownloads = useMemo(
    () =>
      offlineDownloads.some((item) => item.status === 'queued' || item.status === 'downloading'),
    [offlineDownloads],
  )
  useEffect(() => {
    if (!foreground || !hasPendingDownloads) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (isForeground()) await refreshDownloads()
      if (active) timer = setTimeout(tick, 750)
    }
    timer = setTimeout(tick, 750)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [foreground, hasPendingDownloads, refreshDownloads])
  const pauseDownload = useCallback(
    async (key: string) => {
      if (Platform.OS !== 'android') return
      await nativeLibrary().pauseDownload(key)
      await refreshDownloads()
    },
    [refreshDownloads],
  )
  const cancelDownload = useCallback(
    async (key: string) => {
      if (Platform.OS !== 'android') return
      await nativeLibrary().removeDownload(key)
      forgetOfflineMeta(key)
      await refreshDownloads()
    },
    [refreshDownloads],
  )
  useEffect(() => {
    if (!foreground) return
    const refresh = () => setOnline(nativeLibrary().isOnline())
    refresh()
    const timer = setInterval(refresh, 3000)
    return () => clearInterval(timer)
  }, [foreground])
  const [progress, setProgressState] = useState<Record<string, Progress>>(() =>
    Object.fromEntries(
      Object.entries(readJson<Record<string, Progress>>(KEYS.progress, {})).filter(
        ([, item]) => item && Number.isFinite(item.position) && Number.isFinite(item.duration),
      ),
    ),
  )
  const [watchedEpisodes, setWatchedEpisodes] = useState<Record<string, string[]>>(() =>
    Object.fromEntries(
      Object.entries(readJson<Record<string, unknown>>(KEYS.watchedEpisodes, {}))
        .filter(([, value]) => Array.isArray(value))
        .map(([id, value]) => [
          id,
          (value as unknown[]).filter((entry): entry is string => typeof entry === 'string'),
        ]),
    ),
  )
  const [deviceWatchlist, setWatchlist] = useState(() => readStringList(KEYS.watchlist))
  const [deviceWatchStatuses, setWatchStatuses] = useState<Record<string, WatchStatus>>(() => {
    const saved = readJson<Record<string, unknown>>(KEYS.watchStatuses, {})
    return Object.fromEntries(
      deviceWatchlist.map((id) => [id, isWatchStatus(saved[id]) ? saved[id] : 'watch-later']),
    )
  })
  const [moods, setMoods] = useState<Record<string, WatchMood | null>>(() => {
    const saved = readJson<Record<string, unknown>>(KEYS.moods, {})
    return Object.fromEntries(
      Object.entries(saved)
        .filter(([, value]) => value === null || isWatchMood(value))
        .map(([id, value]) => [id, value === null ? null : (value as WatchMood)]),
    )
  })
  const [pebbly, setPebbly] = useState<PebblyConnection>(pebblyConnectionValue)
  const [pebblyPhase, setPebblyPhase] = useState<PebblyPhase>(() =>
    pebbly.token ? 'connected' : 'off',
  )
  const [pebblyError, setPebblyError] = useState('')
  const [pebblyChallenge, setPebblyChallenge] = useState<PebblyLinkChallenge | null>(() => {
    const saved = readJson<PebblyLinkChallenge | null>(KEYS.pebblyChallenge, null)
    return saved && saved.expiresAt > Date.now() ? saved : null
  })
  const pebblyChallengeRef = useRef(pebblyChallenge)
  pebblyChallengeRef.current = pebblyChallenge
  const [pebblyWatchlist, setPebblyWatchlist] = useState(readPebblyWatchlist)
  const [watchlistReady, setWatchlistReady] = useState(!pebbly.token || !online)
  const watchlistLoading = Boolean(pebbly.token && online && !watchlistReady)
  const pebblyWatchlistRef = useRef(pebblyWatchlist)
  const pebblySync = useRef<Promise<void> | null>(null)
  const pebblyPollPromise = useRef<Promise<'approved' | 'pending' | 'terminal'> | null>(null)
  const pebblyGeneration = useRef(0)
  const [hidden, setHidden] = useState(() => readStringList(KEYS.hidden))
  const [hiddenSnapshots, setHiddenSnapshots] = useState<Record<string, HiddenSnapshot>>(() =>
    readJson(KEYS.hiddenSnapshots, {}),
  )
  const [recentSearches, setRecentSearches] = useState(() => readStringList(KEYS.searches))
  useState(() => {
    const saved = readJson<Title[]>(KEYS.savedTitles, []).filter(isStoredTitle)
    setSavedOnlineTitleIds(new Set(saved.map((title) => title.id)))
    for (const title of saved) if (!getTitle(title.id)) registerOnlineTitle(title)
  })
  const [deviceCollections, setCustomCollections] = useState<CustomCollection[]>(() =>
    readJson<CustomCollection[]>(KEYS.collections, [])
      .filter(
        (entry) =>
          entry &&
          typeof entry.id === 'string' &&
          typeof entry.name === 'string' &&
          Array.isArray(entry.titleIds),
      )
      .map((entry) => ({
        ...entry,
        titleIds: entry.titleIds.filter((id) => typeof id === 'string'),
      })),
  )
  const [matches, setMatches] = useState(readLocalMatches)
  const [localCatalogRevision, setLocalCatalogRevision] = useState(0)
  const [libraryRoots, setLibraryRoots] = useState(readLibraryRoots)
  const [serverSession, setServerSessionState] = useState<ServerSession | null>(() =>
    getServerSession(),
  )
  const [serverHome, setServerHome] = useState<ServerHome | null>(null)
  const [serverTitles, setServerTitlesState] = useState<Title[]>([])
  const [serverTmdbCollections, setServerTmdbCollections] = useState<ServerTmdbCollection[]>([])
  const [serverCollectionsRequested, setServerCollectionsRequested] = useState(false)
  const requestServerCollections = useCallback(() => setServerCollectionsRequested(true), [])
  const serverCatalogEnabled = ['all', 'server'].includes(preferences.source)
  const appliedServerSession = useRef<ServerSession | null>(null)
  const [serverStatus, setServerStatus] = useState<
    'disconnected' | 'loading' | 'connected' | 'error'
  >(() => (serverSession ? (serverCatalogEnabled ? 'loading' : 'connected') : 'disconnected'))
  const [serverError, setServerError] = useState('')
  const resumeDownload = useCallback(
    async (item: OfflineDownload) => {
      if (Platform.OS !== 'android') return
      const result = await nativeLibrary().resumeDownload(item.key)
      if (result === 'missing-source') {
        const parsed = parseOfflineKey(item.key)
        if (
          parsed?.kind === 'server' &&
          serverSession &&
          serverSession.serverId === parsed.serverId &&
          serverSession.user.id === parsed.userId
        ) {
          await queueServerDownload(serverSession, parsed.fileId, item.name, item.certification)
        } else {
          throw new Error('Could not resume this download.')
        }
      }
      await refreshDownloads()
    },
    [refreshDownloads, serverSession],
  )
  const serverRequestRef = useRef(0)
  const pebblyRef = useRef(pebbly)
  pebblyRef.current = pebbly

  usePersistedJson(KEYS.preferences, preferences)
  usePersistedJson(KEYS.progress, progress)
  usePersistedJson(KEYS.watchedEpisodes, watchedEpisodes)
  usePersistedJson(KEYS.watchlist, deviceWatchlist)
  usePersistedJson(KEYS.watchStatuses, deviceWatchStatuses)
  usePersistedJson(KEYS.moods, moods)
  usePersistedJson(KEYS.pebbly, pebbly)
  usePersistedJson(KEYS.pebblyChallenge, pebblyChallenge)
  usePersistedJson(KEYS.hidden, hidden)
  usePersistedJson(KEYS.hiddenSnapshots, hiddenSnapshots)
  usePersistedJson(KEYS.searches, recentSearches)
  usePersistedJson(KEYS.collections, deviceCollections)
  usePersistedJson(KEYS.matches, matches)
  usePersistedJson(KEYS.library, libraryRoots)

  const setPreference = useCallback(
    <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
      setPreferences((current) => ({ ...current, [key]: value }))
    },
    [],
  )

  const serverTitlesRef = useRef(serverTitles)
  serverTitlesRef.current = serverTitles
  const serverSessionRef = useRef(serverSession)
  serverSessionRef.current = serverSession
  const serverWatchOutboxRef = useRef<ServerWatchOp[]>(
    readJson<ServerWatchOp[]>(KEYS.serverWatchOutbox, []),
  )
  const serverEpisodeProgress = useRef<ServerHome['episodeProgress']>({})
  const serverWatchFlush = useRef<{ session: ServerSession; promise: Promise<void> } | null>(null)
  const watchedEpisodesRef = useRef(watchedEpisodes)
  watchedEpisodesRef.current = watchedEpisodes

  const enqueueServerWatch = useCallback((op: ServerWatchOp) => {
    const filtered = serverWatchOutboxRef.current.filter((entry) => entry.itemId !== op.itemId)
    const next = [...filtered, op]
    serverWatchOutboxRef.current = next
    writeJson(KEYS.serverWatchOutbox, next)
  }, [])

  const flushServerWatchOutbox = useCallback(async (session: ServerSession) => {
    if (serverWatchFlush.current?.session === session) return serverWatchFlush.current.promise
    const attempted = new Set<ServerWatchOp>()
    const promise = (async () => {
      while (getServerSession() === session) {
        const op = serverWatchOutboxRef.current.find((entry) => !attempted.has(entry))
        if (!op) return
        attempted.add(op)
        try {
          if (op.kind === 'progress') {
            await reportServerProgress(session, op.itemId, op.position, op.duration, op.played)
          } else if (op.kind === 'played') {
            await setServerWatched(session, op.itemId, op.played)
          } else {
            await clearServerWatch(session, op.itemId)
          }
          if (getServerSession() !== session) return
          const pending = serverWatchOutboxRef.current
          const next = pending.filter((entry) => entry !== op)
          if (next.length !== pending.length) {
            serverWatchOutboxRef.current = next
            writeJson(KEYS.serverWatchOutbox, next)
          }
        } catch (error) {
          if (error instanceof ServerUnauthorizedError) throw error
        }
      }
    })()
    serverWatchFlush.current = { session, promise }
    try {
      await promise
    } finally {
      if (serverWatchFlush.current?.promise === promise) serverWatchFlush.current = null
    }
  }, [])

  const dispatchServerWatch = useCallback(
    (session: ServerSession | null, op: ServerWatchOp) => {
      enqueueServerWatch(op)
      if (session) void flushServerWatchOutbox(session).catch(() => {})
    },
    [enqueueServerWatch, flushServerWatchOutbox],
  )

  const syncServerTitleDetail = useCallback((title: Title) => {
    if (title.source !== 'server') return
    const pendingIds = new Set(serverWatchOutboxRef.current.map((entry) => entry.itemId))
    if (title.kind === 'movie') {
      if (title.server?.itemId && pendingIds.has(title.server.itemId)) return
      const watch = title.serverWatch
      if (watch && (watch.played || (watch.position > 0 && watch.duration > 0))) {
        const dur = watch.duration > 0 ? watch.duration : Math.max(title.runtime, 1) * 60
        setProgressState((current) => ({
          ...current,
          [title.id]: {
            position: watch.played ? Math.max(watch.position, dur) : watch.position,
            duration: dur,
          },
        }))
      } else if (watch === undefined) {
        setProgressState((current) => {
          if (!current[title.id]) return current
          const next = { ...current }
          delete next[title.id]
          return next
        })
      }
      return
    }
    const episodes = Object.values(title.onlineEpisodes ?? {}).flat()
    if (!episodes.length) return
    const serverPlayed = new Set<string>()
    let resumeEp:
      { season: number; episode: number; position: number; duration: number } | undefined
    for (const ep of episodes) {
      const watch = ep.serverWatch
      if (!watch) continue
      if (ep.itemId && pendingIds.has(ep.itemId)) {
        if (
          watchedEpisodesRef.current[title.id]?.includes(episodeWatchKey(ep.season, ep.episode))
        ) {
          serverPlayed.add(episodeWatchKey(ep.season, ep.episode))
        }
        continue
      }
      if (watch.played || (watch.duration > 0 && watch.position / watch.duration >= 0.95)) {
        serverPlayed.add(episodeWatchKey(ep.season, ep.episode))
      } else if (watch.position > 0 && watch.duration > 0) {
        resumeEp = {
          season: ep.season,
          episode: ep.episode,
          position: watch.position,
          duration: watch.duration,
        }
      }
    }
    setWatchedEpisodes((current) => {
      const prev = current[title.id] ?? []
      const next = [...serverPlayed]
      if (prev.length === next.length && prev.every((k) => serverPlayed.has(k))) return current
      if (!next.length) {
        if (!prev.length) return current
        const copy = { ...current }
        delete copy[title.id]
        return copy
      }
      return { ...current, [title.id]: next }
    })
    if (
      resumeEp &&
      !serverEpisodeProgress.current[title.id] &&
      !episodes.some((ep) => ep.itemId != null && pendingIds.has(ep.itemId))
    ) {
      setProgressState((current) => ({ ...current, [title.id]: resumeEp }))
    }
  }, [])

  const syncServerHome = useCallback((home: ServerHome) => {
    setServerHome(home)
    serverEpisodeProgress.current = home.episodeProgress
    const pendingIds = new Set(serverWatchOutboxRef.current.map((entry) => entry.itemId))
    const resume = Object.entries(home.episodeProgress).filter(
      ([, episode]) => !pendingIds.has(episode.itemId),
    )
    if (!resume.length) return
    setProgressState((current) => {
      const next = { ...current }
      for (const [id, { season, episode, position, duration }] of resume) {
        next[id] = { season, episode, position, duration }
      }
      return next
    })
  }, [])

  const applyServer = useCallback(
    async (session: ServerSession) => {
      appliedServerSession.current = session
      const requestId = ++serverRequestRef.current
      const isCurrent = () => serverRequestRef.current === requestId
      setServerStatus('loading')
      setServerError('')

      const ingestTitles = (items: Title[], authoritative = false) => {
        if (!items.length || !isCurrent()) return
        setServerTitlesState((current) => mergeTitlesById(current, items))
        const pendingIds = new Set(serverWatchOutboxRef.current.map((entry) => entry.itemId))
        const seeded: Record<string, Progress> = {}
        const cleared = new Set<string>()
        for (const title of items) {
          if (title.server?.itemId && pendingIds.has(title.server.itemId)) continue
          const watch = title.serverWatch
          if (watch && (watch.played || (watch.position > 0 && watch.duration > 0))) {
            const duration = watch.duration > 0 ? watch.duration : Math.max(title.runtime, 1) * 60
            seeded[title.id] = {
              position: watch.played ? Math.max(watch.position, duration) : watch.position,
              duration,
            }
          } else if (authoritative && title.kind === 'movie' && !watch) {
            cleared.add(title.id)
          }
        }
        if (Object.keys(seeded).length > 0 || cleared.size > 0) {
          setProgressState((current) => {
            const next = { ...current, ...seeded }
            for (const id of cleared) delete next[id]
            return next
          })
        }
      }

      const handleUnauthorized = async () => {
        if (!isCurrent()) return
        serverRequestRef.current += 1
        await disconnectServerSession()
        setServerSessionState(null)
        serverEpisodeProgress.current = {}
        setServerHome(null)
        setServerTitlesState([])
        setServerStatus('disconnected')
        setServerError('The server session expired. Sign in again to browse its library.')
        setPreferences((current) =>
          current.connected ? { ...current, connected: false } : current,
        )
      }

      try {
        await flushServerWatchOutbox(session)
      } catch (error) {
        if (error instanceof ServerUnauthorizedError) {
          await handleUnauthorized()
          return
        }
      }
      if (!isCurrent()) return

      let homeLoaded = false
      let titlesLoaded = false
      let loadedTitles: Title[] = []

      const homeResult = await loadServerHome(session)
        .then((home) => {
          if (!isCurrent()) return
          homeLoaded = true
          syncServerHome(home)
          ingestTitles([
            ...home.rows.flatMap((row) => row.items),
            ...(home.featured ? [home.featured] : []),
          ])
          setServerStatus('connected')
          return null
        })
        .catch((error: unknown) => error)
      if (!isCurrent()) return
      if (homeResult instanceof ServerUnauthorizedError) {
        await handleUnauthorized()
        return
      }

      const titlesPromise = loadServerTitles(session).then((titles) => {
        if (!isCurrent()) return
        titlesLoaded = true
        loadedTitles = titles
        ingestTitles(titles, true)
      })

      const watchlistPromise = loadServerWatchlist(session).then((watchItems) => {
        if (!isCurrent()) return
        ingestTitles(watchItems)
        if (watchItems.length) {
          setWatchlist((current) => {
            const next = [...current]
            for (const title of watchItems) if (!next.includes(title.id)) next.unshift(title.id)
            return next.length === current.length ? current : next
          })
        }
      })

      const results = await Promise.allSettled([titlesPromise, watchlistPromise])
      if (!isCurrent()) return

      const rejected = results.filter(
        (entry): entry is PromiseRejectedResult => entry.status === 'rejected',
      )
      const unauthorized = rejected.find((entry) => entry.reason instanceof ServerUnauthorizedError)
      if (unauthorized) {
        await handleUnauthorized()
        return
      }
      if (!homeLoaded && !titlesLoaded) {
        const firstError = homeResult ?? rejected[0]?.reason
        setServerStatus('error')
        setServerError(
          firstError instanceof Error ? firstError.message : 'Could not load the server library.',
        )
        return
      }
      if (homeLoaded || titlesLoaded) {
        setServerStatus('connected')
      }

      // Hydrate series details in bounded batches so episode watched states sync back immediately on sign-in.
      const seriesList = loadedTitles.filter((item) => item.kind === 'series')
      if (seriesList.length) {
        let cursor = 0
        const worker = async () => {
          while (isCurrent() && cursor < seriesList.length) {
            const item = seriesList[cursor++]!
            try {
              const detailed = await loadServerDetail(session, item)
              if (isCurrent()) syncServerTitleDetail(detailed)
            } catch {}
          }
        }
        void Promise.all(Array.from({ length: Math.min(4, seriesList.length) }, worker))
      }
    },
    [flushServerWatchOutbox, syncServerHome, syncServerTitleDetail],
  )

  useEffect(() => {
    const session = getServerSession()
    if (!session) {
      setPreferences((current) => (current.connected ? { ...current, connected: false } : current))
      return
    }
    setPreferences((current) =>
      current.connected && current.serverUrl === session.address
        ? current
        : { ...current, connected: true, serverUrl: session.address },
    )
  }, [])

  useEffect(() => {
    if (!serverCatalogEnabled || !serverSession || appliedServerSession.current === serverSession)
      return
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => {
      timer = setTimeout(() => {
        if (appliedServerSession.current !== serverSession) void applyServer(serverSession)
      }, 0)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [applyServer, serverCatalogEnabled, serverSession])

  const wasForeground = useRef(foreground)
  useEffect(() => {
    const resumed = foreground && !wasForeground.current
    wasForeground.current = foreground
    if (!resumed || !serverSession || !serverCatalogEnabled) return
    let live = true
    const requestId = serverRequestRef.current
    void flushServerWatchOutbox(serverSession)
      .then(() => loadServerHome(serverSession))
      .then((home) => {
        if (
          live &&
          serverRequestRef.current === requestId &&
          getServerSession() === serverSession
        ) {
          syncServerHome(home)
        }
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [flushServerWatchOutbox, foreground, serverCatalogEnabled, serverSession, syncServerHome])

  const connectServer = useCallback(
    async (address: string, auth: ServerAuth) => {
      serverRequestRef.current += 1
      setServerStatus('loading')
      setServerError('')
      try {
        const session = await authenticateServer(address, auth)
        await connectServerSession(session)
        const loading = applyServer(session)
        setServerSessionState(session)
        setPreferences((current) => ({ ...current, connected: true, serverUrl: session.address }))
        await loading
      } catch (error) {
        setServerStatus('error')
        setServerError(error instanceof Error ? error.message : 'Could not connect to the server.')
        throw error
      }
    },
    [applyServer],
  )

  const refreshServer = useCallback(async () => {
    if (!serverSession) return
    await applyServer(serverSession)
  }, [serverSession, applyServer])

  const disconnectServer = useCallback(async () => {
    serverRequestRef.current += 1
    await disconnectServerSession()
    setServerSessionState(null)
    serverEpisodeProgress.current = {}
    setServerHome(null)
    setServerTitlesState([])
    setServerStatus('disconnected')
    setServerError('')
    setPreferences((current) => (current.connected ? { ...current, connected: false } : current))
  }, [])

  const resolveServerTitle = useCallback((id: string): Title | undefined => {
    const direct = getTitle(id)
    if (direct?.source === 'server') return direct
    if (!direct) return undefined
    return serverTitlesRef.current.find(
      (candidate) =>
        candidate.kind === direct.kind &&
        (direct.tmdbId && candidate.tmdbId
          ? candidate.tmdbId === direct.tmdbId
          : candidate.name.toLowerCase() === direct.name.toLowerCase() &&
            (!direct.year || !candidate.year || candidate.year === direct.year)),
    )
  }, [])

  const storePebblyWatchlist = useCallback((next: PebblyWatchlist) => {
    if (pebblyWatchlistEqual(pebblyWatchlistRef.current, next)) return
    pebblyWatchlistRef.current = next
    writeJson(KEYS.pebblyWatchlist, next)
    setPebblyWatchlist(next)
  }, [])

  const syncedEpisodes = useMemo(() => {
    const result = new Map<string, boolean>()
    for (const mark of [
      ...(pebblyWatchlist.episodes ?? []),
      ...(pebblyWatchlist.episodeQueue ?? []),
    ])
      result.set(episodeKey(mark), mark.isWatched)
    return result
  }, [pebblyWatchlist.episodes, pebblyWatchlist.episodeQueue])
  const queueEpisodes = useCallback(
    (
      id: string,
      episodes: ReadonlyArray<{ season: number; episode: number }>,
      isWatched: boolean,
    ) => {
      const identity = pebblyIdentity(id)
      if (!pebblyRef.current.token.startsWith('flux_tracking_') || identity?.mediaType !== 'tv')
        return
      const state = pebblyWatchlistRef.current
      const marks = episodes
        .filter((ep) => ep.season >= 0 && ep.episode >= 1)
        .map(({ season, episode }) => ({ tmdbId: identity.tmdbId, season, episode, isWatched }))
      if (marks.length)
        storePebblyWatchlist({
          ...state,
          episodeQueue: mergeEpisodeMarks(state.episodeQueue ?? [], marks),
        })
    },
    [storePebblyWatchlist],
  )
  const recordViewing = useCallback(
    (id: string, next: Progress, seconds: number) => {
      const identity = pebblyIdentity(id)
      if (
        !pebblyRef.current.token.startsWith('flux_tracking_') ||
        !identity ||
        seconds < 1 ||
        next.duration <= 0
      )
        return
      const state = pebblyWatchlistRef.current
      const endedAt = Date.now()
      const session: ViewingSession = {
        ...identity,
        season: next.season,
        episode: next.episode,
        clientEventId: 'flux-' + endedAt + '-' + Math.random().toString(36).slice(2),
        startedAt: endedAt - Math.round(seconds * 1000),
        endedAt,
        watchedSeconds: Math.min(86400, Math.round(seconds)),
        progressPercent: Math.min(
          100,
          Math.max(0, Math.round((next.position * 100) / next.duration)),
        ),
      }
      storePebblyWatchlist({ ...state, sessions: [...(state.sessions ?? []), session] })
    },
    [storePebblyWatchlist],
  )

  const pushPebblyWatchState = useCallback(
    (id: string, started: boolean, done: boolean, percent?: number) => {
      if (!pebblyRef.current.token) return
      const identity = pebblyIdentity(id)
      if (!identity) return
      const current = pebblyWatchlistRef.current
      const key = pebblyKey(identity)
      const existing = [...current.pending, ...current.items].find(
        (item) => pebblyKey(item) === key,
      )
      const target = pebblyPlaybackStatus(existing, started, done)
      const updatePercent =
        identity.mediaType === 'movie' &&
        started &&
        existing?.inWatchlist !== false &&
        percent !== undefined &&
        Math.abs(percent - (existing?.progress ?? 0)) >= 5
      if (!target && !updatePercent) return
      const title = getTitle(id)
      const next = pebblyPushItem(
        title,
        identity,
        true,
        target ?? existing?.progressStatus ?? undefined,
      )
      if (identity.mediaType === 'movie' && percent !== undefined)
        next.progress = done ? 100 : percent
      storePebblyWatchlist({
        ...current,
        pending: queuePebblyEdit(current.pending, next),
      })
    },
    [storePebblyWatchlist],
  )

  const syncServerProgress = useCallback(
    (id: string, next: Progress, itemIdOverride?: number) => {
      const played = next.duration > 0 && next.position / next.duration >= 0.95
      const serverTitle = resolveServerTitle(id)
      const session = serverSessionRef.current
      const { season, episode } = next
      const send = (itemId: number | null | undefined) => {
        if (itemId)
          dispatchServerWatch(session, {
            kind: 'progress',
            itemId,
            position: next.position,
            duration: next.duration,
            played,
          })
      }
      if (itemIdOverride) {
        send(itemIdOverride)
      } else if (serverTitle?.kind === 'series' && season != null && episode != null) {
        const itemId = serverTitle.onlineEpisodes?.[season]?.find(
          (e) => e.episode === episode,
        )?.itemId
        if (itemId) {
          send(itemId)
        } else if (session && !serverTitle.onlineSeasonsLoaded?.includes(season)) {
          void loadServerDetail(session, serverTitle)
            .then((detail) => {
              if (getServerSession() === session) {
                send(detail.onlineEpisodes?.[season]?.find((e) => e.episode === episode)?.itemId)
              }
            })
            .catch(() => {})
        }
      } else if (serverTitle?.kind === 'movie') {
        send(serverTitle.server?.itemId)
      }
      const title = getTitle(id)
      const episodes = Object.values(title?.onlineEpisodes ?? {}).flat()
      const state = pebblyWatchlistRef.current
      const synced =
        title?.tmdbId && state.episodes
          ? new Set(
              mergeEpisodeMarks(state.episodes, state.episodeQueue ?? [])
                .filter((m) => m.tmdbId === title.tmdbId && m.isWatched)
                .map((m) => episodeWatchKey(m.season, m.episode)),
            )
          : null
      const done =
        played &&
        (title?.kind === 'movie' ||
          seriesComplete(title?.seasons, episodes, (season, episode) => {
            if (next.season === season && next.episode === episode) return true
            const key = episodeWatchKey(season, episode)
            return synced?.has(key) ?? watchedEpisodesRef.current[id]?.includes(key) ?? false
          }))
      pushPebblyWatchState(
        id,
        next.position >= 30 || played,
        done,
        next.duration > 0
          ? Math.max(0, Math.min(100, Math.round((next.position * 100) / next.duration)))
          : undefined,
      )
    },
    [dispatchServerWatch, pushPebblyWatchState, resolveServerTitle],
  )

  const syncServerTitleWatched = useCallback(
    (id: string, watched: boolean) => {
      const serverTitle = resolveServerTitle(id)
      if (serverTitle?.server?.itemId) {
        dispatchServerWatch(serverSessionRef.current, {
          kind: 'played',
          itemId: serverTitle.server.itemId,
          played: watched,
        })
      }
      pushPebblyWatchState(id, watched, watched)
    },
    [dispatchServerWatch, pushPebblyWatchState, resolveServerTitle],
  )

  const clearServerTitleWatch = useCallback(
    (id: string) => {
      const serverTitle = resolveServerTitle(id)
      if (serverTitle?.server?.itemId) {
        dispatchServerWatch(serverSessionRef.current, {
          kind: 'clear',
          itemId: serverTitle.server.itemId,
        })
      }
    },
    [dispatchServerWatch, resolveServerTitle],
  )

  const setProgress = useCallback(
    (id: string, next: Progress) => {
      setProgressState((current) => ({ ...current, [id]: next }))
      if (
        next.season != null &&
        next.episode != null &&
        next.duration > 0 &&
        next.position / next.duration >= 0.95
      ) {
        const key = episodeWatchKey(next.season, next.episode)
        const identity = pebblyIdentity(id)
        if (
          identity &&
          !syncedEpisodes.get(
            episodeKey({ tmdbId: identity.tmdbId, season: next.season, episode: next.episode }),
          )
        )
          queueEpisodes(id, [{ season: next.season, episode: next.episode }], true)
        setWatchedEpisodes((current) => {
          const list = current[id] ?? []
          return list.includes(key) ? current : { ...current, [id]: [...list, key] }
        })
      }
    },
    [syncedEpisodes, queueEpisodes],
  )

  const progressFor = useCallback((id: string) => progress[id], [progress])

  const isEpisodeWatched = useCallback(
    (id: string, season: number, episode: number) => {
      const identity = pebbly.token && pebblyIdentity(id)
      if (identity && identity.mediaType === 'tv') {
        const saved = syncedEpisodes.get(episodeKey({ tmdbId: identity.tmdbId, season, episode }))
        if (saved !== undefined) return saved
        if (pebblyWatchlist.episodes) return false
      }
      if (watchedEpisodes[id]?.includes(episodeWatchKey(season, episode))) return true
      const entry = progress[id]
      return Boolean(
        entry &&
        entry.season === season &&
        entry.episode === episode &&
        entry.duration > 0 &&
        entry.position / entry.duration >= 0.95,
      )
    },
    [progress, watchedEpisodes, pebbly.token, pebblyWatchlist.episodes, syncedEpisodes],
  )

  const setEpisodesWatched = useCallback(
    (
      id: string,
      episodes: ReadonlyArray<{ season: number; episode: number }>,
      watched: boolean,
    ) => {
      if (!episodes.length) return
      queueEpisodes(id, episodes, watched)
      const keys = episodes.map((item) => episodeWatchKey(item.season, item.episode))
      const keySet = new Set(keys)
      const identity = pebbly.token && pebblyIdentity(id)
      const nextWatchedSet =
        identity && pebblyWatchlist.episodes
          ? new Set(
              mergeEpisodeMarks(pebblyWatchlist.episodes, pebblyWatchlist.episodeQueue ?? [])
                .filter((m) => m.tmdbId === identity.tmdbId && m.isWatched)
                .map((m) => episodeWatchKey(m.season, m.episode)),
            )
          : new Set(watchedEpisodesRef.current[id] ?? [])
      if (watched) {
        for (const k of keys) nextWatchedSet.add(k)
      } else {
        for (const k of keys) nextWatchedSet.delete(k)
      }
      setWatchedEpisodes((current) => {
        const existing = current[id] ?? []
        if (watched) {
          const merged = [...new Set([...existing, ...keys])]
          return merged.length === existing.length ? current : { ...current, [id]: merged }
        }
        const filtered = existing.filter((entry) => !keySet.has(entry))
        if (filtered.length === existing.length) return current
        if (filtered.length === 0) {
          const next = { ...current }
          delete next[id]
          return next
        }
        return { ...current, [id]: filtered }
      })
      if (!watched) {
        setProgressState((current) => {
          const entry = current[id]
          if (
            !entry ||
            entry.season == null ||
            entry.episode == null ||
            entry.duration <= 0 ||
            entry.position / entry.duration < 0.95 ||
            !keySet.has(episodeWatchKey(entry.season, entry.episode))
          ) {
            return current
          }
          return { ...current, [id]: { ...entry, position: 0 } }
        })
      }
      const serverTitle = resolveServerTitle(id)
      if (serverTitle) {
        for (const ep of episodes) {
          const serverEp = serverTitle.onlineEpisodes?.[ep.season]?.find(
            (item) => item.episode === ep.episode,
          )
          if (serverEp?.itemId) {
            dispatchServerWatch(serverSessionRef.current, {
              kind: 'played',
              itemId: serverEp.itemId,
              played: watched,
            })
          }
        }
      }
      const title = getTitle(id)
      const allEpisodes = Object.values(title?.onlineEpisodes ?? {}).flat()
      const allDone = seriesComplete(title?.seasons, allEpisodes, (season, episode) =>
        nextWatchedSet.has(episodeWatchKey(season, episode)),
      )
      pushPebblyWatchState(id, nextWatchedSet.size > 0, allDone)
    },
    [
      dispatchServerWatch,
      pushPebblyWatchState,
      resolveServerTitle,
      queueEpisodes,
      pebbly.token,
      pebblyWatchlist,
    ],
  )

  const setEpisodeWatched = useCallback(
    (id: string, season: number, episode: number, watched: boolean) => {
      setEpisodesWatched(id, [{ season, episode }], watched)
    },
    [setEpisodesWatched],
  )

  const playbackProgress = useMemo(
    () => ({
      progress,
      progressFor,
      setProgress,
      isEpisodeWatched,
      setEpisodeWatched,
      setEpisodesWatched,
    }),
    [progress, progressFor, setProgress, isEpisodeWatched, setEpisodeWatched, setEpisodesWatched],
  )

  const toggleHidden = useCallback(
    (id: string) => {
      const hiding = !hidden.includes(id)
      if (hiding) {
        const title = getTitle(id)
        if (title) {
          setHiddenSnapshots((current) => ({
            ...current,
            [id]: {
              name: title.name,
              year: title.year,
              kind: title.kind,
              posterPath: title.posterPath,
            },
          }))
        }
      } else {
        setHiddenSnapshots((current) => {
          if (!current[id]) return current
          const next = { ...current }
          delete next[id]
          return next
        })
      }
      setHidden((current) => (hiding ? [id, ...current] : current.filter((entry) => entry !== id)))
    },
    [hidden],
  )

  const hiddenSet = useMemo(() => new Set(hidden), [hidden])
  const isHidden = useCallback((id: string) => hiddenSet.has(id), [hiddenSet])

  const rememberSearch = useCallback((query: string) => {
    const trimmed = query.trim()
    if (!trimmed) return
    setRecentSearches((current) =>
      [trimmed, ...current.filter((entry) => entry !== trimmed)].slice(0, 8),
    )
  }, [])

  const [familyCertOverrides, setFamilyCertOverrides] = useState<Record<string, string>>({})
  const [familyRatingsLoading, setFamilyRatingsLoading] = useState(false)
  const familyCertCheckedRef = useRef<Set<string>>(new Set())
  const familyCertRegionRef = useRef(preferences.familyRegion)
  if (familyCertRegionRef.current !== preferences.familyRegion) {
    familyCertRegionRef.current = preferences.familyRegion
    familyCertCheckedRef.current = new Set()
  }

  const isFamilyAllowed = useCallback(
    (title: Title) => {
      const override =
        title.tmdbId > 0
          ? familyCertOverrides[
              `${preferences.familyRegion}:${title.kind === 'series' ? 'tv' : 'movie'}:${title.tmdbId}`
            ]
          : undefined
      const certification = override !== undefined ? override : title.certification
      return familyAllows(certification, preferences.familyLevel, preferences.familyBlockUnrated)
    },
    [
      familyCertOverrides,
      preferences.familyRegion,
      preferences.familyLevel,
      preferences.familyBlockUnrated,
    ],
  )

  const [indexedTitles, setIndexedTitles] = useState<Title[]>()
  const localTitles = indexedTitles ?? EMPTY_TITLES
  const localCatalogLoading = Boolean(libraryRoots.length && !indexedTitles)
  useEffect(() => {
    const iterator = iterateScannedTitles(libraryRoots, matches)
    const titles: Title[] = []
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const indexLibrary = () => {
      const deadline = Date.now() + 4
      do {
        const next = iterator.next()
        if (next.done) {
          setScannedTitles(titles)
          setIndexedTitles(titles)
          setLocalCatalogRevision((revision) => revision + 1)
          return
        }
        if (next.value) titles.push(next.value)
      } while (Date.now() < deadline)
      frame = requestAnimationFrame(() => {
        timer = setTimeout(indexLibrary, 0)
      })
    }
    frame = requestAnimationFrame(() => {
      timer = setTimeout(indexLibrary, 0)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
      iterator.return(undefined)
    }
  }, [libraryRoots, matches])
  useMemo(() => setCatalogServerTitles(serverTitles), [serverTitles])

  const libraryTitles = useMemo(
    () => [
      ...(preferences.source === 'server' ? [] : localTitles),
      ...(preferences.source === 'device' ? [] : serverTitles),
    ],
    [localTitles, serverTitles, preferences.source],
  )

  useEffect(() => {
    setServerTmdbCollections([])
    if (
      !serverCollectionsRequested ||
      !serverSession ||
      serverStatus !== 'connected' ||
      !serverCatalogEnabled ||
      preferences.familyLevel !== 'off'
    )
      return
    let active = true
    void loadServerTmdbCollections(serverSession)
      .then((collections) => {
        if (active) setServerTmdbCollections(collections)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [
    serverCollectionsRequested,
    serverSession,
    serverStatus,
    serverCatalogEnabled,
    preferences.familyLevel,
  ])

  const syncPebbly = useCallback(async () => {
    const { url, token } = pebblyRef.current
    if (!token) return
    if (pebblySync.current) return pebblySync.current
    const generation = pebblyGeneration.current
    const operation = (async () => {
      setPebblyPhase('syncing')
      setPebblyError('')
      const isCurrent = () => pebblyGeneration.current === generation
      try {
        const items = await loadPebblyWatchlist(url, token)
        if (!isCurrent()) return
        storePebblyWatchlist({ ...pebblyWatchlistRef.current, items })
        setWatchlistReady(true)
        while (isCurrent()) {
          const batch = pebblyWatchlistRef.current.pending.slice(0, 100)
          if (batch.length) {
            const items = await pushPebblyWatchlist(url, token, batch)
            if (!isCurrent()) return
            const current = pebblyWatchlistRef.current
            storePebblyWatchlist({
              ...current,
              items,
              pending: current.pending.filter((item) => !batch.includes(item)),
            })
            continue
          }
          const change = pebblyWatchlistRef.current.collectionQueue?.[0]
          let collections: PebblyCollection[]
          try {
            collections = await loadPebblyCollections(url, token, change)
          } catch (error) {
            if (!isCurrent()) return
            if (
              change &&
              error instanceof PebblyResponseError &&
              [400, 403, 409].includes(error.status)
            ) {
              const current = pebblyWatchlistRef.current
              storePebblyWatchlist({
                ...current,
                collectionQueue: current.collectionQueue?.filter((item) => item !== change),
              })
            }
            throw error
          }
          if (!isCurrent()) return
          const current = pebblyWatchlistRef.current
          storePebblyWatchlist({
            ...current,
            collections,
            collectionQueue: current.collectionQueue?.filter((item) => item !== change),
          })
          if (!current.pending.length && !current.collectionQueue?.some((item) => item !== change))
            break
        }
        if (!isCurrent()) return
        if (token.startsWith('flux_tracking_')) {
          const connection = { url, token }
          while (isCurrent()) {
            const batch = episodeBatch(pebblyWatchlistRef.current.episodeQueue ?? [])
            if (!batch) break
            await pebblyAction(connection, 'markSeasonEpisodesWatched', batch.data)
            if (!isCurrent()) return
            const state = pebblyWatchlistRef.current
            storePebblyWatchlist({
              ...state,
              episodes: mergeEpisodeMarks(state.episodes ?? [], batch.marks),
              episodeQueue: state.episodeQueue?.filter((mark) => !batch.marks.includes(mark)),
            })
          }
          while (isCurrent()) {
            const session = pebblyWatchlistRef.current.sessions?.[0]
            if (!session) break
            await pebblyAction(connection, 'recordWatchSession', session)
            if (!isCurrent()) return
            const state = pebblyWatchlistRef.current
            storePebblyWatchlist({
              ...state,
              sessions: state.sessions?.filter((item) => item !== session),
            })
          }
          const episodes = await pebblyAction<EpisodeMark[]>(connection, 'getAllEpisodeProgress')
          if (!isCurrent()) return
          if (!Array.isArray(episodes)) throw new Error('Invalid episode history.')
          storePebblyWatchlist({
            ...pebblyWatchlistRef.current,
            episodes: episodes.map(({ tmdbId, season, episode, isWatched }) => ({
              tmdbId,
              season,
              episode,
              isWatched,
            })),
          })
        }
        setPebbly((current) => ({ ...current, lastSyncAt: Date.now() }))
        setPebblyPhase('connected')
      } catch (error) {
        if (!isCurrent()) return
        setWatchlistReady(true)
        setPebblyPhase('error')
        setPebblyError(error instanceof Error ? error.message : 'Could not sync with Pebbly.')
        throw error
      }
    })()
    pebblySync.current = operation
    try {
      await operation
    } finally {
      if (pebblySync.current === operation) pebblySync.current = null
    }
  }, [storePebblyWatchlist])

  const connectPebbly = useCallback(
    async (url: string, token: string) => {
      const base = pebblyBaseUrl(url)
      const trimmed = token.trim()
      if (!trimmed) throw new Error('Could not complete Pebbly link.')
      setPebblyPhase('connecting')
      setPebblyError('')
      try {
        const items = await loadPebblyWatchlist(base, trimmed)
        let collections: PebblyCollection[] | undefined
        try {
          collections = await loadPebblyCollections(base, trimmed)
        } catch (error) {
          if (!(error instanceof PebblyResponseError) || error.status !== 404) throw error
        }
        storePebblyWatchlist({ items, pending: [], collections })
        setWatchlistReady(true)
        const next = { url: base, token: trimmed, lastSyncAt: Date.now() }
        pebblyGeneration.current += 1
        pebblyRef.current = next
        pebblyChallengeRef.current = null
        setPebblyChallenge(null)
        setPebbly(next)
        setPebblyPhase('connected')
      } catch (error) {
        setPebblyPhase('error')
        setPebblyError(error instanceof Error ? error.message : 'Could not connect to Pebbly.')
        throw error
      }
    },
    [storePebblyWatchlist],
  )

  const expirePebblyChallenge = useCallback(
    (message = 'The linking code expired. Request a new code.') => {
      pebblyChallengeRef.current = null
      removeValue(KEYS.pebblyChallenge)
      setPebblyChallenge(null)
      if (!pebblyRef.current.token) {
        setPebblyPhase('error')
        setPebblyError(message)
      }
    },
    [],
  )

  const startPebblyDeviceLink = useCallback(async (url?: string) => {
    const previous = pebblyChallengeRef.current
    if (previous) {
      void cancelPebblyLinkRequest(previous.url, previous.deviceCode)
    }
    setPebblyError('')
    const challenge = await startPebblyLink(url ?? pebblyRef.current.url)
    pebblyChallengeRef.current = challenge
    setPebblyChallenge(challenge)
    if (!pebblyRef.current.token) setPebblyPhase('off')
    return challenge
  }, [])

  const cancelPebblyLink = useCallback(() => {
    const previous = pebblyChallengeRef.current
    if (previous) {
      void cancelPebblyLinkRequest(previous.url, previous.deviceCode)
    }
    pebblyChallengeRef.current = null
    removeValue(KEYS.pebblyChallenge)
    setPebblyChallenge(null)
    setPebblyError('')
    if (!pebblyRef.current.token) setPebblyPhase('off')
  }, [])

  useEffect(() => {
    if (!pebblyChallenge || pebbly.token) return
    const remaining = pebblyChallenge.expiresAt - Date.now()
    if (remaining <= 0) {
      expirePebblyChallenge()
      return
    }
    const timer = setTimeout(() => {
      expirePebblyChallenge()
    }, remaining)
    return () => clearTimeout(timer)
  }, [pebblyChallenge, pebbly.token, expirePebblyChallenge])

  const pollPebblyDeviceLink = useCallback(async () => {
    if (pebblyPollPromise.current) return pebblyPollPromise.current
    const active = pebblyChallengeRef.current
    if (!active || pebblyRef.current.token) return 'terminal' as const
    if (active.expiresAt <= Date.now()) {
      expirePebblyChallenge()
      return 'terminal' as const
    }
    const task = (async (): Promise<'approved' | 'pending' | 'terminal'> => {
      const result = await pollPebblyLink(active.url, active.deviceCode)
      if (active !== pebblyChallengeRef.current || pebblyRef.current.token) return 'terminal'
      if (result.status === 'approved') {
        storePebblyWatchlist(emptyPebblyWatchlist)
        const next: PebblyConnection = {
          url: pebblyBaseUrl(active.url),
          token: result.token.trim(),
          lastSyncAt: null,
        }
        pebblyGeneration.current += 1
        pebblyRef.current = next
        pebblyChallengeRef.current = null
        writeJson(KEYS.pebbly, next)
        removeValue(KEYS.pebblyChallenge)
        removeValue(PEBBLY_LINK_KEY)
        setPebblyChallenge(null)
        setWatchlistReady(false)
        setPebbly(next)
        setPebblyPhase('syncing')
        setPebblyError('')
        void syncPebbly().catch(() => {})
        return 'approved'
      }
      if (
        result.status === 'expired_token' ||
        result.status === 'consumed' ||
        result.status === 'invalid'
      ) {
        expirePebblyChallenge(result.error || 'The linking code is no longer valid.')
        return 'terminal'
      }
      return 'pending'
    })()
    pebblyPollPromise.current = task
    try {
      return await task
    } finally {
      if (pebblyPollPromise.current === task) pebblyPollPromise.current = null
    }
  }, [syncPebbly, expirePebblyChallenge, storePebblyWatchlist])

  const pollPebblyDeviceLinkPublic = useCallback(async () => {
    const status = await pollPebblyDeviceLink()
    return status === 'approved'
  }, [pollPebblyDeviceLink])

  useEffect(() => {
    if (!foreground || !pebblyChallenge || pebbly.token || !online) return
    let inFlight = false
    const tick = () => {
      if (inFlight || !isForeground()) return
      inFlight = true
      void pollPebblyDeviceLink()
        .catch(() => {})
        .finally(() => {
          inFlight = false
        })
    }
    tick()
    const timer = setInterval(tick, Math.max(2000, pebblyChallenge.interval * 1000))
    return () => clearInterval(timer)
  }, [foreground, pebblyChallenge, pebbly.token, online, pollPebblyDeviceLink])

  // Android stores the incoming Pebbly link before notifying the activity listener.
  useEffect(() => {
    let inFlight = false
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const consume = () => {
      if (!active || inFlight || !isForeground()) return
      const raw = readText(PEBBLY_LINK_KEY)
      if (!raw) return
      const link = parsePebblyLink(raw)
      removeValue(PEBBLY_LINK_KEY)
      if (!link) {
        setPebblyPhase('error')
        setPebblyError('The link from Pebbly was invalid. Try connecting again.')
        return
      }
      if (!('token' in link)) {
        if (pebblyRef.current.token || !pebblyChallengeRef.current) return
      }
      inFlight = true
      const finish =
        'token' in link
          ? connectPebbly(link.url, link.token).catch(() => {
              if (!pebblyRef.current.token) writeText(PEBBLY_LINK_KEY, raw)
            })
          : pollPebblyDeviceLink()
              .then((status) => {
                if (
                  status === 'pending' &&
                  !pebblyRef.current.token &&
                  pebblyChallengeRef.current
                ) {
                  writeText(PEBBLY_LINK_KEY, raw)
                }
              })
              .catch(() => {
                if (!pebblyRef.current.token && pebblyChallengeRef.current) {
                  writeText(PEBBLY_LINK_KEY, raw)
                }
              })
      void finish.finally(() => {
        inFlight = false
        if (active) {
          clearTimeout(timer)
          timer = setTimeout(consume, 1500)
        }
      })
    }
    handlePebblyLink.current = consume
    consume()
    return () => {
      active = false
      clearTimeout(timer)
      handlePebblyLink.current = undefined
    }
  }, [connectPebbly, pollPebblyDeviceLink])

  useEffect(() => {
    if (!foreground || !pebbly.token || !online) return
    const refresh = () => {
      if (isForeground()) void syncPebbly().catch(() => {})
    }
    refresh()
    const timer = setInterval(refresh, 60_000)
    return () => {
      clearInterval(timer)
    }
  }, [foreground, pebbly.token, online, syncPebbly])

  const hasPendingPebblyWatch = Boolean(
    pebblyWatchlist.pending.length ||
    pebblyWatchlist.episodeQueue?.length ||
    pebblyWatchlist.sessions?.length ||
    pebblyWatchlist.collectionQueue?.length,
  )
  useEffect(() => {
    if (hasPendingPebblyWatch && pebbly.token && online && foreground) {
      void syncPebbly().catch(() => {})
    }
  }, [foreground, hasPendingPebblyWatch, online, pebbly.token, syncPebbly])

  const pebblyItems = useMemo(() => {
    const byKey = new Map<string, PebblyItem | PebblyPushItem>()
    if (!pebbly.token) return byKey
    for (const item of watchlistLoading
      ? []
      : [...pebblyWatchlist.items].sort((a, b) => b.updatedAt - a.updatedAt)) {
      rememberPebblyTitle(item)
      byKey.set(pebblyKey(item), item)
    }
    for (const item of pebblyWatchlist.pending) {
      rememberPebblyTitle(item)
      const key = pebblyKey(item)
      byKey.set(key, {
        reaction: byKey.get(key)?.reaction,
        progress: byKey.get(key)?.progress,
        ...item,
      })
    }
    return byKey
  }, [pebbly.token, pebblyWatchlist, watchlistLoading])

  const { watchlist, watchStatuses } = useMemo(() => {
    if (!pebbly.token) return { watchlist: deviceWatchlist, watchStatuses: deviceWatchStatuses }
    const localByKey = new Map(
      [...serverTitles, ...localTitles].map((title) => [mediaKey(title), title]),
    )
    const watchlist = deviceWatchlist.filter((id) => !pebblyIdentity(id))
    const watchStatuses = { ...deviceWatchStatuses }
    for (const [key, item] of pebblyItems) {
      if (!item.inWatchlist) continue
      const onlineTitleId = onlineId(item.mediaType, item.tmdbId)
      const id = localByKey.get(key)?.id ?? onlineTitleId
      watchlist.push(id)
      watchStatuses[id] = isWatchStatus(item.progressStatus) ? item.progressStatus : 'watch-later'
    }
    return { watchlist, watchStatuses }
  }, [pebbly.token, pebblyItems, deviceWatchlist, deviceWatchStatuses, localTitles, serverTitles])

  const syncedProgressFor = useCallback(
    (id: string) => {
      const identity = pebbly.token && pebblyIdentity(id)
      if (!identity) return undefined
      const value = pebblyItems.get(pebblyKey(identity))?.progress
      return value == null ? undefined : value / 100
    },
    [pebbly.token, pebblyItems],
  )
  const watchStatusFor = useCallback(
    (id: string) => {
      const identity = pebbly.token && pebblyIdentity(id)
      if (identity) {
        const item = pebblyItems.get(pebblyKey(identity))
        return item?.inWatchlist ? (item.progressStatus ?? 'watch-later') : null
      }
      return watchlist.includes(id) ? (watchStatuses[id] ?? 'watch-later') : null
    },
    [pebbly.token, pebblyItems, watchlist, watchStatuses],
  )

  const isWatchlisted = useCallback((id: string) => watchStatusFor(id) != null, [watchStatusFor])

  const moodFor = useCallback(
    (id: string) => {
      const identity = pebbly.token && pebblyIdentity(id)
      if (!identity) return moods[id] ?? null
      const reaction = pebblyItems.get(pebblyKey(identity))?.reaction
      return isWatchMood(reaction) ? reaction : null
    },
    [moods, pebbly.token, pebblyItems],
  )

  const updateWatchlist = useCallback(
    (id: string, status: WatchStatus | null, reaction?: WatchMood | null) => {
      const title = getTitle(id)
      const identity = pebblyRef.current.token && pebblyIdentity(id)
      if (!identity && status == null) {
        setMoods((current) => {
          if (!Object.prototype.hasOwnProperty.call(current, id)) return current
          const next = { ...current }
          delete next[id]
          return next
        })
      }
      if (identity) {
        const current = pebblyWatchlistRef.current
        const next = pebblyPushItem(title, identity, status != null, status ?? undefined)
        if (reaction !== undefined) next.reaction = reaction
        storePebblyWatchlist({
          ...current,
          pending: queuePebblyEdit(current.pending, next),
        })
        void syncPebbly().catch(() => {})
        return
      }
      setWatchlist((current) =>
        status ? [...new Set([id, ...current])] : current.filter((entry) => entry !== id),
      )
      setWatchStatuses((current) => {
        const next = { ...current }
        if (status) next[id] = status
        else delete next[id]
        return next
      })
      if (
        title?.source === 'server' &&
        title.server &&
        serverSession &&
        isWatchlisted(id) !== Boolean(status)
      ) {
        void setServerWatchlist(serverSession, title.server.itemId, Boolean(status)).catch(() => {})
      }
    },
    [isWatchlisted, serverSession, storePebblyWatchlist, syncPebbly],
  )

  const setMood = useCallback(
    (id: string, mood: WatchMood | null) => {
      const status = watchStatusFor(id)
      if (pebblyRef.current.token && pebblyIdentity(id) && status) {
        updateWatchlist(id, status, mood)
        return
      }
      setMoods((current) => ({ ...current, [id]: mood }))
    },
    [updateWatchlist, watchStatusFor],
  )

  const setWatchStatus = useCallback(
    (id: string, status: WatchStatus) => updateWatchlist(id, status),
    [updateWatchlist],
  )
  const removeWatchlist = useCallback((id: string) => updateWatchlist(id, null), [updateWatchlist])

  const collectionsSynced = Boolean(pebbly.token && pebblyWatchlist.collections)
  const customCollections = useMemo<CustomCollection[]>(() => {
    if (!pebbly.token || !pebblyWatchlist.collections) return deviceCollections
    const localByKey = new Map(
      [...serverTitles, ...localTitles].map((title) => [mediaKey(title), title.id]),
    )
    return applyCollectionChanges(
      pebblyWatchlist.collections,
      pebblyWatchlist.collectionQueue ?? [],
    ).map((entry) => ({
      id: entry.id,
      name: entry.name,
      readonly: entry.readonly,
      visibility: entry.visibility,
      description: entry.description,
      color: entry.color,
      sortType: entry.sortType,
      titleIds: entry.items.map((item) => {
        rememberPebblyTitle(item)
        return localByKey.get(pebblyKey(item)) ?? onlineId(item.mediaType, item.tmdbId)
      }),
    }))
  }, [pebbly.token, pebblyWatchlist, deviceCollections, localTitles, serverTitles])

  const pushCollectionChanges = useCallback(
    (changes: PebblyCollectionChange[]) => {
      const current = pebblyWatchlistRef.current
      if (!pebblyRef.current.token || !current.collections) return false
      storePebblyWatchlist({
        ...current,
        collectionQueue: [...(current.collectionQueue ?? []), ...changes],
      })
      void syncPebbly().catch(() => {})
      return true
    },
    [storePebblyWatchlist, syncPebbly],
  )

  const createCollection = useCallback(
    (name: string, titleIds: string[] = []) => {
      const id = `collection-${Date.now()}-${Math.random().toString(36).slice(2)}`
      if (
        !pushCollectionChanges([
          { op: 'create', id, name },
          ...titleIds.flatMap((titleId): PebblyCollectionChange[] => {
            const item = collectionItem(titleId)
            return item ? [{ op: 'add', id, item }] : []
          }),
        ])
      )
        setCustomCollections((current) => [...current, { id, name, titleIds }])
      return id
    },
    [pushCollectionChanges],
  )

  const renameCollection = useCallback(
    (id: string, name: string) => {
      if (pushCollectionChanges([{ op: 'rename', id, name }])) return
      setCustomCollections((current) =>
        current.map((entry) => (entry.id === id ? { ...entry, name } : entry)),
      )
    },
    [pushCollectionChanges],
  )

  const deleteCollection = useCallback(
    (id: string) => {
      if (pushCollectionChanges([{ op: 'delete', id }])) return
      setCustomCollections((current) => current.filter((entry) => entry.id !== id))
    },
    [pushCollectionChanges],
  )

  const addToCollection = useCallback(
    (id: string, titleId: string) => {
      const item = collectionItem(titleId)
      if (item && pushCollectionChanges([{ op: 'add', id, item }])) return
      if (pebblyRef.current.token && pebblyWatchlistRef.current.collections) return
      setCustomCollections((current) =>
        current.map((entry) =>
          entry.id === id && !entry.titleIds.includes(titleId)
            ? { ...entry, titleIds: [...entry.titleIds, titleId] }
            : entry,
        ),
      )
    },
    [pushCollectionChanges],
  )

  const removeFromCollection = useCallback(
    (id: string, titleId: string) => {
      const item = collectionItem(titleId)
      if (item && pushCollectionChanges([{ op: 'remove', id, item }])) return
      if (pebblyRef.current.token && pebblyWatchlistRef.current.collections) return
      setCustomCollections((current) =>
        current.map((entry) =>
          entry.id === id
            ? { ...entry, titleIds: entry.titleIds.filter((value) => value !== titleId) }
            : entry,
        ),
      )
    },
    [pushCollectionChanges],
  )

  const [onlineCatalogRevision, setOnlineCatalogRevision] = useState(0)
  const hydratedOnlineRef = useRef(new Set<string>())
  const hydratingOnlineRef = useRef(new Set<string>())
  const hydrationGenerationRef = useRef(0)

  useEffect(() => {
    hydrationGenerationRef.current += 1
    hydratedOnlineRef.current.clear()
    hydratingOnlineRef.current.clear()
  }, [preferences.metadataLanguage, preferences.metadataRegion])

  const hydrateOnlineTitles = useCallback(
    (ids: string[]) => {
      if (!online || !ids.length) return
      const targets: string[] = []
      for (const id of ids) {
        if (targets.length >= 20) break
        if (!parseOnlineId(id)) continue
        if (hydratedOnlineRef.current.has(id) || hydratingOnlineRef.current.has(id)) continue
        const existing = getTitle(id)
        const needsMetadata =
          !existing || !existing.posterPath || /^(?:Movie|TV show) #\d+$/.test(existing.name)
        if (!needsMetadata) {
          hydratedOnlineRef.current.add(id)
          continue
        }
        hydratingOnlineRef.current.add(id)
        targets.push(id)
      }
      if (!targets.length) return
      const generation = hydrationGenerationRef.current
      let cursor = 0
      let changed = false
      const worker = async () => {
        while (hydrationGenerationRef.current === generation && cursor < targets.length) {
          const id = targets[cursor++]!
          const before = getTitle(id)
          const next = await loadOnlineTitle(id).catch(() => null)
          hydratingOnlineRef.current.delete(id)
          if (next) hydratedOnlineRef.current.add(id)
          if (hydrationGenerationRef.current === generation && next && before !== next) {
            changed = true
          }
        }
      }
      void Promise.all(Array.from({ length: Math.min(4, targets.length) }, worker)).then(() => {
        if (hydrationGenerationRef.current === generation && changed) {
          setOnlineCatalogRevision((revision) => revision + 1)
        }
      })
    },
    [online],
  )

  const progressOnlineIdsKey = Object.keys(progress)
    .filter((id) => parseOnlineId(id))
    .join(',')
  const homeHydrationKey = useMemo(() => {
    const activeIds = [
      ...(progressOnlineIdsKey ? progressOnlineIdsKey.split(',') : []),
      ...watchlist.slice(0, 20),
    ].filter((id) => parseOnlineId(id))
    return [...new Set(activeIds)].join(',')
  }, [progressOnlineIdsKey, watchlist])

  useEffect(() => {
    if (!online || !homeHydrationKey) return
    const timer = setTimeout(() => {
      hydrateOnlineTitles(homeHydrationKey.split(','))
    }, 400)
    return () => clearTimeout(timer)
  }, [online, homeHydrationKey, hydrateOnlineTitles])

  const downloadedIds = useMemo(() => downloadedTitleIds(offlineDownloads), [offlineDownloads])
  const downloadedIdsKey = downloadedIds.join(',')
  const downloadedCompletedCount = useMemo(
    () => offlineDownloads.filter((item) => item.status === 'completed' && item.uri).length,
    [offlineDownloads],
  )

  const libraryCatalog = useMemo(() => {
    void onlineCatalogRevision
    const seen = new Set<string>()
    const merged: Title[] = []
    const add = (title: Title | undefined) => {
      if (!title) return
      const key = mediaKey(title)
      if (seen.has(key)) return
      seen.add(key)
      merged.push(title)
    }
    for (const title of libraryTitles) add(title)
    for (const id of watchlist) add(getTitle(id))
    for (const id of downloadedIds) add(getTitle(id))
    for (const entry of customCollections) {
      for (const id of entry.titleIds) add(getTitle(id))
    }
    return merged
  }, [libraryTitles, watchlist, downloadedIds, customCollections, onlineCatalogRevision])

  // Backfill missing TMDB age ratings whenever Kids & family mode is active.
  useEffect(() => {
    if (preferences.familyLevel === 'off' || !online || !preferences.metadataEnabled) {
      setFamilyRatingsLoading(false)
      return
    }
    const region = preferences.familyRegion
    const checked = familyCertCheckedRef.current
    const pending: { title: Title; certKey: string }[] = []
    const seen = new Set<string>()
    for (const title of libraryCatalog) {
      if (title.tmdbId <= 0) continue
      const mediaKind = title.kind === 'series' ? 'tv' : 'movie'
      const certKey = `${region}:${mediaKind}:${title.tmdbId}`
      if (seen.has(certKey)) continue
      seen.add(certKey)
      if (title.source === 'local') {
        const saved = matches[title.id]
        if (saved && saved.certificationRegion === region) continue
      } else if (title.certification) {
        continue
      }
      if (checked.has(certKey)) continue
      pending.push({ title, certKey })
    }
    if (!pending.length) {
      setFamilyRatingsLoading(false)
      return
    }
    let live = true
    setFamilyRatingsLoading(true)
    const batch = pending.slice(0, 60)
    let cursor = 0
    const localUpdates: Record<string, { certification: string; certificationRegion: string }> = {}
    const certUpdates: Record<string, string> = {}
    let onlineChanged = false
    const worker = async () => {
      while (live && cursor < batch.length) {
        const entry = batch[cursor++]!
        const { title, certKey } = entry
        const mediaKind = title.kind === 'series' ? 'tv' : 'movie'
        try {
          const certification = await fetchTmdbCertification(mediaKind, title.tmdbId, region)
          checked.add(certKey)
          certUpdates[certKey] = certification
          if (title.source === 'local') {
            localUpdates[title.id] = { certification, certificationRegion: region }
          } else if (title.source === 'online' && certification) {
            const latest = getTitle(title.id)
            if (latest && latest.certification !== certification) {
              registerOnlineTitle({ ...latest, certification })
              onlineChanged = true
            }
          }
        } catch {
          // Leave unchecked so the next online refresh can retry.
        }
      }
    }
    void Promise.all(Array.from({ length: Math.min(4, batch.length) }, worker)).then(() => {
      if (!live) return
      if (Object.keys(certUpdates).length) {
        setFamilyCertOverrides((current) => ({ ...current, ...certUpdates }))
      }
      if (Object.keys(localUpdates).length) {
        setMatches((current) => {
          let next = current
          for (const [id, update] of Object.entries(localUpdates)) {
            const saved = current[id]
            if (!saved) continue
            if (
              saved.certification === update.certification &&
              saved.certificationRegion === update.certificationRegion
            )
              continue
            if (next === current) next = { ...current }
            next[id] = {
              ...saved,
              certification: update.certification,
              certificationRegion: update.certificationRegion,
            }
          }
          return next
        })
      }
      if (onlineChanged) setOnlineCatalogRevision((revision) => revision + 1)
      setFamilyRatingsLoading(false)
    })
    return () => {
      live = false
    }
  }, [
    preferences.familyLevel,
    preferences.familyRegion,
    preferences.metadataEnabled,
    online,
    libraryCatalog,
    matches,
  ])

  const savedTitlesSignatureRef = useRef('')
  const savedOnlineIds = useMemo(
    () =>
      new Set(
        [
          ...deviceWatchlist,
          ...(progressOnlineIdsKey ? progressOnlineIdsKey.split(',') : []),
          ...watchlist,
          ...downloadedIds,
          ...deviceCollections.flatMap((entry) => entry.titleIds),
          ...customCollections.flatMap((entry) => entry.titleIds),
        ].filter((id) => parseOnlineId(id)),
      ),
    [
      deviceWatchlist,
      progressOnlineIdsKey,
      watchlist,
      downloadedIds,
      deviceCollections,
      customCollections,
    ],
  )
  useEffect(() => setSavedOnlineTitleIds(savedOnlineIds), [savedOnlineIds])
  useEffect(() => {
    // Pebbly already persists synced watchlist/collection metadata in KEYS.pebblyWatchlist.
    const ids = new Set([
      ...deviceWatchlist,
      ...deviceCollections.flatMap((entry) => entry.titleIds),
      ...(progressOnlineIdsKey ? progressOnlineIdsKey.split(',') : []),
      ...downloadedIds,
      ...(pebbly.token ? [] : watchlist),
      ...(pebbly.token ? [] : customCollections.flatMap((entry) => entry.titleIds)),
    ])
    const signature = JSON.stringify([
      Array.from(ids),
      onlineCatalogRevision,
      downloadedIdsKey,
      downloadedCompletedCount,
      Boolean(pebbly.token),
    ])
    if (savedTitlesSignatureRef.current === signature) return
    const delay = downloadedIds.length > 0 ? 150 : 1200
    const timer = setTimeout(() => {
      savedTitlesSignatureRef.current = signature
      const titles: Title[] = []
      for (const id of ids) {
        const title = getTitle(id)
        if (title?.source === 'online') titles.push(title)
      }
      writeJson(KEYS.savedTitles, titles)
    }, delay)
    return () => clearTimeout(timer)
  }, [
    deviceWatchlist,
    deviceCollections,
    progressOnlineIdsKey,
    downloadedIds,
    downloadedIdsKey,
    downloadedCompletedCount,
    pebbly.token,
    watchlist,
    customCollections,
    onlineCatalogRevision,
  ])

  const disconnectPebbly = useCallback(() => {
    const next = { ...pebblyRef.current, token: '', lastSyncAt: null }
    pebblyGeneration.current += 1
    pebblyRef.current = next
    pebblySync.current = null
    pebblyChallengeRef.current = null
    removeValue(KEYS.pebblyChallenge)
    removeValue(PEBBLY_LINK_KEY)
    setPebblyChallenge(null)
    setWatchlist((current) => [...new Set([...watchlist, ...current])])
    setWatchStatuses((current) => ({ ...current, ...watchStatuses }))
    const reactions = Object.fromEntries(watchlist.map((id) => [id, moodFor(id)]))
    setMoods((current) => ({ ...current, ...reactions }))
    setCustomCollections((current) => {
      const merged = new Map(current.map((entry) => [entry.id, entry]))
      for (const { readonly: _, ...entry } of customCollections) merged.set(entry.id, entry)
      return [...merged.values()]
    })
    writeJson(KEYS.pebbly, next)
    setPebbly(next)
    storePebblyWatchlist(emptyPebblyWatchlist)
    setPebblyPhase('off')
    setPebblyError('')
  }, [watchlist, watchStatuses, moodFor, customCollections, storePebblyWatchlist])

  const libraryRootsRef = useRef(libraryRoots)
  libraryRootsRef.current = libraryRoots
  const matchesRef = useRef(matches)
  matchesRef.current = matches
  const metadataEnabledRef = useRef(preferences.metadataEnabled)
  metadataEnabledRef.current = preferences.metadataEnabled
  const autoScanInFlightRef = useRef(false)
  const autoScanLastAtRef = useRef(0)
  const autoScanBootedRef = useRef(false)

  const addLibraryFolder = useCallback(
    async (kind: LibraryFolderKind = 'movies', replaceUri?: string) => {
      const root = await pickLibraryFolder(kind)
      if (!root) return false
      autoScanLastAtRef.current = Date.now()
      setLibraryRoots((current) => [
        ...current.filter((entry) => entry.uri !== root.uri && entry.uri !== replaceUri),
        root,
      ])
      const identified = preferences.metadataEnabled ? await matchScannedRoots([root], matches) : {}
      setMatches((current) => mergeScannedMatches(current, identified))
      return true
    },
    [matches, preferences.metadataEnabled],
  )

  const refreshLibrary = useCallback(
    async (uri?: string) => {
      const targets = uri ? libraryRoots.filter((entry) => entry.uri === uri) : libraryRoots
      const scanned = new Map<LibraryRoot, LibraryRoot>()
      for (let start = 0; start < targets.length; start += 2) {
        await Promise.all(
          targets.slice(start, start + 2).map(async (entry) => {
            const updated = await refreshLibraryFolder(entry)
            if (updated) scanned.set(entry, updated)
          }),
        )
      }
      if (!uri) autoScanLastAtRef.current = Date.now()
      const available = targets.flatMap((entry) => {
        const updated = scanned.get(entry)
        return updated ? [updated] : []
      })
      if (targets.some((entry) => scanned.has(entry) && scanned.get(entry) !== entry)) {
        setLibraryRoots((current) => {
          const next = current.map((entry) => scanned.get(entry) ?? entry)
          return next.some((entry, index) => entry !== current[index]) ? next : current
        })
      }
      const identified = preferences.metadataEnabled
        ? await matchScannedRoots(available, matches)
        : {}
      setMatches((current) => mergeScannedMatches(current, identified))
      return {
        scanned: scanned.size,
        videos: available.reduce((count, root) => count + root.files.length, 0),
        unavailable: targets.filter((root) => !scanned.has(root)).map((root) => root.uri),
        missing: targets.reduce((count, root) => {
          const updated = scanned.get(root)
          if (!updated || updated === root) return count
          const found = new Set(updated.files.map((file) => file.uri))
          return count + root.files.filter((file) => !found.has(file.uri)).length
        }, 0),
      }
    },
    [libraryRoots, matches, preferences.metadataEnabled],
  )

  // Lightweight folder check once on launch and whenever returning to foreground;
  // only runs a full rescan + metadata match for roots whose fingerprint changed.
  useEffect(() => {
    if (!foreground || preferences.source === 'server') return
    if (autoScanBootedRef.current && Date.now() - autoScanLastAtRef.current < 4000) return
    const roots = libraryRootsRef.current
    if (!roots.length) return
    let live = true
    const delay = autoScanBootedRef.current ? 250 : 600
    const timer = setTimeout(() => {
      if (!live || autoScanInFlightRef.current || !isForeground()) return
      autoScanBootedRef.current = true
      autoScanInFlightRef.current = true
      autoScanLastAtRef.current = Date.now()
      void (async () => {
        try {
          const snapshot = libraryRootsRef.current
          if (!snapshot.length) return
          const changed: LibraryRoot[] = []
          for (let start = 0; start < snapshot.length; start += 2) {
            const batch = snapshot.slice(start, start + 2)
            const flags = await Promise.all(batch.map((entry) => hasLibraryFolderChanged(entry)))
            if (!live) return
            batch.forEach((entry, index) => {
              if (flags[index]) changed.push(entry)
            })
          }
          if (!changed.length || !live) return
          const scanned = new Map<LibraryRoot, LibraryRoot>()
          for (let start = 0; start < changed.length; start += 2) {
            await Promise.all(
              changed.slice(start, start + 2).map(async (entry) => {
                const updated = await refreshLibraryFolder(entry)
                if (updated && updated !== entry) scanned.set(entry, updated)
              }),
            )
            if (!live) return
          }
          const updatedRoots = Array.from(scanned.values())
          if (!updatedRoots.length) return
          setLibraryRoots((current) => {
            const next = current.map((entry) => {
              for (const [prev, refreshed] of scanned) {
                if (entry.uri === prev.uri) return refreshed
              }
              return entry
            })
            return next.some((entry, index) => entry !== current[index]) ? next : current
          })
          if (metadataEnabledRef.current && live) {
            const identified = await matchScannedRoots(updatedRoots, matchesRef.current)
            if (live) setMatches((current) => mergeScannedMatches(current, identified))
          }
        } catch {
          // Best-effort check; next foreground resume or manual refresh can retry.
        } finally {
          autoScanInFlightRef.current = false
        }
      })()
    }, delay)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [foreground, preferences.source])

  const removeLibraryFolder = useCallback((uri: string) => {
    setLibraryRoots((current) => current.filter((entry) => entry.uri !== uri))
  }, [])

  const deleteLibraryFile = useCallback(async (rootUri: string, fileUri: string) => {
    await nativeLibrary().deleteVideo(rootUri, fileUri)
    setLibraryRoots((roots) =>
      roots.map((root) => ({
        ...root,
        files: root.files.filter((file) => file.uri !== fileUri),
      })),
    )
  }, [])

  const deleteLocalTitle = useCallback(
    async (title: Title) => {
      const targets = localTitleDeleteTargets(title, libraryRoots)
      if (!targets?.fileUris.length) {
        throw new Error('No local files found for this title.')
      }
      const deleted = new Set<string>()
      try {
        for (const fileUri of targets.fileUris) {
          await nativeLibrary().deleteVideo(targets.rootUri, fileUri)
          deleted.add(fileUri)
        }
        if (title.kind === 'series' && targets.seriesFolders.length > 0) {
          await nativeLibrary().deleteEmptyFolders(
            targets.rootUri,
            JSON.stringify(targets.seriesFolders),
          )
        }
      } finally {
        if (deleted.size > 0) {
          setLibraryRoots((roots) =>
            roots.map((root) => ({
              ...root,
              files: root.files.filter((file) => !deleted.has(file.uri)),
            })),
          )
        }
      }
    },
    [libraryRoots],
  )

  const setLibraryFolderKind = useCallback((uri: string, kind: LibraryFolderKind) => {
    setLibraryRoots((current) =>
      current.map((entry) => (entry.uri === uri ? { ...entry, kind } : entry)),
    )
  }, [])

  const applyLocalMatch = useCallback((id: string, match: LocalMatch) => {
    setMatches((current) => ({ ...current, [id]: match }))
  }, [])

  const applyFolderSeriesMatch = useCallback(
    (rootUri: string, directory: string, match: LocalMatch) => {
      setLibraryRoots((current) =>
        current.map((entry) => (entry.uri === rootUri ? { ...entry, kind: 'tv' } : entry)),
      )
      const seriesId = scannedSeriesId(rootUri, directory)
      setMatches((current) => ({ ...current, [seriesId]: { ...match, kind: 'series' } }))
    },
    [],
  )

  const clearLocalMatch = useCallback((id: string) => {
    setMatches((current) => {
      if (!current[id]) return current
      const next = { ...current }
      delete next[id]
      return next
    })
  }, [])

  const moveCollectionTitle = useCallback(
    (id: string, titleId: string, direction: -1 | 1) => {
      const collection = customCollections.find((entry) => entry.id === id)
      if (!collection || collection.readonly) return
      const titleIds = [...collection.titleIds]
      const from = titleIds.indexOf(titleId)
      const to = from + direction
      if (from < 0 || to < 0 || to >= titleIds.length) return
      const target = titleIds[to]!
      titleIds[to] = titleId
      titleIds[from] = target
      const items = titleIds.map(pebblyIdentity).filter((item) => item != null)
      if (pushCollectionChanges([{ op: 'reorder', id, items }])) return
      setCustomCollections((current) =>
        current.map((entry) => (entry.id === id ? { ...entry, titleIds } : entry)),
      )
    },
    [customCollections, pushCollectionChanges],
  )

  setMetadataPreferences(
    preferences.metadataLanguage,
    preferences.metadataRegion,
    preferences.familyRegion,
  )
  setPosterSize(preferences.posterSize)

  const value = useMemo<AppState>(
    () => ({
      preferences,
      online,
      watchlist,
      watchStatuses,
      moods,
      pebbly,
      watchlistLoading,
      pebblyPhase,
      pebblyError,
      pebblyChallenge,
      collectionsSynced,
      hidden,
      hiddenSnapshots,
      recentSearches,
      customCollections,
      matches,
      libraryRoots,
      localTitles,
      localCatalogLoading,
      libraryTitles,
      libraryCatalog,
      offlineDownloads,
      offlineDownloadsLoaded,
      refreshDownloads,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      onlineCatalogRevision,
      localCatalogRevision,
      hydrateOnlineTitles,
      serverSession,
      serverHome,
      serverTitles,
      serverTmdbCollections,
      requestServerCollections,
      serverStatus,
      serverError,
      connectServer,
      disconnectServer,
      refreshServer,
      syncServerTitleDetail,
      recordViewing,
      syncServerProgress,
      syncServerTitleWatched,
      clearServerTitleWatch,
      setPreference,
      setWatchStatus,
      removeWatchlist,
      isWatchlisted,
      syncedProgressFor,
      watchStatusFor,
      moodFor,
      setMood,
      connectPebbly,
      startPebblyDeviceLink,
      pollPebblyDeviceLink: pollPebblyDeviceLinkPublic,
      cancelPebblyLink,
      disconnectPebbly,
      syncPebbly,
      toggleHidden,
      isHidden,
      rememberSearch,
      isFamilyAllowed,
      familyRatingsLoading,
      createCollection,
      renameCollection,
      deleteCollection,
      addToCollection,
      removeFromCollection,
      moveCollectionTitle,
      addLibraryFolder,
      refreshLibrary,
      removeLibraryFolder,
      deleteLibraryFile,
      deleteLocalTitle,
      setLibraryFolderKind,
      applyLocalMatch,
      applyFolderSeriesMatch,
      clearLocalMatch,
    }),
    [
      preferences,
      online,
      watchlist,
      watchStatuses,
      moods,
      pebbly,
      watchlistLoading,
      pebblyPhase,
      pebblyError,
      pebblyChallenge,
      collectionsSynced,
      hidden,
      hiddenSnapshots,
      recentSearches,
      customCollections,
      matches,
      libraryRoots,
      localTitles,
      localCatalogLoading,
      libraryTitles,
      libraryCatalog,
      offlineDownloads,
      offlineDownloadsLoaded,
      refreshDownloads,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      onlineCatalogRevision,
      localCatalogRevision,
      hydrateOnlineTitles,
      serverSession,
      serverHome,
      serverTitles,
      serverTmdbCollections,
      requestServerCollections,
      serverStatus,
      serverError,
      connectServer,
      disconnectServer,
      refreshServer,
      syncServerTitleDetail,
      recordViewing,
      syncServerProgress,
      syncServerTitleWatched,
      clearServerTitleWatch,
      setPreference,
      setWatchStatus,
      removeWatchlist,
      isWatchlisted,
      syncedProgressFor,
      watchStatusFor,
      moodFor,
      setMood,
      connectPebbly,
      startPebblyDeviceLink,
      pollPebblyDeviceLinkPublic,
      cancelPebblyLink,
      disconnectPebbly,
      syncPebbly,
      toggleHidden,
      isHidden,
      rememberSearch,
      isFamilyAllowed,
      familyRatingsLoading,
      createCollection,
      renameCollection,
      deleteCollection,
      addToCollection,
      removeFromCollection,
      moveCollectionTitle,
      addLibraryFolder,
      refreshLibrary,
      removeLibraryFolder,
      deleteLibraryFile,
      deleteLocalTitle,
      setLibraryFolderKind,
      applyLocalMatch,
      applyFolderSeriesMatch,
      clearLocalMatch,
    ],
  )

  return (
    <AppContext.Provider value={value}>
      <PlaybackProgressContext.Provider value={playbackProgress}>
        {children}
      </PlaybackProgressContext.Provider>
    </AppContext.Provider>
  )
}

export function useApp(): AppState {
  const value = useContext(AppContext)
  if (!value) throw new Error('useApp must be used inside AppProvider')
  return value
}

export function usePlaybackProgress(): PlaybackProgress {
  const value = useContext(PlaybackProgressContext)
  if (!value) throw new Error('usePlaybackProgress must be used inside AppProvider')
  return value
}
