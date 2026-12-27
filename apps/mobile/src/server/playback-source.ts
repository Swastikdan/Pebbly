type DirectSource = { kind: 'local' | 'original' | 'prepared'; url: string }
type LiveSource = { kind: 'live'; url: string; quality?: string }

export type PlaybackSource = (DirectSource | LiveSource) & {
  headers: Record<string, string>
  startAt: number
}

export function mobileFallbackQuality(qualities: readonly string[]) {
  return ['720', '480', '360'].find((quality) => qualities.includes(quality))
}

export function playbackRequest(source: PlaybackSource) {
  if (source.kind === 'local' && !/^(?:file:\/|content:\/\/|\/(?!\/))/i.test(source.url)) {
    throw new Error('Expected a device file.')
  }
  if (source.kind !== 'live') return { url: source.url, startAt: source.startAt }
  const params = [
    source.quality && `quality=${source.quality}`,
    source.startAt > 0 && `start=${source.startAt.toFixed(3)}`,
  ].filter(Boolean)
  return { url: params.length ? `${source.url}?${params.join('&')}` : source.url, startAt: 0 }
}

export function playbackClock(
  source: PlaybackSource,
  position: number,
  nativeDuration: number,
  fullDuration: number,
) {
  if (source.kind !== 'live') return { position, duration: nativeDuration || fullDuration }
  return {
    position:
      fullDuration > 0
        ? Math.min(fullDuration, source.startAt + position)
        : source.startAt + position,
    duration: fullDuration,
  }
}
