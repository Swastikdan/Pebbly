import { expect, mock, test } from 'bun:test'
import {
  mobileFallbackQuality,
  playbackClock,
  playbackRequest,
  type PlaybackSource,
} from '@/server/playback-source'
import type { ServerSession } from '@/server/transport'

type RequestRecord = {
  path: string
  method?: string
  body?: unknown
}

const stored = new Map<string, string>()
const requests: RequestRecord[] = []
let jsonResponder: (path: string, init?: { method?: string; body?: string }) => unknown = () => ({})

mock.module('app-fluxstorage', () => ({
  FluxStorage: {
    read: (key: string) => stored.get(key) ?? '',
    write: (key: string, value: string) => stored.set(key, value),
    remove: (key: string) => stored.delete(key),
    isForeground: () => true,
  },
}))

mock.module('@/server/transport', () => ({
  serverAuthHeaders: (session: ServerSession) => ({ Authorization: `Bearer ${session.token}` }),
  serverMediaUrl: (session: ServerSession, path: string) => `${session.address}${path}`,
  serverJson: async (
    session: ServerSession,
    path: string,
    init?: { method?: string; body?: string },
  ) => {
    void session
    requests.push({
      path,
      method: init?.method,
      body: init?.body ? JSON.parse(init.body) : undefined,
    })
    return jsonResponder(path, init)
  },
}))

const {
  clearServerWatch,
  loadServerDetail,
  loadServerHome,
  loadServerTitles,
  reportServerProgress,
  setServerWatched,
} = await import('@/server/catalog')

const session: ServerSession = {
  address: 'http://localhost:7010',
  serverId: 'srv-1',
  token: 'test-token',
  user: { id: 1, username: 'owner', role: 'owner' },
  device: { id: 'dev-1', name: 'Phone' },
  connectedAt: 1,
}

const headers = { Authorization: 'Bearer test' }
const url = 'http://localhost:7010/api/stream/1/transcode'

test('uses only supported lower qualities for automatic fallback', () => {
  expect(mobileFallbackQuality(['1080', '720', '480'])).toBe('720')
  expect(mobileFallbackQuality(['480', '360'])).toBe('480')
  expect(mobileFallbackQuality([])).toBeUndefined()
})

test('reopens converted playback at the requested episode time', () => {
  const source: PlaybackSource = { kind: 'live', url, headers, quality: '480', startAt: 125.25 }
  expect(playbackRequest(source)).toEqual({ url: `${url}?quality=480&start=125.250`, startAt: 0 })
  expect(playbackClock(source, 10, 200, 400)).toEqual({ position: 135.25, duration: 400 })
  expect(playbackRequest({ ...source, startAt: 0 })).toEqual({
    url: `${url}?quality=480`,
    startAt: 0,
  })
  expect(playbackRequest({ ...source, quality: undefined })).toEqual({
    url: `${url}?start=125.250`,
    startAt: 0,
  })
})

test('original and prepared streams still use native seeking and duration', () => {
  for (const kind of ['original', 'prepared'] as const) {
    const source: PlaybackSource = { kind, url, headers, startAt: 25 }
    expect(playbackRequest(source)).toEqual({ url, startAt: 25 })
    expect(playbackClock(source, 30, 400, 380)).toEqual({ position: 30, duration: 400 })
  }
})

test('server catalog preserves movie playWatch and episode watch progress', async () => {
  requests.length = 0
  jsonResponder = (path) => {
    if (path.startsWith('/api/items?')) {
      return {
        items: [
          {
            id: 10,
            publicId: 'movie-10',
            kind: 'movie',
            name: 'Heat',
            year: 1995,
            fileId: 100,
            poster: '/api/art/10',
            backdrop: null,
            overview: null,
            rating: 8.3,
            runtime: 170,
            genres: ['Crime'],
            playWatch: { position: 642, duration: 10200, played: false },
          },
          {
            id: 20,
            publicId: 'series-20',
            kind: 'series',
            name: 'Severance',
            year: 2022,
            poster: '/api/art/20',
            backdrop: null,
            overview: null,
            rating: 8.7,
            runtime: 50,
            genres: ['Drama'],
            playWatch: { position: 99, duration: 3000, played: false },
          },
        ],
      }
    }
    return {
      item: {
        id: 20,
        publicId: 'series-20',
        kind: 'series',
        name: 'Severance',
        year: 2022,
        poster: '/api/art/20',
        backdrop: null,
        overview: null,
        rating: 8.7,
        runtime: 50,
        genres: ['Drama'],
      },
      logo: null,
      metadata: null,
      cast: [],
      trailer: null,
      seasons: [{ id: 1, number: 1 }],
      episodes: [
        {
          id: 21,
          publicId: 'ep-21',
          kind: 'episode',
          name: 'S01E01 · Good News About Hell',
          year: 2022,
          seasonNumber: 1,
          episodeNumber: 1,
          fileId: 201,
          parentId: 20,
          poster: null,
          backdrop: null,
          overview: null,
          rating: null,
          runtime: 55,
          genres: [],
          watch: { position: 2800, duration: 3300, played: true },
        },
        {
          id: 22,
          publicId: 'ep-22',
          kind: 'episode',
          name: 'S01E02 · Half Loop',
          year: 2022,
          seasonNumber: 1,
          episodeNumber: 2,
          fileId: 202,
          parentId: 20,
          poster: null,
          backdrop: null,
          overview: null,
          rating: null,
          runtime: 47,
          genres: [],
          watch: { position: 412, duration: 2820, played: false },
        },
      ],
      file: null,
    }
  }

  const titles = await loadServerTitles(session)
  expect(titles[0]?.serverWatch).toEqual({ position: 642, duration: 10200, played: false })
  expect(titles[1]?.serverWatch).toBeUndefined()

  const detail = await loadServerDetail(session, titles[1]!)
  const seasonOne = detail.onlineEpisodes?.[1] ?? []
  expect(seasonOne).toHaveLength(2)
  expect(seasonOne[0]?.name).toBe('Good News About Hell')
  expect(seasonOne[0]?.itemId).toBe(21)
  expect(seasonOne[0]?.serverWatch).toEqual({ position: 2800, duration: 3300, played: true })
  expect(seasonOne[1]?.serverWatch).toEqual({ position: 412, duration: 2820, played: false })
})

test('server Home keeps the newest in-progress episode under its series ID', async () => {
  const episode = {
    id: 37,
    publicId: 'episode-37',
    parentPublicId: 'series-30',
    kind: 'episode',
    seasonNumber: 3,
    episodeNumber: 7,
    watch: { position: 180, duration: 2400, played: false },
  }
  jsonResponder = () => ({
    featured: null,
    rows: [
      {
        key: 'continue',
        title: 'Continue watching',
        items: [
          episode,
          { ...episode, id: 36, publicId: 'episode-36', episodeNumber: 6 },
          {
            ...episode,
            id: 41,
            parentPublicId: 'series-40',
            watch: { ...episode.watch, played: true },
          },
        ],
      },
    ],
  })

  const home = await loadServerHome(session)
  expect(home.episodeProgress).toEqual({
    'server-series-30': { itemId: 37, season: 3, episode: 7, position: 180, duration: 2400 },
  })
  expect(home.rows).toEqual([])
})

test('server watch mutations send expected progress, played, and clear payloads', async () => {
  requests.length = 0
  jsonResponder = () => ({})

  await reportServerProgress(session, 21, 515.5, 3000)
  await setServerWatched(session, 21, true)
  await clearServerWatch(session, 21)

  expect(requests).toEqual([
    {
      path: '/api/progress',
      method: 'POST',
      body: { itemId: 21, position: 515.5, duration: 3000 },
    },
    { path: '/api/watch/21/played', method: 'POST', body: { played: true } },
    { path: '/api/watch/21', method: 'DELETE', body: undefined },
  ])
})

test('device playback accepts files and rejects remote sources', () => {
  const local = (url: string) => playbackRequest({ kind: 'local', url, headers: {}, startAt: 0 })
  for (const uri of ['/storage/video.mkv', 'file:///video.mkv', 'content://media/1'])
    expect(local(uri).url).toBe(uri)
  for (const uri of ['https://example.org/watch', '//example.org/video', 'data:video/mp4,'])
    expect(() => local(uri)).toThrow()
})
