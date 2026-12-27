const languages = {
  English: 'en eng',
  Spanish: 'es spa',
  French: 'fr fra fre',
  German: 'de deu ger',
  Italian: 'it ita',
  Portuguese: 'pt por',
  Hindi: 'hi hin',
  Bengali: 'bn ben bangla বাংলা',
  Japanese: 'ja jpn',
  Korean: 'ko kor',
  Chinese: 'zh zho chi cmn',
  Arabic: 'ar ara',
  Russian: 'ru rus',
}

const names = new Map<string, string>()
for (const [name, codes] of Object.entries(languages)) {
  for (const key of [name.toLowerCase(), ...codes.split(' ')]) names.set(key, name)
}

type RawTrack = { label?: string; language?: string; languageName?: string; selected: boolean }
type Track = { label: string; language: string; selected: boolean }

function describeTracks(tracks: RawTrack[], kind: string): Track[] {
  const resolved = tracks.map(({ language, languageName, label, selected }, index) => {
    const code = language?.trim().toLowerCase().split(/[-_]/)[0] ?? ''
    // Container titles can be identical release-site names on every stream.
    const tag = names.get(code) || languageName
    const tokens = label?.toLowerCase().split(/[\s.[\]()_-]+/) ?? []
    const fallback = tokens.map((token) => names.get(token)).find(Boolean)
    const name = tag || fallback || ''
    const flags = tokens.filter((token) => ['forced', 'sdh', 'cc', 'commentary'].includes(token))
    const suffix = flags.length ? ` (${flags.join(', ').toUpperCase()})` : ''
    return { language: name, selected, label: name ? name + suffix : `${kind} ${index + 1}` }
  })
  const labels = resolved.map((track) => track.label)
  return resolved.map((track, i) =>
    labels.indexOf(track.label) === labels.lastIndexOf(track.label)
      ? track
      : { ...track, label: `${track.label} · ${i + 1}` },
  )
}

export function playerTracks(json: string) {
  const raw: { audio?: RawTrack[]; text?: RawTrack[]; secondaryIndex?: number } = JSON.parse(json)
  const text = describeTracks(raw.text ?? [], 'Subtitle')
  return {
    audio: describeTracks(raw.audio ?? [], 'Audio'),
    text,
    secondary: text.map((track, index) => ({ ...track, selected: raw.secondaryIndex === index })),
  }
}

export function preferredTrack(tracks: Track[], preference: string, enabled = true) {
  if (!enabled) return -1
  if (preference === 'File default') return undefined
  const index = tracks.findIndex((track) => track.language === preference)
  return index < 0 ? undefined : index
}

export type SavedTrack =
  | { off: true }
  | {
      language: string
      label: string
      occurrence: number
      index?: number
    }

export type SeasonTrackChoice = {
  audio?: SavedTrack
  text?: SavedTrack
  secondary?: SavedTrack
}

export function seasonTrackKey(titleId: string, season: number) {
  return `${titleId}:s${season}`
}

function baseTrackLabel(label: string) {
  return label.replace(/ · \d+$/, '')
}

function isUnlabeled(track: Track) {
  return !track.language && /^(Audio|Subtitle) \d+$/.test(track.label)
}

export function rememberTrack(tracks: Track[], index: number): SavedTrack | undefined {
  if (index < 0) return { off: true }
  const selected = tracks[index]
  if (!selected) return undefined
  if (isUnlabeled(selected)) {
    return { language: '', label: '', occurrence: index, index }
  }
  const label = baseTrackLabel(selected.label)
  const occurrence = tracks
    .slice(0, index)
    .filter((track) => baseTrackLabel(track.label) === label).length
  return { language: selected.language, label, occurrence, index }
}

export function matchSavedTrack(tracks: Track[], saved: SavedTrack): number | undefined {
  if ('off' in saved) return -1
  if (!saved.label && !saved.language) {
    const fallbackIndex = saved.index ?? saved.occurrence
    return fallbackIndex >= 0 && fallbackIndex < tracks.length ? fallbackIndex : undefined
  }
  if (saved.label) {
    const exact = tracks
      .map((track, idx) => ({ idx, label: baseTrackLabel(track.label) }))
      .filter((entry) => entry.label === saved.label)
    if (exact.length > 0) {
      return (exact[saved.occurrence] ?? exact[0])?.idx
    }
  }
  if (saved.language) {
    const sameLang = tracks
      .map((track, idx) => ({ idx, language: track.language }))
      .filter((entry) => entry.language === saved.language)
    if (sameLang.length > 0) {
      return (sameLang[saved.occurrence] ?? sameLang[0])?.idx
    }
  }
  return undefined
}

export const SUBTITLE_STYLES = [
  {
    id: 'default',
    label: 'Default',
    color: '#FFFFFF',
    background: 'rgba(0, 0, 0, 0.72)',
    border: 'rgba(255, 255, 255, 0.25)',
  },
  {
    id: 'white-transparent',
    label: 'White',
    color: '#FFFFFF',
    background: 'transparent',
    border: 'rgba(255, 255, 255, 0.45)',
  },
  {
    id: 'black-transparent',
    label: 'Black',
    color: '#000000',
    background: 'transparent',
    border: 'rgba(255, 255, 255, 0.65)',
  },
  {
    id: 'white-box',
    label: 'Boxed',
    color: '#FFFFFF',
    background: 'rgba(0, 0, 0, 0.8)',
    border: 'transparent',
  },
  {
    id: 'black-white',
    label: 'Light',
    color: '#000000',
    background: 'rgba(255, 255, 255, 0.9)',
    border: 'transparent',
  },
  {
    id: 'yellow-transparent',
    label: 'Yellow',
    color: '#FFD54F',
    background: 'transparent',
    border: 'rgba(255, 213, 79, 0.5)',
  },
] as const

export type SubtitleStylePreset = (typeof SUBTITLE_STYLES)[number]['id']

export const SUBTITLE_SIZES = [80, 100, 125, 150, 175, 200] as const

export function normalizeSubtitleStyle(value: unknown): SubtitleStylePreset {
  return SUBTITLE_STYLES.some((item) => item.id === value)
    ? (value as SubtitleStylePreset)
    : 'default'
}

export function normalizeSubtitleSize(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(75, Math.min(225, Math.round(value)))
    : 100
}
