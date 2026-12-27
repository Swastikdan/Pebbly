import { nativeLibrary } from '@/local-library'

export type HapticStyle =
  | 'selection'
  | 'light'
  | 'medium'
  | 'longPress'
  | 'toggleOn'
  | 'toggleOff'
  | 'success'
  | 'error'

export type HapticStrength = 'light' | 'standard' | 'strong'
export type HapticFrequency = 'less' | 'standard' | 'more'

let enabled = true
let strength: HapticStrength = 'standard'
let frequency: HapticFrequency = 'standard'
let lastFeedback = 0

export function configureHaptics(on: boolean, level: HapticStrength, rate: HapticFrequency) {
  enabled = on
  strength = level
  frequency = rate
}

/** Use platform effects so Android still honors the device's touch feedback settings. */
export function triggerHaptic(style: HapticStyle | 'tap' = 'light') {
  if (!enabled) return
  if (frequency === 'less' && (style === 'selection' || style === 'light')) return
  // Extra taps run after onPress. Don't duplicate a toggle or selection it just fired.
  if (style === 'tap' && (frequency !== 'more' || Date.now() - lastFeedback < 60)) return
  const effect = style === 'tap' ? 'light' : style
  try {
    lastFeedback = Date.now()
    if (strength === 'light') nativeLibrary().haptic('selection')
    else if (strength === 'strong' && effect !== 'success' && effect !== 'error') {
      nativeLibrary().haptic('longPress')
    } else nativeLibrary().haptic(effect)
  } catch {
    // Graceful no-op when native feedback is unavailable.
  }
}
