import { expect, mock, spyOn, test } from 'bun:test'

mock.module('app-fluxstorage', () => ({ FluxStorage: { read: () => '', write: () => {} } }))
mock.module('app-fluxlibrary', () => ({
  FluxLibrary: class {
    isOnline() {
      return true
    }
  },
}))
const openURL = mock(async (_url: string) => {})
mock.module('nitro-ui-core', () => ({ Platform: {}, Linking: { openURL } }))
mock.module('nitro-ui-renderer/hybrids', () => ({ ImageLoader: class {} }))
mock.module('@/local-library', () => ({ nativeLibrary: {} }))
mock.module('@/server/transport', () => ({ serverHeadersForUrl: () => undefined }))
mock.module('@/theme', () => ({ mixHex: () => '' }))

const { fetchOnlineHome } = await import('@/online')
const { getTitle } = await import('@/data/catalog')
const { heroArtwork, posterUrl } = await import('@/remote-image')

test('TMDB Home supplies four rails and registered titles with separate hero and card art', async () => {
  const movie = { id: 42, title: 'Example', poster_path: '/poster.jpg', backdrop_path: '/scene.jpg' }
  const tv = { id: 43, name: 'Series', poster_path: '/show.jpg' }
  const request = spyOn(globalThis, 'fetch').mockImplementation(async (url) =>
    Response.json({ results: [String(url).includes('/tv/') ? tv : movie] }),
  )
  try {
    const home = await fetchOnlineHome('en-US', 'US')
    expect(home.rows.map((row) => row.key)).toEqual(['trending-day', 'popular', 'top-rated', 'airing-now'])
    const title = home.featured[0]!
    expect(getTitle(title.id)?.name).toBe('Example')
    expect(heroArtwork(title).url).toBe('https://image.tmdb.org/t/p/w1280/scene.jpg')
    expect(posterUrl(title.posterPath)).toBe('https://image.tmdb.org/t/p/w500/poster.jpg')
    expect(heroArtwork(home.rows[3]!.items[0]).isPoster).toBe(true)
    expect(heroArtwork({ ...title, source: 'local' }).isPoster).toBe(true)
  } finally {
    request.mockRestore()
  }
})

test('the home trailer action opens the official trailer from the title details', async () => {
  const { openTrailer } = await import('@/trailer')
  const { loadOnlineTitle, onlineId } = await import('@/online')
  const request = spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({
      id: 52,
      title: 'Trailer example',
      poster_path: '/poster.jpg',
      videos: {
        results: [
          { site: 'YouTube', type: 'Trailer', key: 'abcdef12345' },
          { site: 'YouTube', type: 'Trailer', key: 'official123', official: true },
        ],
      },
    }),
  )
  try {
    const title = await loadOnlineTitle(onlineId('movie', 52))
    expect(title?.trailer).toBe('official123')
    await openTrailer(title!.trailer!)
    expect(openURL).toHaveBeenCalledWith('https://www.youtube.com/watch?v=official123')
  } finally {
    request.mockRestore()
  }
})

test('Details requests all poster and backdrop languages without a three-image limit', async () => {
  const { loadOnlineArtwork, onlineId } = await import('@/online')
  const paths = ['/1.jpg', '/2.jpg', '/3.jpg', '/4.jpg']
  const request = spyOn(globalThis, 'fetch').mockImplementation(async () =>
    Response.json({
      posters: [{ file_path: '/poster.jpg' }],
      backdrops: paths.map((file_path) => ({ file_path })),
    }),
  )
  try {
    expect(await loadOnlineArtwork(onlineId('tv', 53))).toEqual({
      posters: ['/poster.jpg'],
      backdrops: paths,
    })
    expect(request.mock.calls[0]?.[0]).toBe('https://api.themoviedb.org/3/tv/53/images')
  } finally {
    request.mockRestore()
  }
})
