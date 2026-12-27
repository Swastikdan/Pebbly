import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  View,
  type Animator,
  type ViewRef,
} from 'nitro-ui-renderer'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { triggerHaptic } from '@/haptics'
import { useColors, shadows } from '@/theme'

const TRIGGER_PULL = 68
const MAX_PULL = 112
const MIN_REFRESH_MS = 480
const MAX_REFRESH_MS = 8_000

const SPOKES = Array.from({ length: 12 }, (_, index) => ({
  angle: index * 30,
  opacity: 0.18 + (0.82 * index) / 11,
}))

/** iOS-style 12-spoke radial activity spinner. */
export function FluxSpinner({
  active = true,
  size = 24,
  color,
  rotorRef: externalRotorRef,
}: {
  active?: boolean
  size?: number
  color?: string
  rotorRef?: React.RefObject<ViewRef | null>
}) {
  const colors = useColors()
  const internalRotorRef = useRef<ViewRef>(null)
  const rotorRef = externalRotorRef ?? internalRotorRef

  useEffect(() => {
    if (!active) {
      rotorRef.current?.setRotation(0)
      return
    }

    let angle = 0
    rotorRef.current?.setRotation(0)
    const timer = setInterval(() => {
      angle = (angle + 30) % 360
      rotorRef.current?.setRotation(angle)
    }, 65)

    return () => {
      clearInterval(timer)
    }
  }, [active, rotorRef])

  const spokeColor = color ?? colors.ink
  const spokeWidth = Math.max(2, Math.round(size * 0.095))
  const spokeHeight = Math.max(5, Math.round(size * 0.28))
  const spokeLeft = (size - spokeWidth) / 2

  return (
    <View ref={rotorRef} isUserInteractionEnabled={false} layout={{ width: size, height: size }}>
      {SPOKES.map((spoke) => (
        <View
          key={spoke.angle}
          layout={{ position: 'absolute', top: 0, bottom: 0, left: spokeLeft, width: spokeWidth }}
          style={{ rotate: spoke.angle }}
        >
          <View
            layout={{ width: spokeWidth, height: spokeHeight }}
            style={{ background: spokeColor, cornerRadius: 999, opacity: spoke.opacity }}
          />
        </View>
      ))}
    </View>
  )
}

/**
 * Scroll-down-to-reload wrapper with rubber-band resistance and a custom
 * frosted Flux reloading capsule. Works over both ScrollView and List.
 */
export function PullToRefresh({
  onRefresh,
  refreshing = false,
  enabled = true,
  indicatorTop = 10,
  capsuleColor,
  capsuleBorder,
  stickyBackdrop,
  heroArtRef,
  children,
}: {
  onRefresh: () => void | Promise<unknown>
  refreshing?: boolean
  enabled?: boolean
  indicatorTop?: number
  capsuleColor?: string
  capsuleBorder?: string
  stickyBackdrop?: ReactNode
  heroArtRef?: React.RefObject<ViewRef | null>
  children: ReactNode
}) {
  const colors = useColors()
  const [pending, setPending] = useState(false)
  const activeRefreshing = refreshing || pending
  const activeRefreshingRef = useRef(activeRefreshing)
  activeRefreshingRef.current = activeRefreshing
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh
  const indicatorTopRef = useRef(indicatorTop)
  indicatorTopRef.current = indicatorTop
  const hasStickyBackdropRef = useRef(Boolean(stickyBackdrop))
  hasStickyBackdropRef.current = Boolean(stickyBackdrop)
  const heroArtRefHolder = useRef(heroArtRef)
  heroArtRefHolder.current = heroArtRef

  const contentRef = useRef<ViewRef>(null)
  const backdropRef = useRef<ViewRef>(null)
  const pillRef = useRef<ViewRef>(null)
  const rotorRef = useRef<ViewRef>(null)
  const contentAnimRef = useRef<Animator | null>(null)
  const pillAnimRef = useRef<Animator | null>(null)
  const crossedThresholdRef = useRef(false)
  const draggingRef = useRef(false)
  const refreshingLockRef = useRef(false)
  const minTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const stickyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const mountedRef = useRef(false)
  const liveRef = useRef(true)

  const clearHideTimer = () => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }

  const settleHidden = (top: number) => {
    clearHideTimer()
    const content = contentRef.current
    const pill = pillRef.current
    if (content) content.setTranslation(0, 0, 0)
    if (pill) {
      pill.setTranslation(0, top - 16, 0)
      pill.setScale(0.84, 0.84, 1)
      pill.opacity = 0
    }
    rotorRef.current?.setRotation(0)
  }

  const scheduleSettleHidden = (top: number, delayMs = 220) => {
    clearHideTimer()
    hideTimerRef.current = setTimeout(() => {
      hideTimerRef.current = null
      if (liveRef.current && !draggingRef.current && !activeRefreshingRef.current) {
        settleHidden(top)
      }
    }, delayMs)
  }
  const scheduleSettleHiddenRef = useRef(scheduleSettleHidden)
  scheduleSettleHiddenRef.current = scheduleSettleHidden
  const clearHideTimerRef = useRef(clearHideTimer)
  clearHideTimerRef.current = clearHideTimer

  const setStickyActive = (active: boolean) => {
    if (stickyResetTimerRef.current) {
      clearTimeout(stickyResetTimerRef.current)
      stickyResetTimerRef.current = null
    }
    const backdrop = backdropRef.current
    if (backdrop) backdrop.opacity = active ? 1 : 0
    const heroArt = heroArtRefHolder.current?.current
    if (heroArt) heroArt.opacity = active ? 0 : 1
  }
  const setStickyActiveRef = useRef(setStickyActive)
  setStickyActiveRef.current = setStickyActive

  const scheduleStickyRelease = (delayMs = 300) => {
    if (stickyResetTimerRef.current) clearTimeout(stickyResetTimerRef.current)
    stickyResetTimerRef.current = setTimeout(() => {
      stickyResetTimerRef.current = null
      if (liveRef.current && !draggingRef.current) {
        setStickyActiveRef.current(false)
      }
    }, delayMs)
  }
  const scheduleStickyReleaseRef = useRef(scheduleStickyRelease)
  scheduleStickyReleaseRef.current = scheduleStickyRelease

  useEffect(() => {
    liveRef.current = true
    return () => {
      liveRef.current = false
      if (minTimerRef.current) clearTimeout(minTimerRef.current)
      if (maxTimerRef.current) clearTimeout(maxTimerRef.current)
      clearHideTimerRef.current()
      if (stickyResetTimerRef.current) clearTimeout(stickyResetTimerRef.current)
      contentAnimRef.current?.stopAnimation(true)
      pillAnimRef.current?.stopAnimation(true)
    }
  }, [])

  useEffect(() => {
    if (!stickyBackdrop) {
      setStickyActiveRef.current(false)
    }
  }, [stickyBackdrop])

  useLayoutEffect(() => {
    const content = contentRef.current
    const pill = pillRef.current
    const top = indicatorTopRef.current
    if (!mountedRef.current) {
      mountedRef.current = true
      if (!activeRefreshing) {
        settleHidden(top)
        return
      }
    }
    if (activeRefreshing) {
      clearHideTimer()
      draggingRef.current = false
      crossedThresholdRef.current = false
      if (content) {
        contentAnimRef.current?.stopAnimation(true)
        const anim = content.animateSpring(0.28, 0.84, () => {
          content.setTranslation(0, 0, 0)
        })
        contentAnimRef.current = anim
        anim.startAnimation()
      }
      if (pill) {
        pillAnimRef.current?.stopAnimation(true)
        const anim = pill.animateSpring(0.26, 0.84, () => {
          pill.setTranslation(0, top, 0)
          pill.setScale(1, 1, 1)
          pill.opacity = 1
        })
        pillAnimRef.current = anim
        anim.startAnimation()
      }
    } else {
      draggingRef.current = false
      crossedThresholdRef.current = false
      if (content) {
        contentAnimRef.current?.stopAnimation(true)
        const anim = content.animateSpring(0.28, 0.84, () => {
          content.setTranslation(0, 0, 0)
        })
        contentAnimRef.current = anim
        anim.startAnimation()
      }
      if (pill) {
        pillAnimRef.current?.stopAnimation(true)
        const anim = pill.animate(0.18, AnimationCurve.EaseOut, () => {
          pill.setTranslation(0, top - 16, 0)
          pill.setScale(0.84, 0.84, 1)
          pill.opacity = 0
        })
        pillAnimRef.current = anim
        anim.startAnimation()
      }
      scheduleSettleHidden(top, 220)
    }
  }, [activeRefreshing, indicatorTop])

  const triggerRefresh = () => {
    if (refreshingLockRef.current) return
    refreshingLockRef.current = true
    setPending(true)
    const startedAt = Date.now()
    let settled = false
    const clearTimers = () => {
      if (minTimerRef.current) {
        clearTimeout(minTimerRef.current)
        minTimerRef.current = null
      }
      if (maxTimerRef.current) {
        clearTimeout(maxTimerRef.current)
        maxTimerRef.current = null
      }
    }
    const finish = () => {
      refreshingLockRef.current = false
      if (liveRef.current) setPending(false)
    }
    const done = () => {
      if (settled || !liveRef.current) return
      settled = true
      if (maxTimerRef.current) {
        clearTimeout(maxTimerRef.current)
        maxTimerRef.current = null
      }
      const elapsed = Date.now() - startedAt
      const remaining = Math.max(0, MIN_REFRESH_MS - elapsed)
      if (remaining === 0) {
        finish()
      } else {
        if (minTimerRef.current) clearTimeout(minTimerRef.current)
        minTimerRef.current = setTimeout(() => {
          minTimerRef.current = null
          finish()
        }, remaining)
      }
    }
    clearTimers()
    maxTimerRef.current = setTimeout(done, MAX_REFRESH_MS)
    try {
      const result = onRefreshRef.current()
      Promise.resolve(result).then(done, done)
    } catch {
      done()
    }
  }
  const triggerRefreshRef = useRef(triggerRefresh)
  triggerRefreshRef.current = triggerRefresh

  const gestures = useMemo(() => {
    const pan = new PanGestureRecognizer()

    const resetFromCancel = () => {
      draggingRef.current = false
      crossedThresholdRef.current = false
      const content = contentRef.current
      const pill = pillRef.current
      const top = indicatorTopRef.current
      if (content) {
        contentAnimRef.current?.stopAnimation(true)
        const anim = content.animateSpring(0.28, 0.84, () => {
          content.setTranslation(0, 0, 0)
        })
        contentAnimRef.current = anim
        anim.startAnimation()
      }
      if (hasStickyBackdropRef.current) {
        scheduleStickyReleaseRef.current(300)
      }
      if (pill && !activeRefreshingRef.current && !refreshingLockRef.current) {
        pillAnimRef.current?.stopAnimation(true)
        const anim = pill.animate(0.16, AnimationCurve.EaseOut, () => {
          pill.setTranslation(0, top - 16, 0)
          pill.setScale(0.84, 0.84, 1)
          pill.opacity = 0
        })
        pillAnimRef.current = anim
        anim.startAnimation()
        scheduleSettleHiddenRef.current(top, 200)
      }
    }

    pan.gestureRecognizerShouldBegin = (recognizer, view) => {
      if (!enabledRef.current || activeRefreshingRef.current || refreshingLockRef.current)
        return false
      const translation = recognizer.translation(view)
      const velocity = recognizer.velocity(view)
      const hasTranslation = translation.x !== 0 || translation.y !== 0
      const dy = hasTranslation ? translation.y : velocity.y
      const dx = hasTranslation ? translation.x : velocity.x
      return dy > 0 && dy > Math.abs(dx) * 1.15
    }

    pan.onPan = (recognizer, view) => {
      const state = recognizer.state
      const top = indicatorTopRef.current
      if (state === GestureRecognizerState.Began) {
        clearHideTimerRef.current()
        draggingRef.current = true
        crossedThresholdRef.current = false
        contentAnimRef.current?.stopAnimation(true)
        contentAnimRef.current = null
        pillAnimRef.current?.stopAnimation(true)
        pillAnimRef.current = null
        if (hasStickyBackdropRef.current) setStickyActiveRef.current(true)
        return
      }
      if (state === GestureRecognizerState.Changed) {
        if (!draggingRef.current || !enabledRef.current) return
        const { y } = recognizer.translation(view)
        const pull = Math.max(0, Math.min(MAX_PULL, y * 0.52))
        const progress = Math.min(1, pull / TRIGGER_PULL)
        const ready = pull >= TRIGGER_PULL
        if (ready && !crossedThresholdRef.current) {
          crossedThresholdRef.current = true
          triggerHaptic('selection')
        } else if (!ready && crossedThresholdRef.current) {
          crossedThresholdRef.current = false
        }

        if (hasStickyBackdropRef.current) {
          setStickyActiveRef.current(pull > 0)
        }
        contentRef.current?.setTranslation(0, pull, 0)
        const pill = pillRef.current
        if (pill) {
          const pillY = top - 14 + pull * 0.42
          const scale = ready ? 1.04 : 0.84 + 0.16 * progress
          pill.setTranslation(0, pillY, 0)
          pill.setScale(scale, scale, 1)
          pill.opacity = Math.min(1, progress * 1.25)
        }
        rotorRef.current?.setRotation(progress * 210)
        return
      }
      if (state === GestureRecognizerState.Ended) {
        const { y } = recognizer.translation(view)
        const pull = Math.max(0, Math.min(MAX_PULL, y * 0.52))
        draggingRef.current = false
        crossedThresholdRef.current = false
        if (
          pull >= TRIGGER_PULL &&
          enabledRef.current &&
          !activeRefreshingRef.current &&
          !refreshingLockRef.current
        ) {
          triggerHaptic('light')
          if (hasStickyBackdropRef.current) scheduleStickyReleaseRef.current(300)
          triggerRefreshRef.current()
        } else {
          resetFromCancel()
        }
        return
      }
      resetFromCancel()
    }

    return [pan]
  }, [])

  useEffect(() => {
    if (enabled) return
    draggingRef.current = false
    crossedThresholdRef.current = false
    const content = contentRef.current
    const pill = pillRef.current
    const top = indicatorTopRef.current
    if (content) {
      contentAnimRef.current?.stopAnimation(true)
      const anim = content.animateSpring(0.28, 0.84, () => {
        content.setTranslation(0, 0, 0)
      })
      contentAnimRef.current = anim
      anim.startAnimation()
    }
    if (hasStickyBackdropRef.current) scheduleStickyReleaseRef.current(300)
    if (pill && !activeRefreshingRef.current && !refreshingLockRef.current) {
      pillAnimRef.current?.stopAnimation(true)
      const anim = pill.animate(0.16, AnimationCurve.EaseOut, () => {
        pill.setTranslation(0, top - 16, 0)
        pill.setScale(0.84, 0.84, 1)
        pill.opacity = 0
      })
      pillAnimRef.current = anim
      anim.startAnimation()
      scheduleSettleHiddenRef.current(top, 200)
    }
  }, [enabled])

  useEffect(
    () => () => {
      for (const gesture of gestures) gesture.dispose()
    },
    [gestures],
  )

  return (
    <View
      layout={{ flex: 1, overflow: 'hidden' }}
      gestureRecognizers={enabled ? gestures : undefined}
    >
      {stickyBackdrop ? (
        <View
          ref={backdropRef}
          isUserInteractionEnabled={false}
          layout={{ position: 'absolute', top: 0, left: 0, right: 0 }}
          style={{ opacity: 0 }}
        >
          {stickyBackdrop}
        </View>
      ) : null}
      <View ref={contentRef} layout={{ flex: 1 }}>
        {children}
      </View>
      <View
        isUserInteractionEnabled={false}
        layout={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          alignItems: 'center',
        }}
      >
        <View
          ref={pillRef}
          layout={{
            width: 46,
            height: 46,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 1,
          }}
          style={{
            background: capsuleColor ?? colors.tonal,
            borderColor: capsuleBorder ?? colors.line,
            cornerRadius: 999,
            boxShadow: shadows.pillShadow,
            opacity: 0,
          }}
        >
          <FluxSpinner active={activeRefreshing} size={22} rotorRef={rotorRef} />
        </View>
      </View>
    </View>
  )
}
