import { episodesFor, type MediaKind, type Title } from '@/data/catalog'
import type { OfflineDownload } from '@/server/downloads'
import { readJson, writeJson } from '@/storage'

const onlineId = (kind: 'movie' | 'tv', tmdbId: number) => `online-${kind}-${tmdbId}`

const META_KEY = 'flux.offline-meta.v1'

export type OfflineTargetMeta = {
  titleId?: string
  kind: MediaKind
  tmdbId: number
  season?: number
  episode?: number
  fileId?: number
}

type ParsedDownloadKey = {
  kind: 'server'
  serverId: string
  userId: number
  fileId: number
}

let cachedMeta: Record<string, OfflineTargetMeta> | undefined

function readMetaMap(): Record<string, OfflineTargetMeta> {
  if (!cachedMeta) {
    cachedMeta = readJson<Record<string, OfflineTargetMeta>>(META_KEY, {})
  }
  return cachedMeta
}

export function rememberOfflineMeta(key: string, meta: OfflineTargetMeta) {
  const current = { ...readMetaMap(), [key]: meta }
  cachedMeta = current
  writeJson(META_KEY, current)
}

export function forgetOfflineMeta(key: string) {
  const map = readMetaMap()
  if (!(key in map)) return
  const next = { ...map }
  delete next[key]
  cachedMeta = next
  writeJson(META_KEY, next)
}

export function pruneOfflineMeta(downloads: OfflineDownload[]) {
  const map = readMetaMap()
  const activeKeys = new Set(downloads.map((item) => item.key))
  let changed = false
  const next: Record<string, OfflineTargetMeta> = {}
  for (const [key, value] of Object.entries(map)) {
    if (activeKeys.has(key)) next[key] = value
    else changed = true
  }
  if (changed) {
    cachedMeta = next
    writeJson(META_KEY, next)
  }
}

export function parseOfflineKey(key: string): ParsedDownloadKey | null {
  try {
    const parsed: unknown = JSON.parse(key)
    if (!Array.isArray(parsed)) return null
    if (
      parsed.length === 3 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'number' &&
      typeof parsed[2] === 'number'
    ) {
      return { kind: 'server', serverId: parsed[0], userId: parsed[1], fileId: parsed[2] }
    }
    return null
  } catch {
    return null
  }
}

const STATUS_PRIORITY: Record<OfflineDownload['status'], number> = {
  completed: 4,
  downloading: 3,
  paused: 2,
  queued: 1,
  failed: 0,
}

function matchesTitleTarget(
  item: OfflineDownload,
  title: Pick<Title, 'id' | 'kind' | 'tmdbId' | 'server' | 'onlineEpisodes'>,
  season?: number,
  episode?: number,
): boolean {
  const parsed = parseOfflineKey(item.key)
  const meta = readMetaMap()[item.key]
  if (meta) {
    const sameTitle =
      meta.titleId === title.id ||
      (title.tmdbId > 0 && meta.tmdbId === title.tmdbId && meta.kind === title.kind)
    if (sameTitle) {
      if (title.kind === 'series') {
        return (
          season != null && episode != null && meta.season === season && meta.episode === episode
        )
      }
      return true
    }
  }

  if (parsed?.kind === 'server') {
    if (title.kind === 'series') {
      if (season == null || episode == null) return false
      const target = episodesFor(title as Title, season).find((entry) => entry.episode === episode)
      return target?.fileId === parsed.fileId
    }
    const movieFileId = title.server?.fileId ?? title.server?.playFileId
    return movieFileId != null && movieFileId === parsed.fileId
  }

  return false
}

export function offlineDownloadFor(
  downloads: OfflineDownload[],
  title: Pick<Title, 'id' | 'kind' | 'tmdbId' | 'server' | 'onlineEpisodes'> | undefined,
  season?: number,
  episode?: number,
): OfflineDownload | undefined {
  if (!title || !downloads.length) return undefined
  let best: OfflineDownload | undefined
  for (const item of downloads) {
    if (!matchesTitleTarget(item, title, season, episode)) continue
    if (!best) {
      best = item
      continue
    }
    const itemRank = item.status === 'completed' && !item.uri ? -1 : STATUS_PRIORITY[item.status]
    const bestRank = best.status === 'completed' && !best.uri ? -1 : STATUS_PRIORITY[best.status]
    if (itemRank > bestRank) best = item
  }
  return best
}

export function offlineUriFor(
  downloads: OfflineDownload[],
  title: Pick<Title, 'id' | 'kind' | 'tmdbId' | 'server' | 'onlineEpisodes'> | undefined,
  season?: number,
  episode?: number,
): string | undefined {
  const match = offlineDownloadFor(downloads, title, season, episode)
  return match?.status === 'completed' ? match.uri : undefined
}

export function titleHasOfflineDownload(
  downloads: OfflineDownload[],
  title: Pick<Title, 'id' | 'kind' | 'tmdbId' | 'server' | 'onlineEpisodes'>,
): boolean {
  if (!downloads.length) return false
  if (title.kind === 'movie') return Boolean(offlineUriFor(downloads, title))
  return downloads.some((item) => {
    if (item.status !== 'completed' || !item.uri) return false
    const parsed = parseOfflineKey(item.key)
    const meta = readMetaMap()[item.key]
    if (
      meta &&
      (meta.titleId === title.id ||
        (title.tmdbId > 0 && meta.tmdbId === title.tmdbId && meta.kind === 'series'))
    ) {
      return true
    }
    if (parsed?.kind === 'server') {
      return Object.values(title.onlineEpisodes ?? {})
        .flat()
        .some((entry) => entry.fileId === parsed.fileId)
    }
    return false
  })
}

export function downloadedTitleIds(downloads: OfflineDownload[]): string[] {
  const ids = new Set<string>()
  const metaMap = readMetaMap()
  for (const item of downloads) {
    if (item.status === 'failed') continue
    const meta = metaMap[item.key]
    if (meta?.titleId) ids.add(meta.titleId)
    else if (meta && meta.tmdbId > 0)
      ids.add(onlineId(meta.kind === 'series' ? 'tv' : 'movie', meta.tmdbId))
  }
  return [...ids]
}

export function offlineDownloadsForTitle(
  downloads: OfflineDownload[],
  title: Pick<Title, 'id' | 'kind' | 'tmdbId' | 'server' | 'onlineEpisodes'> | undefined,
): OfflineDownload[] {
  if (!title || !downloads.length) return []
  return downloads.filter((item) => {
    const parsed = parseOfflineKey(item.key)
    const meta = readMetaMap()[item.key]
    if (meta) {
      return (
        meta.titleId === title.id ||
        (title.tmdbId > 0 && meta.tmdbId === title.tmdbId && meta.kind === title.kind)
      )
    }
    if (parsed?.kind === 'server') {
      if (title.kind === 'series') {
        return Object.values(title.onlineEpisodes ?? {})
          .flat()
          .some((entry) => entry.fileId === parsed.fileId)
      }
      const movieFileId = title.server?.fileId ?? title.server?.playFileId
      return movieFileId != null && movieFileId === parsed.fileId
    }
    return false
  })
}

export function downloadPercent(item: OfflineDownload | undefined): number {
  if (!item) return 0
  if (item.status === 'completed') return 100
  if ((item.status === 'downloading' || item.status === 'paused') && item.total && item.total > 0) {
    return Math.min(99, Math.max(0, Math.floor(((item.bytes ?? 0) / item.total) * 100)))
  }
  return 0
}
