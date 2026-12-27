import { QueryClient } from '@tanstack/react-query'
import { getTitle, isStoredTitle, registerOnlineTitle } from '@/data/catalog'
import { isRecord, readJson, writeText } from '@/storage'

const QUERY_CACHE_KEY = 'flux.query-cache.v1'
const PERSIST_MAX_AGE = 24 * 60 * 60_000
const PERSIST_MAX_ENTRIES = 80
const PERSIST_MAX_LENGTH = 2 * 1024 * 1024
const INVALIDATED_CACHE_PREFIXES: (readonly unknown[])[] = []
let hydrated = false
let restoring = false

type PersistedQuery = {
  queryKey: readonly unknown[]
  queryHash: string
  data: unknown
  updatedAt: number
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60_000,
      gcTime: PERSIST_MAX_AGE,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
})

function registerCachedTitles(data: unknown) {
  if (!data || typeof data !== 'object') return
  if (Array.isArray(data)) {
    for (const item of data) registerCachedTitles(item)
    return
  }
  if (isStoredTitle(data) && data.source === 'online') {
    if (!getTitle(data.id)) registerOnlineTitle(data)
    return
  }
  const record = data as Record<string, unknown>
  if (Array.isArray(record.rows)) registerCachedTitles(record.rows)
  if (Array.isArray(record.featured)) registerCachedTitles(record.featured)
  if (Array.isArray(record.items)) registerCachedTitles(record.items)
  if (Array.isArray(record.parts)) registerCachedTitles(record.parts)
}

function shouldPersistKey(queryKey: readonly unknown[]): boolean {
  const scope = queryKey[0]
  return scope === 'online' || scope === 'person'
}

function isCachedQueryData(queryKey: readonly unknown[], data: unknown): boolean {
  if (queryKey[0] === 'person') {
    return (
      data === null ||
      (isRecord(data) &&
        typeof data.name === 'string' &&
        Array.isArray(data.credits) &&
        data.credits.every((credit) => isRecord(credit) && isStoredTitle(credit.title)))
    )
  }
  switch (queryKey[1]) {
    case 'home':
      return (
        isRecord(data) &&
        Array.isArray(data.featured) &&
        data.featured.every(isStoredTitle) &&
        Array.isArray(data.rows) &&
        data.rows.every(
          (row) =>
            isRecord(row) &&
            typeof row.key === 'string' &&
            typeof row.title === 'string' &&
            Array.isArray(row.items) &&
            row.items.every(isStoredTitle),
        )
      )
    case 'title':
      return data === null || isStoredTitle(data)
    case 'artwork':
      return (
        isRecord(data) &&
        Array.isArray(data.posters) &&
        data.posters.every((path) => typeof path === 'string') &&
        Array.isArray(data.backdrops) &&
        data.backdrops.every((path) => typeof path === 'string')
      )
    case 'season':
      return (
        Array.isArray(data) &&
        data.every(
          (item) =>
            isRecord(item) && typeof item.name === 'string' && typeof item.episode === 'number',
        )
      )
    case 'collection':
      return (
        isRecord(data) &&
        typeof data.name === 'string' &&
        Array.isArray(data.parts) &&
        data.parts.every(isStoredTitle)
      )
    case 'trending':
    case 'search':
    case 'recommendations':
      return Array.isArray(data) && data.every(isStoredTitle)
    default:
      return false
  }
}

export function hydrateQueryCache(language: string, region: string) {
  if (hydrated) return
  hydrated = true
  restoring = true
  const saved = readJson<PersistedQuery[]>(QUERY_CACHE_KEY, [], PERSIST_MAX_LENGTH)
  const cutoff = Date.now() - PERSIST_MAX_AGE
  for (const entry of saved.slice(0, PERSIST_MAX_ENTRIES)) {
    if (!entry || !Array.isArray(entry.queryKey) || entry.data === undefined) continue
    if (typeof entry.updatedAt !== 'number' || entry.updatedAt < cutoff) continue
    if (!shouldPersistKey(entry.queryKey) || !isCachedQueryData(entry.queryKey, entry.data))
      continue
    if (
      INVALIDATED_CACHE_PREFIXES.some((prefix) =>
        prefix.every((part, index) => part === entry.queryKey[index]),
      )
    )
      continue
    if ((queryClient.getQueryState(entry.queryKey)?.dataUpdatedAt ?? 0) >= entry.updatedAt) continue
    const scope = entry.queryKey[1]
    const active =
      scope === 'home'
        ? entry.queryKey[2] === language && entry.queryKey[3] === region
        : scope === 'title'
          ? entry.queryKey[3] === language && entry.queryKey[4] === region
          : true
    if (active) registerCachedTitles(entry.data)
    queryClient.setQueryData(entry.queryKey, entry.data, { updatedAt: entry.updatedAt })
  }
  INVALIDATED_CACHE_PREFIXES.length = 0
  restoring = false
}

let persistTimer: ReturnType<typeof setTimeout> | undefined
type SerializedQuery = { data: unknown; updatedAt: number; json: string }
let serializedQueries = new Map<string, SerializedQuery>()

function schedulePersist() {
  if (persistTimer !== undefined) return
  persistTimer = setTimeout(() => {
    try {
      const cache = queryClient.getQueryCache()
      const entries = cache
        .getAll()
        .filter((query) => shouldPersistKey(query.queryKey))
        .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
      const unused = entries.filter(
        (query) => query.state.fetchStatus === 'idle' && !query.getObserversCount(),
      )
      for (const query of unused.slice(PERSIST_MAX_ENTRIES)) cache.remove(query)
      const next = new Map<string, SerializedQuery>()
      let length = 2
      for (const query of entries) {
        if (next.size === PERSIST_MAX_ENTRIES) break
        const { queryHash, queryKey, state } = query
        if (!cache.get(queryHash) || state.status !== 'success' || state.data === undefined)
          continue
        const previous = serializedQueries.get(queryHash)
        const entry =
          previous && previous.data === state.data && previous.updatedAt === state.dataUpdatedAt
            ? previous
            : {
                data: state.data,
                updatedAt: state.dataUpdatedAt,
                json: JSON.stringify({
                  queryKey,
                  queryHash,
                  data: state.data,
                  updatedAt: state.dataUpdatedAt,
                } satisfies PersistedQuery),
              }
        if (length + entry.json.length + 1 > PERSIST_MAX_LENGTH) continue
        next.set(queryHash, entry)
        length += entry.json.length + 1
      }
      const previousEntries = serializedQueries.values()
      const entriesToWrite = [...next.values()]
      const unchanged =
        next.size === serializedQueries.size &&
        entriesToWrite.every((entry) => entry === previousEntries.next().value)
      // A first empty write can invalidate a snapshot that has not been restored yet.
      if (!unchanged || !next.size)
        writeText(QUERY_CACHE_KEY, `[${entriesToWrite.map((entry) => entry.json).join(',')}]`)
      serializedQueries = next
    } finally {
      persistTimer = undefined
    }
  }, 450)
}

queryClient.getQueryCache().subscribe((event) => {
  if (restoring || !shouldPersistKey(event.query.queryKey)) return
  if ((event.type === 'updated' && event.action.type === 'success') || event.type === 'removed') {
    schedulePersist()
  }
})

export function clearPersistedQueries(prefix: readonly unknown[]) {
  if (!hydrated) INVALIDATED_CACHE_PREFIXES.push(prefix)
  queryClient.removeQueries({ queryKey: prefix })
  schedulePersist()
}

export const queryKeys = {
  onlineHome: (language: string, region: string) => ['online', 'home', language, region] as const,
  onlineTrending: (language: string, familyLevel = 'off', familyRegion = 'US') =>
    ['online', 'trending', language, familyLevel, familyRegion] as const,
  onlineTitle: (id: string, language: string, region: string) =>
    ['online', 'title', id, language, region] as const,
  onlineArtwork: (id: string) => ['online', 'artwork', id] as const,
  onlineSeason: (titleId: string, season: number, language: string) =>
    ['online', 'season', titleId, season, language] as const,
  onlineRecommendations: (titleId: string, language: string) =>
    ['online', 'recommendations', titleId, language] as const,
  onlineCollection: (collectionId: number, language: string) =>
    ['online', 'collection', collectionId, language] as const,
  onlineSearch: (query: string, kind: 'movie' | 'tv' | 'all', language: string) =>
    ['online', 'search', kind, language, query] as const,
  personDetails: (id: number | undefined, name: string, language: string) =>
    ['person', id ?? name.toLowerCase(), language] as const,
  serverDetail: (serverId: string, titleId: string) =>
    ['server', 'detail', serverId, titleId] as const,
  artwork: (url: string) => ['artwork', url] as const,
}
