import type { TitleDetail } from '@flux/api-client/contracts/catalog'
import { nativePlayPath, routes } from '@flux/api-client/contracts/connection'
import {
  getTitle,
  registerServerTitle,
  type Episode,
  type SeasonInfo,
  type Title,
} from '@/data/catalog'
import { getServerSession } from '@/server/session'
import {
  serverAuthHeaders,
  serverJson,
  serverMediaUrl,
  type ServerSession,
} from '@/server/transport'

export type ServerHomeRow = {
  key: string
  title: string
  items: Title[]
}

export type ServerHome = {
  featured: Title | null
  rows: ServerHomeRow[]
  episodeProgress: Record<
    string,
    { itemId: number; season: number; episode: number; position: number; duration: number }
  >
}

type ApiCard = {
  id: number
  publicId: string
  kind: string
  name: string
  year: number | null
  seasonNumber?: number | null
  episodeNumber?: number | null
  fileId?: number | null
  parentId?: number | null
  parentPublicId?: string | null
  parentTitle?: string | null
  poster: string | null
  backdrop: string | null
  overview: string | null
  rating: number | null
  runtime: number | null
  genres: string[]
  certification?: string | null
  tmdbId?: number | null
  logo?: string | null
  playFileId?: number | null
  playSubtitle?: string | null
  playWatch?: { position: number; duration: number | null; played: boolean } | null
  watch?: { position: number; duration: number | null; played: boolean } | null
  watchlist?: boolean
}

type ApiDetail = {
  item: ApiCard
  logo: string | null
  metadata: {
    overview: string | null
    tagline?: string | null
    runtime: number | null
    rating: number | null
    certification: string | null
    genres: string[]
  } | null
  cast: Array<{ id: number; name: string; character: string | null; photo: string | null }>
  trailer?: TitleDetail['trailer']
  seasons: Array<{ id: number; number: number; name?: string; poster?: string | null }> | null
  episodes: ApiCard[] | null
  file: { duration?: number | null } | null
}

type ApiPlayback = {
  path: string
  reason: string
  fileId: number
  itemId: number | null
  native?: { streamUrl: string; preferredAudioLanguage: string }
  optimization?: { status: string }
  qualities?: Array<{ id: string; label: string }>
  title?: string
  subtitle?: string | null
  seasonNumber?: number | null
  episodeNumber?: number | null
  duration?: number | null
  watch?: { position: number; duration: number | null; played: boolean } | null
  next?: {
    fileId: number
    itemId: number
    seasonNumber: number
    episodeNumber: number
    title?: string
    subtitle?: string | null
  } | null
}

function media(session: ServerSession, path: string | null | undefined) {
  if (!path) return ''
  return path.startsWith('/api/') ? serverMediaUrl(session, path) : path
}

function episodeName(name: string) {
  return name.replace(/^S\d{2}E\d{2}\s*·\s*/i, '')
}

function itemKey(publicId: string) {
  return `server-${publicId}`
}

/** Movies and series are browsable; seasons and episodes belong to a series page. */
function isTopLevel(card: ApiCard) {
  return card.kind === 'movie' || card.kind === 'series'
}

function titleFromCard(session: ServerSession, card: ApiCard): Title {
  const watch = card.watch ?? (card.kind === 'series' ? undefined : card.playWatch)
  return {
    id: itemKey(card.publicId),
    tmdbId: card.tmdbId ?? 0,
    kind: card.kind === 'series' ? 'series' : 'movie',
    name: card.name,
    year: card.year ?? 0,
    rating: card.rating ?? 0,
    certification: card.certification ?? '',
    runtime: Math.max(0, Math.round(card.runtime ?? 0)),
    genres: card.genres ?? [],
    overview: card.overview ?? '',
    posterPath: media(session, card.poster),
    backdropPath: media(session, card.backdrop) || undefined,
    logoPath: media(session, card.logo) || undefined,
    director: '',
    cast: [],
    country: '',
    addedAt: Date.now(),
    collectionIds: [],
    source: 'server',
    serverWatch: watch
      ? {
          position: watch.position,
          duration: watch.duration ?? 0,
          played: Boolean(watch.played),
        }
      : undefined,
    server: {
      publicId: card.publicId,
      itemId: card.id,
      fileId: card.fileId ?? null,
      playFileId: card.playFileId ?? card.fileId ?? null,
      parentId: card.parentId ?? null,
    },
  }
}

function episodeFromCard(session: ServerSession, title: Title, card: ApiCard): Episode {
  return {
    id: `server-episode-${card.publicId}`,
    titleId: title.id,
    season: card.seasonNumber ?? 1,
    episode: card.episodeNumber ?? 1,
    name: episodeName(card.name),
    overview: card.overview ?? '',
    runtime: Math.max(0, Math.round(card.runtime ?? title.runtime)),
    stillPath: media(session, card.poster ?? card.backdrop) || title.posterPath,
    fileId: card.fileId ?? null,
    itemId: card.id,
    serverWatch: card.watch
      ? {
          position: card.watch.position,
          duration: card.watch.duration ?? 0,
          played: Boolean(card.watch.played),
        }
      : undefined,
  }
}

function register(title: Title) {
  return registerServerTitle(title)
}

export function serverTitleId(publicId: string) {
  return itemKey(publicId)
}

export async function loadServerHome(session: ServerSession): Promise<ServerHome> {
  const payload = await serverJson<{
    featured: ApiCard | null
    rows: Array<{ key: string; title: string; items: ApiCard[] }>
  }>(session, routes.home)
  const episodeProgress: ServerHome['episodeProgress'] = {}
  const continueItems = payload.rows.find((row) => row.key === 'continue')?.items ?? []
  for (const card of continueItems) {
    if (
      card.kind !== 'episode' ||
      !card.parentPublicId ||
      card.seasonNumber == null ||
      card.episodeNumber == null ||
      !card.watch?.duration ||
      card.watch.position <= 0 ||
      card.watch.played
    )
      continue
    const id = serverTitleId(card.parentPublicId)
    episodeProgress[id] ??= {
      itemId: card.id,
      season: card.seasonNumber,
      episode: card.episodeNumber,
      position: card.watch.position,
      duration: card.watch.duration,
    }
  }
  return {
    episodeProgress,
    featured:
      payload.featured && isTopLevel(payload.featured)
        ? register(titleFromCard(session, payload.featured))
        : null,
    rows: payload.rows
      .map((row) => ({
        key: row.key,
        title: row.title,
        items: row.items.filter(isTopLevel).map((card) => register(titleFromCard(session, card))),
      }))
      .filter((row) => row.items.length > 0),
  }
}

export async function loadServerTitles(session: ServerSession): Promise<Title[]> {
  const payload = await serverJson<{ items: ApiCard[]; total: number }>(
    session,
    `${routes.items}?limit=200&sort=added`,
  )
  return payload.items.filter(isTopLevel).map((card) => register(titleFromCard(session, card)))
}

export type ServerTmdbCollection = { id: string; name: string; count: number; poster?: string }

export async function loadServerTmdbCollections(
  session: ServerSession,
): Promise<ServerTmdbCollection[]> {
  const { collections } = await serverJson<{
    collections: { id: number; name: string; count: number; poster: string | null }[]
  }>(session, '/api/collections')
  return collections
    .filter((entry) => entry.id < 0 && entry.count > 0)
    .map((entry) => ({
      ...entry,
      id: `server-tmdb-${-entry.id}`,
      poster: media(session, entry.poster) || undefined,
    }))
}

export async function loadServerTmdbTitles(
  session: ServerSession,
  collectionId: string,
): Promise<Title[]> {
  const id = /^server-tmdb-(\d+)$/.exec(collectionId)?.[1]
  if (!id) return []
  const { items } = await serverJson<{ items: ApiCard[] }>(session, `/api/collections/-${id}`)
  return items.filter(isTopLevel).map((card) => register(titleFromCard(session, card)))
}

const detailCache = new WeakMap<ServerSession, Map<string, { at: number; title: Title }>>()
const detailRequests = new WeakMap<ServerSession, Map<string, Promise<Title>>>()

export function cachedServerDetail(session: ServerSession, id: string) {
  return detailCache.get(session)?.get(id)?.title
}

export function loadServerDetail(session: ServerSession, title: Title): Promise<Title> {
  const cache = detailCache.get(session) ?? new Map<string, { at: number; title: Title }>()
  detailCache.set(session, cache)
  const cached = cache.get(title.id)
  if (cached && Date.now() - cached.at < 60_000) return Promise.resolve(cached.title)

  const requests = detailRequests.get(session) ?? new Map<string, Promise<Title>>()
  detailRequests.set(session, requests)
  const pending = requests.get(title.id)
  if (pending) return pending

  const request = fetchServerDetail(session, title)
    .then((detail) => {
      cache.delete(title.id)
      cache.set(title.id, { at: Date.now(), title: detail })
      if (cache.size > 64) {
        const oldest = cache.keys().next().value
        if (oldest !== undefined) cache.delete(oldest)
      }
      return detail
    })
    .finally(() => requests.delete(title.id))
  requests.set(title.id, request)
  return request
}

async function fetchServerDetail(session: ServerSession, title: Title): Promise<Title> {
  const raw = await serverJson<ApiDetail>(
    session,
    `${routes.items}/${encodeURIComponent(title.server?.publicId ?? title.id.replace(/^server-/, ''))}`,
  )
  const base = titleFromCard(session, raw.item)
  const episodes = (raw.episodes ?? []).map((card) => episodeFromCard(session, base, card))
  const bySeason = new Map<number, Episode[]>()
  for (const episode of episodes) {
    const list = bySeason.get(episode.season) ?? []
    list.push(episode)
    bySeason.set(episode.season, list)
  }
  const seasons: SeasonInfo[] = (
    raw.seasons?.length
      ? raw.seasons.map((season) => ({
          number: season.number,
          episodes: bySeason.get(season.number)?.length ?? 0,
          year: base.year,
        }))
      : Array.from(bySeason.keys()).map((number) => ({
          number,
          episodes: bySeason.get(number)?.length ?? 0,
          year: base.year,
        }))
  ).sort((a, b) => a.number - b.number)
  const metadata = raw.metadata
  const detailed: Title = {
    ...base,
    rating: metadata?.rating ?? base.rating,
    certification: metadata?.certification ?? base.certification,
    runtime: Math.max(0, Math.round(metadata?.runtime ?? base.runtime)),
    genres: metadata?.genres?.length ? metadata.genres : base.genres,
    overview: metadata?.overview ?? base.overview,
    tagline: metadata?.tagline?.trim() || base.tagline,
    posterPath: media(session, raw.item.poster) || base.posterPath,
    backdropPath: media(session, raw.item.backdrop) || base.backdropPath,
    logoPath: media(session, raw.logo ?? raw.item.logo) || base.logoPath,
    trailer: raw.trailer?.provider.toLowerCase() === 'youtube' ? raw.trailer.key : undefined,
    cast: raw.cast.map((person) => person.name),
    castArtwork: raw.cast.map((person) => ({
      name: person.name,
      character: person.character ?? '',
      profile: media(session, person.photo) || null,
    })),
    seasons: seasons.length ? seasons : undefined,
    onlineEpisodes: bySeason.size
      ? Object.fromEntries(
          Array.from(bySeason.entries()).map(([number, list]) => [
            number,
            [...list].sort((a, b) => a.episode - b.episode),
          ]),
        )
      : undefined,
    onlineSeasonsLoaded: Array.from(bySeason.keys()),
  }
  return getServerSession() === session ? register(detailed) : detailed
}

export async function searchServer(
  session: ServerSession,
  query: string,
): Promise<{ titles: Title[]; episodes: Array<{ title: Title; episode: Episode }> }> {
  const trimmed = query.trim()
  if (!trimmed) return { titles: [], episodes: [] }
  const payload = await serverJson<{ titles: ApiCard[]; episodes: ApiCard[] }>(
    session,
    `/api/search?q=${encodeURIComponent(trimmed)}`,
  )
  const titles = payload.titles
    .filter(isTopLevel)
    .map((card) => register(titleFromCard(session, card)))
  const episodes: Array<{ title: Title; episode: Episode }> = []
  for (const card of payload.episodes) {
    const parentId = card.parentPublicId ? itemKey(card.parentPublicId) : ''
    let parent = parentId ? getTitle(parentId) : undefined
    if (!parent && parentId && card.parentId != null) {
      parent = register({
        ...titleFromCard(session, {
          ...card,
          id: card.parentId,
          publicId: card.parentPublicId!,
          kind: 'series',
          name: card.parentTitle ?? card.name,
          seasonNumber: null,
          episodeNumber: null,
          fileId: null,
          poster: null,
          backdrop: null,
          overview: null,
          playFileId: null,
        }),
        posterPath: media(session, card.backdrop) || media(session, card.poster),
      })
    }
    if (!parent) continue
    episodes.push({ title: parent, episode: episodeFromCard(session, parent, card) })
  }
  return { titles, episodes }
}

export type ServerPlayback = {
  url: string
  preparedUrl?: string
  conversionUrl: string
  qualities: NonNullable<ApiPlayback['qualities']>
  headers: Record<string, string>
  itemId: number
  fileId: number
  duration: number
  position: number
  reason: string
  next: ApiPlayback['next']
}

export async function loadServerPlayback(
  session: ServerSession,
  title: Title,
  season?: number,
  episode?: number,
): Promise<ServerPlayback> {
  if (!title.server) throw new Error('This title is not linked to a server file.')
  let fileId: number | null = title.server.fileId ?? title.server.playFileId
  let itemId = title.server.itemId
  if (title.kind === 'series') {
    const targetSeason = season ?? 1
    const targetEpisode = episode ?? 1
    const entry = title.onlineEpisodes?.[targetSeason]?.find(
      (value) => value.episode === targetEpisode,
    )
    if (!entry?.fileId) throw new Error('This episode has no playable file on Flux Server.')
    fileId = entry.fileId
    if (entry.itemId) itemId = entry.itemId
  }
  if (!fileId) throw new Error('No playable file is linked to this title yet.')
  const raw = await serverJson<ApiPlayback>(session, nativePlayPath(fileId))
  if (!raw.native?.streamUrl) throw new Error(raw.reason || 'The server did not return a stream.')
  return {
    url: serverMediaUrl(session, raw.native.streamUrl),
    preparedUrl:
      raw.optimization?.status === 'done'
        ? serverMediaUrl(session, `/api/stream/${raw.fileId}`)
        : undefined,
    conversionUrl: serverMediaUrl(session, `/api/stream/${raw.fileId}/transcode`),
    qualities: raw.qualities?.filter(({ id }) => id !== 'original') ?? [],
    headers: serverAuthHeaders(session),
    itemId: raw.itemId ?? itemId,
    fileId: raw.fileId,
    duration: raw.duration ?? 0,
    position: raw.watch?.position ?? 0,
    reason: raw.reason,
    next: raw.next ?? null,
  }
}

export async function reportServerProgress(
  session: ServerSession,
  itemId: number,
  position: number,
  duration: number,
  played: boolean,
) {
  await serverJson<{ ok: boolean }>(session, routes.progress, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId, position, duration, played }),
  })
}

export async function setServerWatchlist(
  session: ServerSession,
  itemId: number,
  watchlisted: boolean,
) {
  await serverJson<{ ok: boolean }>(session, `${routes.items}/${itemId}/flags`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ watchlist: watchlisted }),
  })
}

export async function loadServerWatchlist(session: ServerSession): Promise<Title[]> {
  const payload = await serverJson<{ items: ApiCard[] }>(
    session,
    `${routes.items}?watchlist=true&limit=60`,
  )
  return payload.items.filter(isTopLevel).map((card) => register(titleFromCard(session, card)))
}

export async function setServerWatched(session: ServerSession, itemId: number, played: boolean) {
  await serverJson<{ ok: boolean }>(session, `/api/watch/${itemId}/played`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ played }),
  })
}

export async function clearServerWatch(session: ServerSession, itemId: number) {
  await serverJson<{ ok: boolean }>(session, `/api/watch/${itemId}`, {
    method: 'DELETE',
  })
}
