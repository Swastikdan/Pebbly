import { expect, mock, spyOn, test } from 'bun:test'

const storageKey = 'flux.query-cache.v1'
const writes: string[] = []
let resolveWrite: (() => void) | undefined

mock.module('app-fluxstorage', () => ({
  FluxStorage: {
    read: () => '',
    write: (key: string, value: string) => {
      if (key !== storageKey) return
      writes.push(value)
      resolveWrite?.()
    },
  },
}))

const { clearPersistedQueries, hydrateQueryCache, queryClient, queryKeys } = await import('@/query')

function waitForWrite() {
  return new Promise<void>((resolve) => {
    resolveWrite = resolve
  })
}

test('persistence reuses unchanged entries and removes cleared query data', async () => {
  hydrateQueryCache('en-US', 'US')
  const trending = queryKeys.onlineTrending('en-US')
  const recents = queryKeys.onlineSearch('arrival', 'all', 'en-US')
  const trendingData = [{ id: 'online-movie-1', name: 'Fixture' }]
  let write = waitForWrite()
  queryClient.setQueryData(trending, trendingData)
  await write

  const stringify = JSON.stringify
  const watched = spyOn(JSON, 'stringify').mockImplementation((value: unknown) => stringify(value))
  try {
    write = waitForWrite()
    queryClient.setQueryData(recents, [])
    await write
    expect(
      watched.mock.calls.some(([value]) => (value as { data?: unknown })?.data === trendingData),
    ).toBe(false)
    expect(
      JSON.parse(writes.at(-1)!).map(({ queryKey }: { queryKey: unknown }) => queryKey),
    ).toEqual([recents, trending])

    write = waitForWrite()
    clearPersistedQueries(recents)
    await write
    expect(JSON.parse(writes.at(-1)!)).toMatchObject([{ queryKey: trending, data: trendingData }])
  } finally {
    watched.mockRestore()
    queryClient.clear()
  }
})
