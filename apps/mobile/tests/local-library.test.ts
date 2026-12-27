import { certificationAge, familyAllows } from '@/family'
import { mergeHybridEpisodes, mergeHybridSeasons, titleHasFile } from '@/data/catalog'
import { playbackSource } from '@/media-source'
import { beforeEach, expect, mock, test } from 'bun:test'
import type { LibraryRoot } from '@/local-library'

const scanFolder = mock(async (_uri: string) => '')
const folderFingerprint = mock(async (_uri: string) => '')
mock.module('app-fluxlibrary', () => ({
  FluxLibrary: class {
    scanFolder = scanFolder
    folderFingerprint = folderFingerprint
  },
}))
mock.module('app-fluxstorage', () => ({ FluxStorage: { read: () => '', write: () => {} } }))

const {
  refreshLibraryFolder,
  iterateScannedTitles,
  mergeScannedMatches,
  rootFilesFingerprint,
  hasLibraryFolderChanged,
  localTitleDeleteTargets,
} = await import('@/local-library')

const first = {
  uri: 'content://first',
  name: 'Movie.2021.mkv',
  relativePath: 'Movie.2021.mkv',
  size: 100,
  modifiedAt: 200,
}
const second = {
  uri: 'content://second',
  name: 'Other.2022.mp4',
  relativePath: 'Other.2022.mp4',
  size: 120,
  modifiedAt: 300,
}
const root: LibraryRoot = {
  uri: 'content://root',
  name: 'Movies',
  kind: 'movies',
  files: [first, second],
}

beforeEach(() => {
  scanFolder.mockReset()
  folderFingerprint.mockReset()
})

test('concurrent refreshes share a scan and keep the original catalog when the folder is unchanged', async () => {
  scanFolder.mockResolvedValue(JSON.stringify(root))
  const results = await Promise.all([refreshLibraryFolder(root), refreshLibraryFolder(root)])
  expect(scanFolder).toHaveBeenCalledTimes(1)
  expect(results[0]).toBe(root)
  expect(results[1]).toBe(root)
})

test('a rescan keeps unchanged files and reindexes a renamed video', async () => {
  const renamed = { ...second, name: 'New.Name.2023.mp4', relativePath: 'New.Name.2023.mp4' }
  scanFolder.mockResolvedValue(JSON.stringify({ ...root, files: [first, renamed] }))
  const refreshed = (await refreshLibraryFolder(root))!
  expect(refreshed.files[0]).toBe(first)
  expect(refreshed.files[1]).toEqual(renamed)
  expect(Array.from(iterateScannedTitles([refreshed], {})).map((title) => title?.year)).toEqual([
    2021, 2023,
  ])
})

test('a failed folder scan can be retried and an empty metadata result keeps existing state', async () => {
  scanFolder.mockRejectedValueOnce(new Error('Folder not accessible'))
  scanFolder.mockResolvedValueOnce(JSON.stringify(root))
  expect(await refreshLibraryFolder(root)).toBeNull()
  expect(await refreshLibraryFolder(root)).toBe(root)
  const matches = {}
  expect(mergeScannedMatches(matches, {})).toBe(matches)
})

test('discovery entries and missing episodes never play another file', () => {
  const movie = Array.from(iterateScannedTitles([root], {}))[0]!
  expect(playbackSource(movie)).toBe(first.uri)
  expect(playbackSource({ ...movie, source: 'online' })).toBeUndefined()
  expect(playbackSource({ ...movie, kind: 'series' }, 2, 5)).toBeUndefined()
})

test('a partial third season keeps its file while missing episodes remain metadata only', () => {
  const local = { number: 3, episodes: 1, year: 2024 }
  const catalog = [1, 2, 3, 4, 5].map((number) => ({ number, episodes: 2, year: 2021 + number }))
  expect(mergeHybridSeasons([local], catalog)).toEqual(catalog)
  const episode = {
    id: 's3e1',
    titleId: 'series',
    season: 3,
    episode: 1,
    name: 'First',
    overview: '',
    runtime: 42,
    stillPath: '',
  }
  const episodes = mergeHybridEpisodes(
    [{ ...episode, id: 'file', filePath: first.uri }],
    [episode, { ...episode, id: 's3e2', episode: 2 }],
  )
  const title = {
    ...Array.from(iterateScannedTitles([root], {}))[0]!,
    kind: 'series' as const,
    onlineEpisodes: { 3: episodes },
  }
  expect(episodes.map((item) => item.id)).toEqual(['file', 's3e2'])
  expect(playbackSource(title, 3, 1)).toBe(first.uri)
  expect(titleHasFile(title, 3, 2)).toBe(false)
  expect(titleHasFile(title, 1, 1)).toBe(false)
})

test('family policy handles international certificates, unrated markers, and rating backfill merges', () => {
  expect(certificationAge('FSK 6')).toBe(6)
  expect(certificationAge('FSK 16')).toBe(16)
  expect(certificationAge('U/A 13+')).toBe(13)
  expect(certificationAge('TP')).toBe(0)
  expect(certificationAge('NR')).toBeNull()
  expect(certificationAge('Not Rated')).toBeNull()
  expect(familyAllows('FSK 6', 'little', true)).toBe(true)
  expect(familyAllows('TV-Y7-FV', 'little', true)).toBe(true)
  expect(familyAllows('PG', 'little', true)).toBe(false)
  expect(familyAllows('PG', 'older', true)).toBe(true)
  expect(familyAllows('U/A 13+', 'teen', true)).toBe(true)
  expect(familyAllows('R', 'teen', true)).toBe(false)
  expect(familyAllows('NR', 'teen', true)).toBe(false)
  expect(familyAllows('NR', 'teen', false)).toBe(true)

  const existing = {
    local1: {
      tmdbId: 42,
      kind: 'movie' as const,
      name: 'Sample',
      year: 2024,
      rating: 7,
      certification: '',
      runtime: 90,
      genres: [],
      overview: '',
      posterPath: '',
      director: '',
      cast: [],
      country: 'US',
      tmdbCollection: null,
    },
  }
  const merged = mergeScannedMatches(existing, {
    local1: { ...existing.local1, certification: 'PG', certificationRegion: 'US' },
  })
  expect(merged.local1?.certification).toBe('PG')
  expect(merged.local1?.certificationRegion).toBe('US')
  const switchedRegion = mergeScannedMatches(merged, {
    local1: { ...merged.local1!, certification: '12A', certificationRegion: 'GB' },
  })
  expect(switchedRegion.local1?.certification).toBe('12A')
  expect(switchedRegion.local1?.certificationRegion).toBe('GB')
})

test('folder fingerprint is order-independent and detects changes before running a full scan', async () => {
  const baseline = rootFilesFingerprint([first, second])
  expect(rootFilesFingerprint([second, first])).toBe(baseline)
  expect(rootFilesFingerprint([first])).not.toBe(baseline)
  expect(rootFilesFingerprint([first, { ...second, size: 121 }])).not.toBe(baseline)
  expect(rootFilesFingerprint([first, { ...second, relativePath: 'Sub/Other.2022.mp4' }])).not.toBe(
    baseline,
  )
  expect(rootFilesFingerprint([first, { ...second, modifiedAt: 301 }])).not.toBe(baseline)

  folderFingerprint.mockResolvedValueOnce(baseline)
  expect(await hasLibraryFolderChanged(root)).toBe(false)

  folderFingerprint.mockResolvedValueOnce(rootFilesFingerprint([first]))
  expect(await hasLibraryFolderChanged(root)).toBe(true)

  folderFingerprint.mockRejectedValueOnce(new Error('Folder temporarily unavailable'))
  expect(await hasLibraryFolderChanged(root)).toBe(false)

  expect(scanFolder).not.toHaveBeenCalled()
})

test('localTitleDeleteTargets keeps movies file-only and collects deepest-first folders for series', () => {
  const movie = Array.from(iterateScannedTitles([root], {}))[0]!
  expect(localTitleDeleteTargets(movie, [root])).toEqual({
    rootUri: root.uri,
    fileUris: [first.uri],
    seriesFolders: [],
  })
  expect(localTitleDeleteTargets({ ...movie, source: 'online' }, [root])).toBeNull()

  const ep1 = {
    uri: 'content://ep1',
    name: 'S01E01.mkv',
    relativePath: 'Show A/Season 1/S01E01.mkv',
    size: 100,
    modifiedAt: 200,
  }
  const ep2 = {
    uri: 'content://ep2',
    name: 'S02E01.mkv',
    relativePath: 'Show A/Season 2/S02E01.mkv',
    size: 120,
    modifiedAt: 300,
  }
  const tvRoot: LibraryRoot = {
    uri: 'content://tv',
    name: 'TV',
    kind: 'tv',
    files: [ep1, ep2],
  }
  const series = Array.from(iterateScannedTitles([tvRoot], {})).find(Boolean)!
  expect(localTitleDeleteTargets(series, [tvRoot])).toEqual({
    rootUri: tvRoot.uri,
    fileUris: [ep1.uri, ep2.uri],
    seriesFolders: ['Show A/Season 1', 'Show A/Season 2', 'Show A'],
  })
})
