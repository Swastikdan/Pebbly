import { episodesFor, type Title } from '@/data/catalog'

export function playbackSource(
  title: Title | undefined,
  season?: number,
  episode?: number,
): string | undefined {
  if (title?.source !== 'local') return undefined
  if (title.kind === 'series') {
    const targetSeason = season ?? title.seasons?.[0]?.number ?? 1
    const list = episodesFor(title, targetSeason)
    const match = episode != null ? list.find((entry) => entry.episode === episode) : list[0]
    if (episode != null || match?.filePath) return match?.filePath
    const firstSeason = title.seasons?.[0]?.number
    const fallback = firstSeason != null ? episodesFor(title, firstSeason)[0] : undefined
    return fallback?.filePath ?? title.filePath
  }
  return title.filePath
}
