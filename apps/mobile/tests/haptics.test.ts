import { beforeEach, expect, mock, test } from 'bun:test'

const haptic = mock((_style: string) => {})
mock.module('@/local-library', () => ({ nativeLibrary: () => ({ haptic }) }))
const { configureHaptics, triggerHaptic } = await import('@/haptics')

beforeEach(() => {
  haptic.mockClear()
  configureHaptics(true, 'standard', 'standard')
})

test('standard settings preserve existing feedback and silent taps', () => {
  triggerHaptic('tap')
  triggerHaptic('selection')
  triggerHaptic('error')
  expect(haptic.mock.calls).toEqual([['selection'], ['error']])
})

test('disabling haptics silences taps, holds and notifications', () => {
  configureHaptics(false, 'strong', 'more')
  triggerHaptic('tap')
  triggerHaptic('longPress')
  triggerHaptic('success')
  expect(haptic).not.toHaveBeenCalled()
})

test('reduced frequency skips ordinary taps and strength changes the platform effect', () => {
  configureHaptics(true, 'light', 'less')
  triggerHaptic('selection')
  triggerHaptic('light')
  triggerHaptic('toggleOn')
  configureHaptics(true, 'strong', 'standard')
  triggerHaptic('light')
  triggerHaptic('error')
  expect(haptic.mock.calls).toEqual([['selection'], ['longPress'], ['error']])
})

test('extra taps do not double a control’s own feedback', () => {
  const now = mock(() => 10000)
  const original = Date.now
  Date.now = now
  try {
    configureHaptics(true, 'standard', 'more')
    triggerHaptic('toggleOff')
    triggerHaptic('tap')
    now.mockReturnValue(10100)
    triggerHaptic('tap')
    expect(haptic.mock.calls).toEqual([['toggleOff'], ['light']])
  } finally {
    Date.now = original
  }
})
