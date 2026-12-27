import { beforeEach, expect, mock, test } from 'bun:test'
import type { Title } from '@/data/catalog'
import type { OfflineDownload } from '@/server/downloads'

const stored = new Map<string, string>()

mock.module('app-fluxstorage', () => ({
  FluxStorage: {
    read: (key: string) => stored.get(key) ?? '',
    write: (key: string, value: string) => stored.set(key, value),
    remove: (key: string) => stored.delete(key),
    isForeground: () => true,
  },
}))

const {
  downloadedTitleIds,
  downloadPercent,
  forgetOfflineMeta,
  offlineDownloadFor,
  offlineDownloadsForTitle,
  offlineUriFor,
  pruneOfflineMeta,
  rememberOfflineMeta,
  titleHasOfflineDownload,
} = await import('@/offline-downloads')

const serverSeries: Title = {
  id: 'server-tv-99',
  tmdbId: 1396,
  kind: 'series',
  name: 'Breaking Bad',
  year: 2008,
  rating: 9.5,
  certification: 'TV-MA',
  runtime: 47,
  genres: ['Drama'],
  overview: '',
  posterPath: '/poster.jpg',
  director: '',
  cast: [],
  country: 'US',
  addedAt: 1,
  collectionIds: [],
  source: 'server',
  server: { publicId: 'srv-1', itemId: 10, fileId: null, playFileId: null, parentId: null },
  onlineEpisodes: {
    1: [
      {
        id: 'srv-ep-1',
        titleId: 'server-tv-99',
        season: 1,
        episode: 1,
        name: 'Pilot',
        overview: '',
        runtime: 58,
        stillPath: '',
        fileId: 401,
      },
      {
        id: 'srv-ep-2',
        titleId: 'server-tv-99',
        season: 1,
        episode: 2,
        name: "Cat's in the Bag...",
        overview: '',
        runtime: 48,
        stillPath: '',
        fileId: 402,
      },
    ],
  },
}

beforeEach(() => {
  stored.clear()
})

test('matches server downloads by fileId and persisted metadata and prunes removed keys', () => {
  const key = JSON.stringify(['srv-1', 1, 401])
  rememberOfflineMeta(key, {
    titleId: 'server-tv-99',
    kind: 'series',
    tmdbId: 1396,
    season: 1,
    episode: 1,
    fileId: 401,
  })
  const downloads: OfflineDownload[] = [
    {
      key,
      name: 'Breaking Bad · S1 E1 · Pilot',
      certification: 'TV-MA',
      status: 'completed',
      uri: 'file:///offline/srv-ep1.mkv',
    },
  ]

  expect(offlineUriFor(downloads, serverSeries, 1, 1)).toBe('file:///offline/srv-ep1.mkv')
  expect(titleHasOfflineDownload(downloads, serverSeries)).toBe(true)
  expect(downloadedTitleIds(downloads)).toEqual(['server-tv-99'])

  pruneOfflineMeta([])
  forgetOfflineMeta(key)
  // Still matches serverSeries by fileId even without metadata
  expect(offlineUriFor(downloads, serverSeries, 1, 1)).toBe('file:///offline/srv-ep1.mkv')
})

test('prefers completed download over failed attempt for the same server file', () => {
  const key = JSON.stringify(['srv-1', 1, 401])
  const downloads: OfflineDownload[] = [
    {
      key,
      name: 'Breaking Bad · S1 E1 · Pilot',
      certification: 'TV-MA',
      status: 'failed',
      error: 'Network error',
    },
    {
      key,
      name: 'Breaking Bad · S1 E1 · Pilot',
      certification: 'TV-MA',
      status: 'completed',
      uri: 'file:///offline/srv-ep1.mkv',
    },
  ]
  expect(offlineUriFor(downloads, serverSeries, 1, 1)).toBe('file:///offline/srv-ep1.mkv')
  expect(offlineDownloadFor(downloads, serverSeries, 1, 1)?.status).toBe('completed')
})

test('computes percent for paused downloads and lists server title downloads', () => {
  const paused: OfflineDownload = {
    key: JSON.stringify(['srv-1', 1, 402]),
    name: 'Breaking Bad · S1 E2',
    certification: 'TV-MA',
    status: 'paused',
    bytes: 55,
    total: 100,
  }
  const other: OfflineDownload = {
    key: JSON.stringify(['srv-1', 1, 999]),
    name: 'Other Movie',
    certification: 'PG-13',
    status: 'downloading',
    bytes: 10,
    total: 100,
  }
  expect(downloadPercent(paused)).toBe(55)
  expect(offlineDownloadsForTitle([paused, other], serverSeries)).toEqual([paused])
})
