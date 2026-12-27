import { afterEach, expect, mock, test } from 'bun:test'

mock.module('nitro-ui-core', () => ({ Platform: { OS: 'android' } }))

const { PEBBLY_URL, queuePebblyEdit, pebblyPlaybackStatus, pollPebblyLink, startPebblyLink } =
  await import('@/pebbly')
const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test('startPebblyLink honors server expiresAt and expiresIn', async () => {
  const expectedExpiry = Date.now() + 120_000
  globalThis.fetch = mock(async () =>
    Response.json({
      deviceCode: 'dev_12345678901234567890',
      userCode: 'ABCD-EFGH',
      verificationUrl: `${PEBBLY_URL}/connect-flux`,
      expiresAt: expectedExpiry,
      interval: 3,
    }),
  ) as unknown as typeof fetch

  const challenge = await startPebblyLink(PEBBLY_URL)
  expect(challenge.expiresAt).toBe(expectedExpiry)
  expect(challenge.interval).toBe(3)
})

test('pollPebblyLink treats expired status and 404/410 responses as expired_token', async () => {
  const responses = [
    Response.json({ status: 'expired', error: 'Code expired.' }),
    Response.json({ error: 'Gone' }, { status: 410 }),
    new Response(null, { status: 404 }),
    Response.json({ error: 'waiting' }, { status: 428 }),
    Response.json({ status: 'approved', token: 'flux_secret_token' }),
  ]
  globalThis.fetch = mock(async () => responses.shift()!) as unknown as typeof fetch

  expect(await pollPebblyLink(PEBBLY_URL, 'code1')).toEqual({
    status: 'expired_token',
    error: 'Code expired.',
  })
  expect(await pollPebblyLink(PEBBLY_URL, 'code2')).toEqual({
    status: 'expired_token',
    error: 'Gone',
  })
  expect(await pollPebblyLink(PEBBLY_URL, 'code3')).toEqual({
    status: 'expired_token',
    error: 'The linking code expired. Request a new code.',
  })
  expect(await pollPebblyLink(PEBBLY_URL, 'code4')).toEqual({
    status: 'authorization_pending',
  })
  expect(await pollPebblyLink(PEBBLY_URL, 'code5')).toEqual({
    status: 'approved',
    token: 'flux_secret_token',
  })
})

test('playback enrolls new titles and respects removals and unchanged status', () => {
  expect(pebblyPlaybackStatus(undefined, false, false)).toBeNull()
  expect(pebblyPlaybackStatus(undefined, true, false)).toBe('watching')
  expect(pebblyPlaybackStatus(undefined, false, true)).toBe('done')
  const watching = { inWatchlist: true, progressStatus: 'watching' } as const
  expect(pebblyPlaybackStatus(watching, true, false)).toBeNull()
  expect(pebblyPlaybackStatus(watching, true, true)).toBe('done')
  expect(pebblyPlaybackStatus({ ...watching, inWatchlist: false }, true, true)).toBeNull()
})

test('queued status and playback edits preserve reaction edits by media identity', () => {
  const movie = { mediaType: 'movie' as const, tmdbId: 42, inWatchlist: true }
  const tv = { ...movie, mediaType: 'tv' as const }
  for (const reaction of ['liked', null]) {
    const queued = queuePebblyEdit([tv, { ...movie, reaction }], {
      ...movie,
      progressStatus: 'done',
    })
    expect(queued).toEqual([tv, { ...movie, progressStatus: 'done', reaction }])
    expect(queuePebblyEdit(queued, { ...movie, inWatchlist: false })).toEqual([
      tv,
      { ...movie, inWatchlist: false },
    ])
  }
})

test('episode batches preserve newer changes during a pending request and isolate seasons', async () => {
  const { mergeEpisodeMarks, episodeBatch } = await import('@/pebbly')
  const one = { tmdbId: 10, season: 1, episode: 1, isWatched: true }
  const queue = [one, { ...one, episode: 2 }, { ...one, season: 2 }, { ...one, tmdbId: 11 }]
  const batch = episodeBatch(queue)!
  expect(batch.data.episodes).toEqual([1, 2])
  const newer = { ...one, isWatched: false }
  const pending = mergeEpisodeMarks(queue, [newer]).filter((mark) => !batch.marks.includes(mark))
  expect(pending).toEqual([newer, queue[2], queue[3]])
  expect(episodeBatch(pending)?.data.isWatched).toBe(false)
})
test('a downloaded season alone cannot complete a multi-season show', async () => {
  const { seriesComplete } = await import('@/pebbly')
  const seasons = [
    { number: 1, episodes: 1 },
    { number: 2, episodes: 1 },
  ]
  expect(seriesComplete(seasons, [{ season: 1, episode: 1 }], (season) => season === 1)).toBe(false)
  expect(seriesComplete(seasons, [], () => true)).toBe(true)
  expect(seriesComplete(undefined, [], () => true)).toBe(false)
})
test('watchlist transfers round trip watched episodes without internal identifiers', async () => {
  const { exportWatchlist, planWatchlistImport } = await import('@/watchlist-transfer')
  const item = {
    tmdbId: 1,
    mediaType: 'tv' as const,
    inWatchlist: true,
    title: 'Sample',
    reaction: 'recommended',
    rating: 7,
    releaseDate: '2025-01-02',
    image: null,
    overview: null,
    progressStatus: 'watching' as const,
    progress: 30,
    updatedAt: 123,
    userId: 'secret',
  }
  const json = exportWatchlist(
    [item, { ...item, inWatchlist: false }],
    [
      { tmdbId: 1, season: 2, episode: 4, isWatched: true },
      { tmdbId: 1, season: 1, episode: 1, isWatched: false },
    ],
  )
  expect(json.includes('secret')).toBe(false)
  const plan = planWatchlistImport(json)
  expect(plan.count).toBe(1)
  expect(plan.batches[0]?.items[0]?.reaction).toBe('recommended')
  expect(plan.batches[0]?.watchedEpisodes).toEqual([{ tmdbId: 1, season: 2, episode: 4 }])
  expect(() => planWatchlistImport('[null,{}]')).toThrow()
})
test('device actions send the bearer token only in the header and surface server denials', async () => {
  const { pebblyAction } = await import('@/pebbly')
  const connection = { url: PEBBLY_URL, token: 'flux_tracking_test' }
  globalThis.fetch = mock(async (url: string, init: RequestInit) => {
    expect(url).toBe(PEBBLY_URL + '/api/flux/actions')
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Bearer ' + connection.token,
    )
    expect(JSON.parse(String(init.body))).toEqual({ action: 'getPreferences', data: {} })
    return Response.json({ error: 'Access denied.' }, { status: 403 })
  }) as unknown as typeof fetch
  await expect(pebblyAction(connection, 'getPreferences')).rejects.toThrow('Access denied.')
})
