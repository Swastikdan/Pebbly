import type { EpisodeMark, PebblyItem } from '@/pebbly'

// Explicit fields keep credentials, local file paths and server row IDs out of exports.
export function exportWatchlist(items: PebblyItem[], episodes: EpisodeMark[]) {
  const watched = new Map<number, Record<string, true>>()
  for (const ep of episodes) {
    if (!ep.isWatched) continue
    const entries = watched.get(ep.tmdbId) ?? {}
    entries[ep.season + ':' + ep.episode] = true
    watched.set(ep.tmdbId, entries)
  }
  return JSON.stringify(
    items
      .filter((item) => item.inWatchlist)
      .map((item) => ({
        tmdbId: item.tmdbId,
        mediaType: item.mediaType,
        title: item.title || item.mediaType + ' #' + item.tmdbId,
        image: item.image,
        rating: item.rating,
        release_date: item.releaseDate,
        overview: item.overview,
        progressStatus: item.progressStatus,
        reaction: item.reaction,
        progress: item.progress,
        watchedEpisodes: item.mediaType === 'tv' ? watched.get(item.tmdbId) : undefined,
      })),
  )
}
export function planWatchlistImport(json: string) {
  const entries: unknown = JSON.parse(json)
  if (!Array.isArray(entries)) throw new Error('Choose a Pebbly watchlist JSON array.')
  const text = (v: unknown) => (typeof v === 'string' ? v : undefined)
  const valid = entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return []
    const tmdbId = Number(entry.tmdbId ?? entry.external_id ?? entry.id)
    const mediaType = entry.mediaType ?? entry.type ?? entry.media_type
    const title = text(entry.title ?? entry.name)?.trim()
    if (
      !Number.isSafeInteger(tmdbId) ||
      tmdbId < 1 ||
      !title ||
      (mediaType !== 'tv' && mediaType !== 'movie')
    )
      return []
    const rating = entry.rating ?? entry.vote_average
    const item = {
      tmdbId,
      mediaType,
      title,
      progressStatus: text(entry.progressStatus ?? entry.status),
      reaction: text(entry.reaction),
      rating: typeof rating === 'number' ? Math.min(10, Math.max(0, rating)) : undefined,
      progress:
        typeof entry.progress === 'number' ? Math.min(100, Math.max(0, entry.progress)) : undefined,
      image: text(entry.image ?? entry.poster_path),
      release_date: text(entry.release_date ?? entry.releaseDate ?? entry.first_air_date),
      overview: text(entry.overview),
      inWatchlist: entry.inWatchlist !== false,
    }
    const episodes =
      mediaType === 'tv'
        ? Object.entries(entry.watchedEpisodes ?? {}).flatMap(([key, value]) => {
            if (!value || !/^\d{1,5}:\d{1,5}$/.test(key)) return []
            const [season, episode] = key.split(':').map(Number)
            return [{ tmdbId, season, episode }]
          })
        : []
    if (episodes.length > 50000) throw new Error('Too many episodes for ' + title)
    return [{ item, episodes }]
  })
  if (!valid.length) throw new Error('No valid titles found in this file.')
  const batches: {
    items: (typeof valid)[number]['item'][]
    watchedEpisodes: (typeof valid)[number]['episodes']
  }[] = []
  for (const { item, episodes } of valid) {
    let batch = batches.at(-1)
    if (
      !batch ||
      batch.items.length >= 100 ||
      batch.watchedEpisodes.length + episodes.length > 50000
    ) {
      batch = { items: [], watchedEpisodes: [] }
      batches.push(batch)
    }
    batch.items.push(item)
    batch.watchedEpisodes.push(...episodes)
  }
  return { count: valid.length, skipped: entries.length - valid.length, batches }
}
