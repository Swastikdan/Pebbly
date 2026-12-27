import starIcon from '@/assets/icons/star.svg'
import checkIcon from '@/assets/icons/check.svg'
import clockIcon from '@/assets/icons/clock.svg'
import closeIcon from '@/assets/icons/close.svg'
import eyeIcon from '@/assets/icons/eye.svg'
import moodLikedIcon from '@/assets/icons/mood-liked.svg'
import moodLovedIcon from '@/assets/icons/mood-loved.svg'
import moodMixedIcon from '@/assets/icons/mood-mixed.svg'
import moodNoneIcon from '@/assets/icons/mood-none.svg'
import moodNotForMeIcon from '@/assets/icons/mood-not-for-me.svg'

export type WatchStatus = 'watch-later' | 'watching' | 'done' | 'dropped'

export type WatchStatusOption = {
  value: WatchStatus
  label: string
  icon: typeof checkIcon
  seriesOnly?: boolean
}

// Mirrors the statuses Pebbly stores for a watch item.
export const watchStatusOptions: WatchStatusOption[] = [
  { value: 'watch-later', label: 'Watch Later', icon: clockIcon },
  { value: 'watching', label: 'Watching', icon: eyeIcon },
  { value: 'done', label: 'Watched', icon: checkIcon },
  { value: 'dropped', label: 'Dropped', icon: closeIcon },
]

export type WatchMood = 'loved' | 'liked' | 'mixed' | 'not-for-me' | 'recommended'

export type WatchMoodOption = {
  value: WatchMood
  label: string
  icon: typeof checkIcon
}

// Mirrors the reaction values Pebbly stores for a watch item.
export const watchMoodOptions: WatchMoodOption[] = [
  { value: 'loved', label: 'Loved', icon: moodLovedIcon },
  { value: 'liked', label: 'Liked', icon: moodLikedIcon },
  { value: 'mixed', label: 'Mixed', icon: moodMixedIcon },
  { value: 'recommended', label: 'Recommended', icon: starIcon },
  { value: 'not-for-me', label: 'Not for me', icon: moodNotForMeIcon },
]

export { moodNoneIcon as noMoodIcon }

export function isWatchStatus(value: unknown): value is WatchStatus {
  return value === 'watch-later' || value === 'watching' || value === 'done' || value === 'dropped'
}

export function isWatchMood(value: unknown): value is WatchMood {
  return (
    value === 'loved' ||
    value === 'liked' ||
    value === 'mixed' ||
    value === 'not-for-me' ||
    value === 'recommended'
  )
}

export function watchStatusOption(status: WatchStatus): WatchStatusOption {
  return watchStatusOptions.find((option) => option.value === status) ?? watchStatusOptions[0]!
}

export function watchMoodOption(mood: WatchMood): WatchMoodOption {
  return watchMoodOptions.find((option) => option.value === mood) ?? watchMoodOptions[0]!
}
