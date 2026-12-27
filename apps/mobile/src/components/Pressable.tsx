import { useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import {
  AnimationCurve,
  GestureRecognizerState,
  LongPressGestureRecognizer,
  View,
  type Animator,
  type ViewProps,
} from 'nitro-ui-renderer'
import { MotionAllowed } from '@/components/Shimmer'
import { triggerHaptic, type HapticStyle } from '@/haptics'

const MIN_TOUCH_TARGET = 48

type PressableProps = Omit<ViewProps, 'children' | 'gestureRecognizers'> & {
  children?: ReactNode
  onPress?: () => void
  onPressIn?: () => void
  onLongPress?: () => void
  haptic?: HapticStyle
  longHaptic?: HapticStyle
  disabled?: boolean
  pressScale?: number
  pressOpacity?: number
  allowableMovement?: number
  enforceMinSize?: boolean
}

type FrameLike = { x: number; y: number; width: number; height: number }

function frameCenter(frame: FrameLike) {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 }
}

export function Pressable({
  children,
  onPress,
  onPressIn,
  onLongPress,
  haptic,
  longHaptic,
  disabled = false,
  pressScale = 0.97,
  pressOpacity = 0.85,
  allowableMovement = 8,
  enforceMinSize = true,
  style,
  layout,
  ...props
}: PressableProps) {
  const motionAllowed = useContext(MotionAllowed)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const animatorRef = useRef<Animator | null>(null)
  const longFired = useRef(false)
  const startCenter = useRef<{ x: number; y: number } | null>(null)
  const restOpacity = style?.opacity ?? 1
  const stateRef = useRef({
    onPress,
    onPressIn,
    onLongPress,
    haptic,
    longHaptic,
    pressScale: motionAllowed ? pressScale : 1,
    pressOpacity,
    restOpacity,
  })
  stateRef.current = {
    onPress,
    onPressIn,
    onLongPress,
    haptic,
    longHaptic,
    pressScale: motionAllowed ? pressScale : 1,
    pressOpacity,
    restOpacity,
  }

  const recognizer = useMemo(() => {
    const gesture = new LongPressGestureRecognizer()
    gesture.minimumPressDuration = 0
    gesture.allowableMovement = allowableMovement
    gesture.onLongPress = ({ state }, view) => {
      if (disabled) return
      const current = stateRef.current
      if (state === GestureRecognizerState.Began) {
        startCenter.current = frameCenter(view.getFrameInWindow())
        current.onPressIn?.()
        longFired.current = false
        animatorRef.current?.stopAnimation(true)
        const shrink = view.animate(0.09, AnimationCurve.EaseOut, () => {
          view.setScale(current.pressScale, current.pressScale, current.pressScale)
          view.opacity = current.restOpacity * current.pressOpacity
        })
        animatorRef.current = shrink
        shrink.startAnimation()
        if (current.onLongPress) {
          timer.current = setTimeout(() => {
            longFired.current = true
            triggerHaptic(stateRef.current.longHaptic ?? 'longPress')
            stateRef.current.onLongPress?.()
          }, 520)
        }
        return
      }
      if (state !== GestureRecognizerState.Ended && state !== GestureRecognizerState.Cancelled)
        return
      if (timer.current) {
        clearTimeout(timer.current)
        timer.current = null
      }
      animatorRef.current?.stopAnimation(true)
      const restore = view.animateSpring(0.32, 0.64, () => {
        view.setScale(1, 1, 1)
        view.opacity = current.restOpacity
      })
      animatorRef.current = restore
      restore.startAnimation()
      const endCenter = frameCenter(view.getFrameInWindow())
      const shifted =
        startCenter.current !== null &&
        Math.hypot(endCenter.x - startCenter.current.x, endCenter.y - startCenter.current.y) > 4
      startCenter.current = null
      if (state === GestureRecognizerState.Ended && !longFired.current && !shifted) {
        if (current.haptic && current.onPress) triggerHaptic(current.haptic)
        current.onPress?.()
        if (!current.haptic && current.onPress) triggerHaptic('tap')
      }
      longFired.current = false
    }
    return gesture
  }, [allowableMovement, disabled])

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      recognizer.dispose()
    }
  }, [recognizer])

  // An action like Scan library disables itself on release. Replacing its
  // recognizer must not freeze the spring halfway back to the resting style.
  useEffect(() => {
    return () => {
      animatorRef.current?.stopAnimation(true)
      animatorRef.current = null
    }
  }, [])

  return (
    <View
      {...props}
      layout={
        enforceMinSize
          ? {
              ...layout,
              minWidth:
                typeof layout?.minWidth === 'number'
                  ? Math.max(MIN_TOUCH_TARGET, layout.minWidth)
                  : (layout?.minWidth ?? MIN_TOUCH_TARGET),
              minHeight:
                typeof layout?.minHeight === 'number'
                  ? Math.max(MIN_TOUCH_TARGET, layout.minHeight)
                  : (layout?.minHeight ?? MIN_TOUCH_TARGET),
            }
          : layout
      }
      style={style}
      gestureRecognizers={disabled ? undefined : [recognizer]}
    >
      {children}
    </View>
  )
}
