import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  TapGestureRecognizer,
  View,
  ViewControllerContext,
  type Animator,
  type ViewRef,
} from 'nitro-ui-renderer'
import {
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from 'react'
import { triggerHaptic } from '@/haptics'
import { timeLabel } from '@/theme'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'

const TAP_SEGMENTS = 48
const CANCEL_SEEK_SECONDS = 1.5

export type PlayerTimelineHandle = {
  syncPosition: (position: number, duration?: number) => void
}

export type ScrubState = {
  time: number
  fraction: number
  cancelling: boolean
  trackWidth: number
}

export const PlayerTimeline = forwardRef<
  PlayerTimelineHandle,
  {
    positionRef: MutableRefObject<number>
    duration: number
    initialPosition: number
    bottom: number
    onSeek: (seconds: number) => void
    onScrubState?: (state: ScrubState | null) => void
    onTouch?: () => void
  }
>(function PlayerTimeline(
  { positionRef, duration, initialPosition, bottom, onSeek, onScrubState, onTouch },
  ref,
) {
  const controller = useContext(ViewControllerContext)
  const trackRef = useRef<ViewRef>(null)
  const fillRef = useRef<ViewRef>(null)
  const thumbRef = useRef<ViewRef>(null)
  const trackAnimRef = useRef<Animator | null>(null)
  const thumbAnimRef = useRef<Animator | null>(null)
  const widthRef = useRef(0)
  const durationRef = useRef(duration)
  durationRef.current = duration
  const onSeekRef = useRef(onSeek)
  onSeekRef.current = onSeek
  const onScrubStateRef = useRef(onScrubState)
  onScrubStateRef.current = onScrubState
  const onTouchRef = useRef(onTouch)
  onTouchRef.current = onTouch

  const scrubbingRef = useRef(false)
  const startFractionRef = useRef(0)
  const dragFractionRef = useRef(0)
  const cancelEligibleRef = useRef(false)
  const prevCancellingRef = useRef(false)
  const lastPanAtRef = useRef(0)

  const initialPosSec = Math.max(0, Math.floor(initialPosition))
  const initialRemSec = Math.max(0, Math.floor(duration - initialPosition))
  const shownPosRef = useRef(initialPosSec)
  const shownRemRef = useRef(initialRemSec)
  const [labels, setLabels] = useState({ pos: initialPosSec, rem: initialRemSec })
  const [showRemaining, setShowRemaining] = useState(false)

  const setEmphasis = useCallback((active: boolean) => {
    const track = trackRef.current
    const thumb = thumbRef.current
    trackAnimRef.current?.stopAnimation(true)
    thumbAnimRef.current?.stopAnimation(true)
    if (track) {
      const anim = track.animate(0.14, AnimationCurve.EaseOut, () => {
        track.setScale(1, active ? 1.5 : 1, 1)
      })
      trackAnimRef.current = anim
      anim.startAnimation()
    }
    if (thumb) {
      const anim = thumb.animate(0.14, AnimationCurve.EaseOut, () => {
        thumb.setScale(active ? 1.33 : 1, active ? 1.33 : 1, 1)
      })
      thumbAnimRef.current = anim
      anim.startAnimation()
    }
  }, [])

  const applyVisuals = useCallback((fraction: number, total: number) => {
    const clamped = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0
    const width = (widthRef.current ||= trackRef.current?.getFrame().width ?? 0)
    if (width > 0) {
      if (fillRef.current) {
        fillRef.current.opacity = 1
        fillRef.current.setTranslation((clamped - 1) * width, 0, 0)
      }
      if (thumbRef.current) {
        thumbRef.current.opacity = 1
        thumbRef.current.setTranslation(clamped * width, 0, 0)
      }
    }
    const safeTotal = Number.isFinite(total) && total > 0 ? total : 0
    const posSec = Math.max(0, Math.floor(clamped * safeTotal))
    const remSec = Math.max(0, Math.floor(safeTotal - clamped * safeTotal))
    if (posSec !== shownPosRef.current || remSec !== shownRemRef.current) {
      shownPosRef.current = posSec
      shownRemRef.current = remSec
      setLabels({ pos: posSec, rem: remSec })
    }
  }, [])

  useImperativeHandle(
    ref,
    () => ({
      syncPosition(position: number, nextDuration?: number) {
        const total =
          nextDuration !== undefined && nextDuration > 0 ? nextDuration : durationRef.current
        if (scrubbingRef.current) return
        const fraction = total > 0 ? position / total : 0
        applyVisuals(fraction, total)
      },
    }),
    [applyVisuals],
  )

  useLayoutEffect(() => {
    const sync = () => {
      const total = durationRef.current
      const current = scrubbingRef.current ? dragFractionRef.current * total : positionRef.current
      applyVisuals(total > 0 ? current / total : 0, total)
    }
    sync()
    const frame = requestAnimationFrame(sync)
    return () => cancelAnimationFrame(frame)
  }, [applyVisuals, duration, positionRef])

  useEffect(() => {
    if (!controller) return
    let frame: number | undefined
    const sub = controller.addOnSizeChangedListener(() => {
      widthRef.current = 0
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        frame = undefined
        const total = durationRef.current
        const current = scrubbingRef.current ? dragFractionRef.current * total : positionRef.current
        applyVisuals(total > 0 ? current / total : 0, total)
      })
    })
    return () => {
      sub.remove()
      if (frame !== undefined) cancelAnimationFrame(frame)
    }
  }, [controller, applyVisuals, positionRef])

  // Nitro tap events lack an x coordinate. Keep the hit regions adjacent,
  // without allocating button animations or overlapping minimum widths.
  const taps = useMemo(
    () =>
      Array.from({ length: TAP_SEGMENTS }, (_, index) => {
        const tap = new TapGestureRecognizer()
        tap.onTap = () => {
          if (scrubbingRef.current || Date.now() - lastPanAtRef.current < 250) return
          onTouchRef.current?.()
          const total = durationRef.current
          if (total > 0) onSeekRef.current(((index + 0.5) / TAP_SEGMENTS) * total)
        }
        return tap
      }),
    [],
  )

  const pan = useMemo(() => {
    const recognizer = new PanGestureRecognizer()
    recognizer.minimumNumberOfTouches = 1
    recognizer.maximumNumberOfTouches = 1
    recognizer.gestureRecognizerShouldBegin = (gesture, view) => {
      const velocity = gesture.velocity(view)
      return Math.abs(velocity.x) >= Math.abs(velocity.y) * 0.65
    }
    recognizer.onPan = (gesture, view) => {
      const state = gesture.state
      const total = durationRef.current
      if (state === GestureRecognizerState.Began) {
        onTouchRef.current?.()
        triggerHaptic('selection')
        const measured = trackRef.current?.getFrame().width ?? 0
        if (measured > 0) widthRef.current = measured
        scrubbingRef.current = true
        cancelEligibleRef.current = false
        prevCancellingRef.current = false
        const current = total > 0 ? Math.max(0, Math.min(1, positionRef.current / total)) : 0
        startFractionRef.current = current
        dragFractionRef.current = current
        setEmphasis(true)
        onScrubStateRef.current?.({
          time: current * total,
          fraction: current,
          cancelling: false,
          trackWidth: widthRef.current,
        })
        return
      }
      if (state === GestureRecognizerState.Changed) {
        const width = (widthRef.current ||= trackRef.current?.getFrame().width ?? 0)
        if (width <= 0) return
        const { x } = gesture.translation(view)
        const next = Math.max(0, Math.min(1, startFractionRef.current + x / width))
        dragFractionRef.current = next
        const time = next * total
        const startTime = startFractionRef.current * total
        if (!cancelEligibleRef.current && Math.abs(time - startTime) > CANCEL_SEEK_SECONDS) {
          cancelEligibleRef.current = true
        }
        const cancelling =
          cancelEligibleRef.current && Math.abs(time - startTime) <= CANCEL_SEEK_SECONDS
        if (cancelling !== prevCancellingRef.current) {
          prevCancellingRef.current = cancelling
          triggerHaptic('selection')
        }
        applyVisuals(next, total)
        onScrubStateRef.current?.({
          time,
          fraction: next,
          cancelling,
          trackWidth: width,
        })
        return
      }
      if (state === GestureRecognizerState.Ended) {
        scrubbingRef.current = false
        lastPanAtRef.current = Date.now()
        setEmphasis(false)
        const targetTime = dragFractionRef.current * total
        const startTime = startFractionRef.current * total
        const cancelled =
          cancelEligibleRef.current && Math.abs(targetTime - startTime) <= CANCEL_SEEK_SECONDS
        cancelEligibleRef.current = false
        onScrubStateRef.current?.(null)
        if (cancelled) {
          onSeekRef.current(startTime)
          applyVisuals(total > 0 ? positionRef.current / total : 0, total)
          onTouchRef.current?.()
        } else if (total > 0) {
          onSeekRef.current(targetTime)
        }
        return
      }
      if (state === GestureRecognizerState.Cancelled || state === GestureRecognizerState.Failed) {
        if (!scrubbingRef.current) return
        scrubbingRef.current = false
        cancelEligibleRef.current = false
        lastPanAtRef.current = Date.now()
        setEmphasis(false)
        onScrubStateRef.current?.(null)
        onSeekRef.current(startFractionRef.current * total)
        applyVisuals(total > 0 ? positionRef.current / total : 0, total)
      }
    }
    return [recognizer]
  }, [applyVisuals, positionRef, setEmphasis])

  useEffect(
    () => () => {
      trackAnimRef.current?.stopAnimation(true)
      thumbAnimRef.current?.stopAnimation(true)
      for (const recognizer of pan) recognizer.dispose()
    },
    [pan],
  )

  useEffect(
    () => () => {
      for (const tap of taps) tap.dispose()
    },
    [taps],
  )

  const totalSec = Math.max(0, Math.floor(duration))

  return (
    <View
      layout={{
        position: 'absolute',
        left: 24,
        right: 24,
        bottom,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <Text weight="medium" fontSize={12} color="rgba(255,255,255,0.85)" layout={{ width: 52 }}>
        {timeLabel(labels.pos)}
      </Text>
      <View layout={{ flex: 1, height: 48, justifyContent: 'center' }} gestureRecognizers={pan}>
        <View
          ref={trackRef}
          layout={{ height: 4, width: '100%', overflow: 'hidden' }}
          style={{ background: 'rgba(255,255,255,0.22)', cornerRadius: 999 }}
        >
          <View
            ref={fillRef}
            layout={{ height: 4, width: '100%' }}
            style={{ background: '#FFFFFF', cornerRadius: 999, opacity: 0 }}
          />
        </View>
        <View
          ref={thumbRef}
          layout={{ position: 'absolute', top: 15, left: 0, width: 18, height: 18, marginLeft: -9 }}
          style={{ background: '#FFFFFF', cornerRadius: 999, opacity: 0 }}
        />
        {taps.map((tap, index) => (
          <View
            key={index}
            gestureRecognizers={[tap]}
            layout={{
              position: 'absolute',
              left: `${(index / TAP_SEGMENTS) * 100}%`,
              width: `${100 / TAP_SEGMENTS}%`,
              height: 48,
              top: 0,
            }}
          />
        ))}
      </View>
      <Pressable
        onPress={() => {
          onTouchRef.current?.()
          setShowRemaining((current) => !current)
        }}
        layout={{ minWidth: 52, height: 40, justifyContent: 'center', alignItems: 'flex-end' }}
      >
        <Text weight="medium" fontSize={12} color="rgba(255,255,255,0.85)">
          {showRemaining ? `-${timeLabel(labels.rem)}` : timeLabel(totalSec)}
        </Text>
      </Pressable>
    </View>
  )
})
