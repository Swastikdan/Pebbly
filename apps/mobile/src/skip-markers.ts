import {
  applySkipBehavior,
  normalizeSkipBehavior,
  validatedSkipMarkers,
  type LearnedSkipKind,
  type SkipBehaviorAction,
  type SkipBehaviorMap,
  type SkipBehaviorState,
  type SkipMarkers,
} from '@flux/media-core'
import type { MediaKind } from '@/data/catalog'
import { tmdbImdbId } from '@/online'
import { serverJson, type ServerSession } from '@/server/transport'
import { readJson, writeJson } from '@/storage'

const CACHE_KEY = 'flux.skip-markers.v1'
const BEHAVIOR_KEY = 'flux.skip-behavior.v1'
const WEEK = 7 * 24 * 60 * 60 * 1000

type StoredBehavior = Record<string, Partial<Record<LearnedSkipKind, SkipBehaviorState>>>

export interface LoadedSkipMarkers {
  markers: SkipMarkers
  seriesKey: string
  behavior: SkipBehaviorMap
}

export function skipSeriesKey(kind: MediaKind, tmdbId: number, fallbackId?: string): string {
  if (tmdbId > 0) return kind === 'movie' ? `tmdb:movie:${tmdbId}` : `tmdb:tv:${tmdbId}`
  return fallbackId ? `local:${fallbackId}` : ''
}

export function readLocalSkipBehavior(seriesKey: string): SkipBehaviorMap {
  if (!seriesKey) return {}
  const stored = readJson<StoredBehavior>(BEHAVIOR_KEY, {})[seriesKey]
  if (!stored) return {}
  return {
    intro: stored.intro ? normalizeSkipBehavior(stored.intro) : undefined,
    recap: stored.recap ? normalizeSkipBehavior(stored.recap) : undefined,
  }
}

function writeLocalSkipBehavior(
  seriesKey: string,
  kind: LearnedSkipKind,
  state: SkipBehaviorState,
): void {
  if (!seriesKey) return
  const all = readJson<StoredBehavior>(BEHAVIOR_KEY, {})
  const nextEntry = { ...(all[seriesKey] ?? {}), [kind]: normalizeSkipBehavior(state) }
  const retained = Object.entries(all)
    .filter(([key]) => key !== seriesKey)
    .slice(-399)
  writeJson(BEHAVIOR_KEY, { ...Object.fromEntries(retained), [seriesKey]: nextEntry })
}

export async function reportSkipBehavior(
  seriesKey: string,
  kind: LearnedSkipKind,
  action: SkipBehaviorAction,
  server: ServerSession | null,
  fileId?: number,
): Promise<SkipBehaviorState> {
  const localCurrent = readLocalSkipBehavior(seriesKey)[kind]
  const optimistic = applySkipBehavior(localCurrent, action)
  writeLocalSkipBehavior(seriesKey, kind, optimistic)
  if (server && fileId) {
    try {
      const saved = await serverJson<SkipBehaviorState>(
        server,
        `/api/skip-segments/${fileId}/behavior`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, action }),
        },
      )
      const normalized = normalizeSkipBehavior(saved)
      writeLocalSkipBehavior(seriesKey, kind, normalized)
      return normalized
    } catch {
      return optimistic
    }
  }
  return optimistic
}

export async function loadSkipMarkers(
  kind: MediaKind,
  tmdbId: number,
  season: number,
  episode: number,
  server: ServerSession | null,
  fileId?: number,
  fallbackId?: string,
): Promise<LoadedSkipMarkers | null> {
  const fallbackKey = skipSeriesKey(kind, tmdbId, fallbackId)
  if (server) {
    if (!fileId) return null
    const payload = await serverJson<
      {
        enabled: boolean
        seriesKey?: string | null
        behavior?: SkipBehaviorMap
      } & SkipMarkers
    >(server, `/api/skip-segments/${fileId}`)
    if (!payload.enabled) return null
    const seriesKey = payload.seriesKey || fallbackKey
    const behavior: SkipBehaviorMap = {
      intro: payload.behavior?.intro
        ? normalizeSkipBehavior(payload.behavior.intro)
        : readLocalSkipBehavior(seriesKey).intro,
      recap: payload.behavior?.recap
        ? normalizeSkipBehavior(payload.behavior.recap)
        : readLocalSkipBehavior(seriesKey).recap,
    }
    if (seriesKey) {
      if (behavior.intro) writeLocalSkipBehavior(seriesKey, 'intro', behavior.intro)
      if (behavior.recap) writeLocalSkipBehavior(seriesKey, 'recap', behavior.recap)
    }
    return { markers: validatedSkipMarkers(payload), seriesKey, behavior }
  }
  if (!tmdbId) return null
  const key = kind === 'movie' ? `movie:${tmdbId}` : `tv:${tmdbId}:${season}:${episode}`
  type Entry = { at: number; markers: SkipMarkers }
  const cached = readJson<Record<string, Entry>>(CACHE_KEY, {})[key]
  if (cached && Date.now() - cached.at < WEEK) {
    return {
      markers: validatedSkipMarkers(cached.markers),
      seriesKey: fallbackKey,
      behavior: readLocalSkipBehavior(fallbackKey),
    }
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 5000)
  try {
    const imdb = await tmdbImdbId(kind === 'movie' ? 'movie' : 'tv', tmdbId)
    if (!imdb || !/^tt\d+$/.test(imdb)) return null
    const params = new URLSearchParams({ imdb_id: imdb })
    if (kind === 'movie') params.set('is_movie', 'true')
    else {
      params.set('season', String(season))
      params.set('episode', String(episode))
    }
    const response = await fetch(`https://api.introdb.app/segments?${params}`, {
      signal: controller.signal,
    })
    if (!response.ok && response.status !== 404) throw new Error('IntroDB is unavailable.')
    const markers = validatedSkipMarkers(response.ok ? await response.json() : null)
    const cache = readJson<Record<string, Entry>>(CACHE_KEY, {})
    const retained = Object.entries(cache)
      .sort(([, a], [, b]) => b.at - a.at)
      .filter(([id]) => id !== key)
      .slice(0, 399)
    writeJson(CACHE_KEY, { ...Object.fromEntries(retained), [key]: { at: Date.now(), markers } })
    return {
      markers,
      seriesKey: fallbackKey,
      behavior: readLocalSkipBehavior(fallbackKey),
    }
  } catch {
    return cached
      ? {
          markers: validatedSkipMarkers(cached.markers),
          seriesKey: fallbackKey,
          behavior: readLocalSkipBehavior(fallbackKey),
        }
      : null
  } finally {
    clearTimeout(timer)
  }
}
