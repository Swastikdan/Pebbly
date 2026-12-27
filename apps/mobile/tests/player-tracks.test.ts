import { expect, test } from 'bun:test'
import {
  matchSavedTrack,
  normalizeSubtitleSize,
  normalizeSubtitleStyle,
  playerTracks,
  preferredTrack,
  rememberTrack,
  seasonTrackKey,
  type SeasonTrackChoice,
} from '@/player-tracks'

test('language metadata wins over duplicate publisher labels in both menus', () => {
  const track = (language: string) => ({ label: 'MoviesMod.org', language, selected: false })
  const { audio, text } = playerTracks(JSON.stringify({
    audio: [track('ben'), track('eng')],
    text: [track('en-US'), track('bn_BD')],
  }))
  expect(audio.map((t) => t.label)).toEqual(['Bengali', 'English'])
  expect(text.map((t) => t.label)).toEqual(['English', 'Bengali'])
  expect(preferredTrack(audio, 'English')).toBe(1)
  expect(preferredTrack(text, 'English')).toBe(0)
  expect(preferredTrack(text, 'Bengali')).toBe(1)
  expect(preferredTrack(text, 'File default')).toBeUndefined()
  expect(preferredTrack(text, 'English', false)).toBe(-1)
  expect(preferredTrack(audio, 'Hindi')).toBeUndefined()
})

test('unknown languages use numbered fallbacks and identifiable titles still work', () => {
  const text = ['MoviesMod.org', 'film.en.sdh.srt', 'English', 'English', 'Bengali'].map(
    (label) => ({ label, language: 'und', selected: false }),
  )
  const tracks = playerTracks(JSON.stringify({ text })).text
  expect(tracks.map((t) => t.label)).toEqual([
    'Subtitle 1', 'English (SDH)', 'English · 3', 'English · 4', 'Bengali',
  ])
  expect(preferredTrack(tracks, 'English')).toBe(1)
})

test('season choices override global defaults, preserve duplicate subtitle position, and update independently', () => {
  expect(seasonTrackKey('show-1', 1)).toBe('show-1:s1')
  const ep1 = playerTracks(JSON.stringify({
    audio: [
      { label: 'Track 1', language: 'eng', selected: true },
      { label: 'Track 2', language: 'ben', selected: false },
    ],
    text: [
      { label: 'Sub 1', language: 'eng', selected: false },
      { label: 'Sub 2', language: 'eng', selected: false },
      { label: 'Sub 3', language: 'ben', selected: false },
    ],
  }))
  const season: SeasonTrackChoice = {
    audio: rememberTrack(ep1.audio, 1),
    text: rememberTrack(ep1.text, 1),
  }
  const ep2 = playerTracks(JSON.stringify({
    audio: [
      { label: 'A', language: 'eng', selected: true },
      { label: 'B', language: 'ben', selected: false },
    ],
    text: [
      { label: 'S0', language: 'hin', selected: false },
      { label: 'S1', language: 'eng', selected: false },
      { label: 'S2', language: 'eng', selected: false },
    ],
  }))
  expect(matchSavedTrack(ep2.audio, season.audio!)).toBe(1)
  expect(matchSavedTrack(ep2.text, season.text!)).toBe(2)

  // Updating audio midway keeps the saved subtitle track.
  const updated: SeasonTrackChoice = {
    ...season,
    audio: rememberTrack(ep2.audio, 0),
  }
  expect(matchSavedTrack(ep2.audio, updated.audio!)).toBe(0)
  expect(matchSavedTrack(ep2.text, updated.text!)).toBe(2)

  // Turning subtitles off persists across episodes.
  expect(matchSavedTrack(ep2.text, rememberTrack(ep2.text, -1)!)).toBe(-1)
})

test('saved unlabeled tracks match by position and subtitle variants fall back by language', () => {
  const unlabeled = playerTracks(JSON.stringify({
    text: [
      { label: 'MoviesMod.org', language: 'und', selected: false },
      { label: 'MoviesMod.org', language: 'und', selected: false },
    ],
  })).text
  const second = rememberTrack(unlabeled, 1)!
  expect(matchSavedTrack(unlabeled, second)).toBe(1)
  expect(matchSavedTrack(unlabeled.slice(0, 1), second)).toBeUndefined()

  const sdh = playerTracks(JSON.stringify({
    text: [
      { label: 'en', language: 'eng', selected: false },
      { label: 'en.sdh', language: 'eng', selected: false },
    ],
  })).text
  const savedSdh = rememberTrack(sdh, 1)!
  expect(matchSavedTrack(sdh, savedSdh)).toBe(1)
  const plainOnly = playerTracks(JSON.stringify({
    text: [{ label: 'en', language: 'eng', selected: false }],
  })).text
  expect(matchSavedTrack(plainOnly, savedSdh)).toBe(0)
})

test('subtitle style and size normalization fall back to device defaults', () => {
  expect(normalizeSubtitleStyle('default')).toBe('default')
  expect(normalizeSubtitleStyle('black-transparent')).toBe('black-transparent')
  expect(normalizeSubtitleStyle('unknown')).toBe('default')
  expect(normalizeSubtitleSize(150)).toBe(150)
  expect(normalizeSubtitleSize(50)).toBe(75)
  expect(normalizeSubtitleSize(300)).toBe(225)
  expect(normalizeSubtitleSize('big')).toBe(100)
})

test('primary and secondary subtitles can each be off or active independently', () => {
  for (const primary of [-1, 0]) {
    for (const secondaryIndex of [-1, 1]) {
      const text = ['eng', 'fra'].map((language, index) => ({
        language,
        selected: index === primary,
      }))
      const tracks = playerTracks(JSON.stringify({ text, secondaryIndex }))
      expect(tracks.text.findIndex((track) => track.selected)).toBe(primary)
      expect(tracks.secondary.findIndex((track) => track.selected)).toBe(secondaryIndex)
      const saved = rememberTrack(tracks.secondary, secondaryIndex)!
      expect(matchSavedTrack([...tracks.secondary].reverse(), saved)).toBe(
        secondaryIndex < 0 ? -1 : 0,
      )
    }
  }
})
