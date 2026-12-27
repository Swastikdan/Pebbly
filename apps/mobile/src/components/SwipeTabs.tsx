import {
  AnimationCurve,
  type Animator,
  GestureRecognizerState,
  PanGestureRecognizer,
  useRootContext,
  View,
  type ViewRef,
} from 'nitro-ui-renderer'
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react'
import { Pressable } from '@/components/Pressable'
import { MotionAllowed } from '@/components/Shimmer'
import { Text } from '@/components/Text'
import { triggerHaptic } from '@/haptics'
import { useColors } from '@/theme'

export type SwipeTabOption<T extends string> = {
  value: T
  label: string
}

export type TabSwipeController<T extends string> = {
  tabsRef: React.RefObject<readonly T[]>
  valueRef: React.RefObject<T>
  onChangeRef: React.RefObject<(next: T) => void>
  enabledRef: React.RefObject<boolean>
  suppressUntilRef: React.RefObject<number>
}

function shouldBeginTabSwipe<T extends string>(
  controller: Pick<
    TabSwipeController<T>,
    'tabsRef' | 'valueRef' | 'enabledRef' | 'suppressUntilRef'
  >,
  recognizer: PanGestureRecognizer,
  view: Parameters<NonNullable<PanGestureRecognizer['gestureRecognizerShouldBegin']>>[1],
): boolean {
  if (!controller.enabledRef.current || Date.now() < controller.suppressUntilRef.current)
    return false
  const list = controller.tabsRef.current
  if (list.length < 2) return false
  const index = list.indexOf(controller.valueRef.current)
  if (index < 0) return false
  const translation = recognizer.translation(view)
  const velocity = recognizer.velocity(view)
  const absTx = Math.abs(translation.x)
  const absTy = Math.abs(translation.y)
  const hasTranslation = absTx > 0 || absTy > 0
  const dominantX = hasTranslation ? absTx : Math.abs(velocity.x)
  const dominantY = hasTranslation ? absTy : Math.abs(velocity.y)
  if (dominantX <= dominantY * 1.15) return false
  const direction = translation.x !== 0 ? translation.x : velocity.x
  if (direction === 0) return false
  return direction < 0 ? index < list.length - 1 : index > 0
}

function resolveTabSwipeTarget<T extends string>(
  controller: Pick<
    TabSwipeController<T>,
    'tabsRef' | 'valueRef' | 'enabledRef' | 'suppressUntilRef'
  >,
  recognizer: PanGestureRecognizer,
  view: Parameters<NonNullable<PanGestureRecognizer['onPan']>>[1],
): T | undefined {
  if (!controller.enabledRef.current || Date.now() < controller.suppressUntilRef.current)
    return undefined
  const { x, y } = recognizer.translation(view)
  const velocity = recognizer.velocity(view)
  const absX = Math.abs(x)
  const absY = Math.abs(y)
  const absVx = Math.abs(velocity.x)
  if ((absX < 34 && absVx < 300) || (absX < absY * 0.85 && absVx < 360)) return undefined
  const list = controller.tabsRef.current
  const index = list.indexOf(controller.valueRef.current)
  if (index < 0) return undefined
  const direction = x !== 0 ? x : velocity.x
  const step = direction < 0 ? 1 : -1
  return list[index + step]
}

/**
 * Horizontal pan gesture recognizer for switching between peer tabs, with live
 * finger tracking on `contentRef` and directional transition animations.
 */
export function useTabSwipe<T extends string>({
  tabs,
  value,
  onChange,
  enabled = true,
  animate = true,
}: {
  tabs: readonly T[]
  value: T
  onChange: (next: T) => void
  enabled?: boolean
  animate?: boolean
}) {
  const tabsRef = useRef(tabs)
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const enabledRef = useRef(enabled)
  const animateRef = useRef(animate)
  const suppressUntilRef = useRef(0)
  const stepRef = useRef(0)
  const lastStepRef = useRef(0)
  const contentRef = useRef<ViewRef>(null)
  const animatorRef = useRef<Animator | null>(null)
  const prevValueRef = useRef(value)
  const dragOffsetRef = useRef(0)

  tabsRef.current = tabs
  valueRef.current = value
  onChangeRef.current = onChange
  enabledRef.current = enabled
  animateRef.current = animate

  const suppressSwipe = useCallback(() => {
    suppressUntilRef.current = Date.now() + 400
  }, [])

  if (prevValueRef.current !== value) {
    const prevIndex = tabs.indexOf(prevValueRef.current)
    const nextIndex = tabs.indexOf(value)
    if (prevIndex >= 0 && nextIndex >= 0 && prevIndex !== nextIndex) {
      const direction = nextIndex > prevIndex ? 1 : -1
      stepRef.current = direction
      lastStepRef.current = direction
    }
    prevValueRef.current = value
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: A tab value change triggers the pending swipe transition.
  useLayoutEffect(() => {
    const step = stepRef.current
    stepRef.current = 0
    dragOffsetRef.current = 0
    if (!animate) return
    const node = contentRef.current
    if (!node || step === 0) return

    animatorRef.current?.stopAnimation(true)
    animatorRef.current = null
    node.setTranslation(step * 24, 0, 0)
    node.opacity = 0.35
    const animator = node.animate(0.18, AnimationCurve.EaseOut, () => {
      node.setTranslation(0, 0, 0)
      node.opacity = 1
    })
    animatorRef.current = animator
    animator.startAnimation()
  }, [animate, value])

  const gestures = useMemo(() => {
    const pan = new PanGestureRecognizer()
    const settleBack = () => {
      const node = contentRef.current
      if (!node || Math.abs(dragOffsetRef.current) < 0.5) {
        dragOffsetRef.current = 0
        return
      }
      dragOffsetRef.current = 0
      animatorRef.current?.stopAnimation(true)
      const animator = node.animateSpring(0.24, 0.84, () => {
        node.setTranslation(0, 0, 0)
      })
      animatorRef.current = animator
      animator.startAnimation()
    }

    pan.gestureRecognizerShouldBegin = (recognizer, view) =>
      shouldBeginTabSwipe({ tabsRef, valueRef, enabledRef, suppressUntilRef }, recognizer, view)

    pan.onPan = (recognizer, view) => {
      const state = recognizer.state
      if (state === GestureRecognizerState.Began) {
        animatorRef.current?.stopAnimation(true)
        animatorRef.current = null
        dragOffsetRef.current = 0
        return
      }
      if (state === GestureRecognizerState.Changed) {
        if (!enabledRef.current || !animateRef.current) return
        const node = contentRef.current
        if (!node) return
        const { x } = recognizer.translation(view)
        const offset = Math.max(-52, Math.min(52, x * 0.28))
        dragOffsetRef.current = offset
        node.setTranslation(offset, 0, 0)
        return
      }
      if (state !== GestureRecognizerState.Ended) {
        settleBack()
        return
      }
      const next = resolveTabSwipeTarget(
        { tabsRef, valueRef, enabledRef, suppressUntilRef },
        recognizer,
        view,
      )
      if (next !== undefined) {
        dragOffsetRef.current = 0
        onChangeRef.current(next)
      } else {
        settleBack()
      }
    }

    return [pan]
  }, [])

  useEffect(
    () => () => {
      for (const gesture of gestures) gesture.dispose()
      animatorRef.current?.stopAnimation(true)
      animatorRef.current = null
    },
    [gestures],
  )

  return { gestures, contentRef, suppressSwipe, lastDirection: lastStepRef.current }
}

/** Shared state for scoped tab-swipe regions that exclude upper hero/header areas. */
export function useTabSwipeController<T extends string>({
  tabs,
  value,
  onChange,
  enabled = true,
}: {
  tabs: readonly T[]
  value: T
  onChange: (next: T) => void
  enabled?: boolean
}) {
  const tabsRef = useRef(tabs)
  const valueRef = useRef(value)
  const onChangeRef = useRef(onChange)
  const enabledRef = useRef(enabled)
  const suppressUntilRef = useRef(0)
  const prevValueRef = useRef(value)
  const lastStepRef = useRef(0)

  tabsRef.current = tabs
  valueRef.current = value
  onChangeRef.current = onChange
  enabledRef.current = enabled

  if (prevValueRef.current !== value) {
    const prevIndex = tabs.indexOf(prevValueRef.current)
    const nextIndex = tabs.indexOf(value)
    if (prevIndex >= 0 && nextIndex >= 0 && prevIndex !== nextIndex) {
      lastStepRef.current = nextIndex > prevIndex ? 1 : -1
    }
    prevValueRef.current = value
  }

  const suppressSwipe = useCallback(() => {
    suppressUntilRef.current = Date.now() + 400
  }, [])

  const controller = useMemo<TabSwipeController<T>>(
    () => ({ tabsRef, valueRef, onChangeRef, enabledRef, suppressUntilRef }),
    [],
  )

  return { controller, suppressSwipe, lastDirection: lastStepRef.current }
}

/** Attaches a horizontal tab-swipe recognizer to a single region or list cell. */
export function TabSwipeArea<T extends string>({
  controller,
  children,
}: {
  controller: TabSwipeController<T>
  children: ReactNode
}) {
  const gestures = useMemo(() => {
    const pan = new PanGestureRecognizer()
    pan.gestureRecognizerShouldBegin = (recognizer, view) =>
      shouldBeginTabSwipe(controller, recognizer, view)
    pan.onPan = (recognizer, view) => {
      if (recognizer.state !== GestureRecognizerState.Ended) return
      const next = resolveTabSwipeTarget(controller, recognizer, view)
      if (next !== undefined) controller.onChangeRef.current(next)
    }
    return [pan]
  }, [controller])

  useEffect(
    () => () => {
      for (const gesture of gestures) gesture.dispose()
    },
    [gestures],
  )

  return <View gestureRecognizers={gestures}>{children}</View>
}

const pillHeight = 40
const inset = 4

/** Unified real tab strip with a smooth sliding pill and synchronized label crossfade. */
export function SwipeTabBar<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly SwipeTabOption<T>[]
  value: T
  onChange: (next: T) => void
}) {
  const colors = useColors()
  const controller = useRootContext()
  const trackRef = useRef<ViewRef>(null)
  const motionAllowed = useContext(MotionAllowed)
  const leftRef = useRef<ViewRef>(null)
  const centerRef = useRef<ViewRef>(null)
  const rightRef = useRef<ViewRef>(null)
  const slotRefs = useRef<(ViewRef | null)[]>([])
  const activeLabelRefs = useRef<(ViewRef | null)[]>([])
  const animatorRef = useRef<Animator | null>(null)
  const previous = useRef<{ index: number; labels: string } | null>(null)
  const labels = options.map((option) => option.label).join('\n')
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  )
  const count = Math.max(1, options.length)
  const compact = count >= 5

  useLayoutEffect(() => {
    const left = leftRef.current
    const center = centerRef.current
    const right = rightRef.current
    const track = trackRef.current
    if (!left || !center || !right || !track) return

    let live = true
    let raf: number | null = null
    const syncLabels = () => {
      for (let index = 0; index < count; index += 1) {
        const label = activeLabelRefs.current[index]
        if (label) label.opacity = index === activeIndex ? 1 : 0
      }
    }
    const place = (animateMove: boolean, attempt = 0) => {
      if (!live) return
      const slot = slotRefs.current[activeIndex]?.getFrame()
      if (!slot || slot.width <= 0 || track.getFrame().width <= 0) {
        if (attempt < 8) raf = requestAnimationFrame(() => place(animateMove, attempt + 1))
        return
      }

      // Keep both caps circular. Only the rectangle between their centers stretches.
      const position = (x: number, span: number) => {
        left.setTranslation(x, 0, 0)
        right.setTranslation(x + span, 0, 0)
        center.setTranslation(x + span / 2, 0, 0)
        center.setScale(span / pillHeight, 1, 1)
      }
      const settle = () => {
        position(slot.x, Math.max(0, slot.width - pillHeight))
        syncLabels()
      }
      const animate =
        animateMove &&
        motionAllowed &&
        previous.current?.labels === labels &&
        previous.current.index !== activeIndex
      previous.current = { index: activeIndex, labels }
      const startX = animate ? left.getFrameInWindow().x : undefined
      const endX = animate ? right.getFrameInWindow().x : undefined
      animatorRef.current?.stopAnimation(true)
      animatorRef.current = null
      if (startX !== undefined && endX !== undefined) {
        position(startX - track.getFrameInWindow().x, Math.max(0, endX - startX))
        const animator = left.animate(0.2, AnimationCurve.EaseOut, settle)
        animatorRef.current = animator
        animator.startAnimation()
      } else {
        settle()
        left.opacity = center.opacity = right.opacity = 1
      }
    }

    place(true)
    const subscription = controller.addOnSizeChangedListener(() => {
      if (raf !== null) cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => place(false))
    })
    return () => {
      live = false
      if (raf !== null) cancelAnimationFrame(raf)
      subscription.remove()
    }
  }, [activeIndex, count, controller, labels, motionAllowed])

  useEffect(() => () => animatorRef.current?.stopAnimation(true), [])

  const fontSize = compact ? 11.5 : count >= 3 ? 12 : 12.5
  const tabPadX = compact ? 4 : 6

  return (
    <View
      layout={{
        width: '100%',
        maxWidth: 400,
        alignSelf: 'center',
        height: pillHeight + 2 * inset,
        flexDirection: 'row',
        paddingHorizontal: inset,
      }}
      style={{ background: colors.elevated, cornerRadius: pillHeight / 2 + inset }}
    >
      <View ref={trackRef} layout={{ flex: 1, flexDirection: 'row', alignItems: 'stretch' }}>
        {Object.entries({ leftRef, centerRef, rightRef }).map(([key, ref]) => (
          <View
            key={key}
            ref={ref}
            isUserInteractionEnabled={false}
            layout={{
              position: 'absolute',
              left: 0,
              top: inset,
              height: pillHeight,
              width: pillHeight,
            }}
            style={{
              background: colors.brand,
              cornerRadius: ref === centerRef ? 0 : pillHeight / 2,
              opacity: 0,
            }}
          />
        ))}
        {options.map((option, index) => {
          const active = option.value === value
          return (
            <View
              key={option.value}
              ref={(node: ViewRef | null) => {
                slotRefs.current[index] = node
              }}
              layout={{
                flexGrow: 1,
                flexShrink: 1,
                minWidth: pillHeight,
                justifyContent: 'center',
              }}
            >
              <Pressable
                onPress={() => {
                  if (active) return
                  triggerHaptic('selection')
                  onChange(option.value)
                }}
                pressScale={0.96}
                pressOpacity={1}
                enforceMinSize={false}
                layout={{
                  flex: 1,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: tabPadX,
                }}
              >
                <View layout={{ alignItems: 'center', justifyContent: 'center' }}>
                  <Text
                    weight="bold"
                    fontSize={fontSize}
                    lineHeight={16}
                    textAlign="center"
                    color={colors.muted}
                    numberOfLines={1}
                  >
                    {option.label}
                  </Text>
                  <View
                    ref={(node: ViewRef | null) => {
                      activeLabelRefs.current[index] = node
                    }}
                    isUserInteractionEnabled={false}
                    layout={{
                      position: 'absolute',
                      top: 0,
                      right: 0,
                      bottom: 0,
                      left: 0,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    style={{ opacity: 0 }}
                  >
                    <Text
                      weight="bold"
                      fontSize={fontSize}
                      lineHeight={16}
                      textAlign="center"
                      color={colors.onBrand}
                      numberOfLines={1}
                    >
                      {option.label}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </View>
          )
        })}
      </View>
    </View>
  )
}

/** Subtle directional fade/slide for list-backed tab panels on tab switch. */
export function TabContentTransition({
  tabKey,
  direction,
  children,
}: {
  tabKey: string
  direction: number
  children: ReactNode
}) {
  const ref = useRef<ViewRef>(null)
  const animRef = useRef<Animator | null>(null)
  const mountedKeyRef = useRef<string | null>(null)

  useLayoutEffect(() => {
    const node = ref.current
    if (!node) return
    if (mountedKeyRef.current === null) {
      mountedKeyRef.current = tabKey
      return
    }
    if (mountedKeyRef.current === tabKey) return
    mountedKeyRef.current = tabKey

    animRef.current?.stopAnimation(true)
    const offset = direction === 0 ? 0 : direction * 16
    node.setTranslation(offset, 0, 0)
    node.opacity = 0.25
    const animator = node.animate(0.18, AnimationCurve.EaseOut, () => {
      node.setTranslation(0, 0, 0)
      node.opacity = 1
    })
    animRef.current = animator
    animator.startAnimation()
  }, [tabKey, direction])

  useEffect(
    () => () => {
      animRef.current?.stopAnimation(true)
      animRef.current = null
    },
    [],
  )

  return <View ref={ref}>{children}</View>
}
