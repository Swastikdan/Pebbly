import { FluxStorage } from 'app-fluxstorage'
import { AnimationCurve, View, type Animator, type ViewRef } from 'nitro-ui-renderer'
import { useNavigation } from 'nitro-ui-navigation'
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'
import { gradient, rgba, useColors } from '@/theme'

// Ported from tw-shimmer: 15deg diagonal sweep, 17-stop sine ease-in-out
// falloff (zero banding), linear translation, and global phase alignment.
const SHIMMER_ANGLE_RAD = (15 * Math.PI) / 180
const COS_ANGLE = Math.cos(SHIMMER_ANGLE_RAD)
const SIN_ANGLE = Math.sin(SHIMMER_ANGLE_RAD)
const TAN_ANGLE = Math.tan(SHIMMER_ANGLE_RAD)

const SINE_LOCATIONS = [
  0, 0.06, 0.13, 0.19, 0.25, 0.31, 0.37, 0.44, 0.5, 0.56, 0.62, 0.69, 0.75, 0.81, 0.87, 0.94, 1,
]
const SINE_WEIGHTS = [
  0, 0.04, 0.17, 0.33, 0.5, 0.67, 0.83, 0.96, 1, 0.96, 0.83, 0.67, 0.5, 0.33, 0.17, 0.04, 0,
]

const SWEEP_MS = 900
const REPEAT_DELAY_MS = 500
const CYCLE_MS = SWEEP_MS + REPEAT_DELAY_MS
export const ShimmerVisibility = createContext(true)
export const MotionAllowed = createContext(false)

export function MotionProvider({ children }: PropsWithChildren) {
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    FluxStorage.setMotionListener(setAllowed)
    return () => FluxStorage.setMotionListener()
  }, [])
  return <MotionAllowed.Provider value={allowed}>{children}</MotionAllowed.Provider>
}

export function useShimmerScreenFocus() {
  const navigation = useNavigation()
  const [focused, setFocused] = useState(() => navigation.isFocused())
  useEffect(() => {
    setFocused(navigation.isFocused())
    const focus = navigation.addListener('focus', () => setFocused(true))
    const blur = navigation.addListener('blur', () => setFocused(false))
    return () => {
      focus()
      blur()
    }
  }, [navigation])
  return focused
}

type ShimmerEntry = {
  bar: ViewRef | null
  trackWidth: number
  bandWidth: number
  animator: Animator | null
}

const entries = new Set<ShimmerEntry>()
let cycleTimer: ReturnType<typeof setTimeout> | null = null
let cycleEpoch = 0

function sweepEntry(entry: ShimmerEntry, phaseMs = 0) {
  const bar = entry.bar
  if (!bar || entry.trackWidth <= 0) return
  const fromX = -entry.bandWidth
  const toX = entry.trackWidth
  if (phaseMs >= SWEEP_MS) {
    entry.animator?.stopAnimation(true)
    entry.animator = null
    bar.setTranslation(fromX, 0, 0)
    return
  }
  const progress = phaseMs / SWEEP_MS
  const remainingSec = Math.max(0.08, (SWEEP_MS - phaseMs) / 1000)
  const startX = fromX + (toX - fromX) * progress
  entry.animator?.stopAnimation(true)
  bar.setTranslation(startX, 0, 0)
  const animator = bar.animate(remainingSec, AnimationCurve.Linear, () => {
    bar.setTranslation(toX, 0, 0)
  })
  entry.animator = animator
  animator.startAnimation()
}

function scheduleNextCycle() {
  if (cycleTimer !== null || entries.size === 0) return
  const now = Date.now()
  if (cycleEpoch === 0) cycleEpoch = now
  const elapsed = (now - cycleEpoch) % CYCLE_MS
  const delay = CYCLE_MS - elapsed
  cycleTimer = setTimeout(() => {
    cycleTimer = null
    cycleEpoch = Date.now()
    for (const entry of entries) {
      sweepEntry(entry, 0)
    }
    scheduleNextCycle()
  }, delay)
}

function registerShimmer(entry: ShimmerEntry) {
  entries.add(entry)
  if (cycleEpoch === 0) cycleEpoch = Date.now()
  const phaseMs = (Date.now() - cycleEpoch) % CYCLE_MS
  // Catch up only this new block to the running global phase without
  // interrupting or resetting sibling shimmers already sweeping on screen.
  sweepEntry(entry, phaseMs)
  scheduleNextCycle()
}

function unregisterShimmer(entry: ShimmerEntry) {
  entry.animator?.stopAnimation(true)
  entry.animator = null
  entries.delete(entry)
  if (entries.size === 0) {
    cycleEpoch = 0
    if (cycleTimer !== null) {
      clearTimeout(cycleTimer)
      cycleTimer = null
    }
  }
}

function measureBand(trackWidth: number, trackHeight: number) {
  const w = Math.max(40, trackWidth)
  const h = Math.max(10, trackHeight)
  const spread = Math.max(110, Math.min(260, w * 0.92))
  const bandWidth = Math.ceil(spread + h * TAN_ANGLE)
  const dx = Math.min(0.49, (spread * 0.5 * COS_ANGLE) / bandWidth)
  const dy = (spread * 0.5 * SIN_ANGLE) / h
  return {
    trackWidth: w,
    bandWidth,
    start: { x: 0.5 - dx, y: 0.5 - dy },
    end: { x: 0.5 + dx, y: 0.5 + dy },
  }
}

/**
 * Synchronized tw-shimmer loading block with a 15-degree sine-eased
 * 17-stop gradient sweep with native transforms.
 */
export function ShimmerBlock({
  width,
  height,
  aspectRatio,
  radius = 8,
  base,
  fill = false,
}: {
  width?: number | `${number}%`
  height?: number | `${number}%`
  aspectRatio?: number
  radius?: number
  base?: string
  /** Fill an already-sized parent instead of declaring its own box. */
  fill?: boolean
}) {
  const colors = useColors()
  const fixedWidth = !fill && typeof width === 'number' ? width : 0
  const fixedHeight =
    !fill && typeof height === 'number'
      ? height
      : fixedWidth && aspectRatio
        ? fixedWidth / aspectRatio
        : 0
  return (
    <View
      isUserInteractionEnabled={false}
      layout={
        fill
          ? { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' }
          : { width: width ?? '100%', height, aspectRatio, overflow: 'hidden' }
      }
      style={{ background: base ?? colors.hover, cornerRadius: radius }}
    >
      <ShimmerOverlay width={fixedWidth} height={fixedHeight} />
    </View>
  )
}

function ShimmerOverlay({ width, height }: { width: number; height: number }) {
  const screenVisible = useContext(ShimmerVisibility)
  const motionAllowed = useContext(MotionAllowed)
  const active = screenVisible && motionAllowed
  const colors = useColors()
  const track = useRef<ViewRef>(null)
  const bar = useRef<ViewRef>(null)
  const [box, setBox] = useState<{ width: number; height: number }>({ width: 0, height: 0 })

  const geometry = useMemo(
    () =>
      width && height
        ? measureBand(width, height)
        : box.width > 0
          ? measureBand(box.width, box.height)
          : null,
    [width, height, box.width, box.height],
  )

  const shimmerGradient = useMemo(() => {
    const peak = 0.16
    const stops = SINE_WEIGHTS.map((weight) => rgba(colors.ink, weight * peak))
    const start = geometry?.start ?? { x: 0.02, y: 0.36 }
    const end = geometry?.end ?? { x: 0.98, y: 0.64 }
    return gradient(stops, start, end, SINE_LOCATIONS)
  }, [colors.ink, geometry])

  useEffect(() => {
    if (!active || geometry) return
    let live = true
    let raf: number | null = null
    let attempts = 0
    const measure = () => {
      if (!live) return
      const frame = track.current?.getFrame()
      if (frame && frame.width > 0) {
        setBox({ width: frame.width, height: frame.height })
        return
      }
      if (attempts < 8) {
        attempts += 1
        raf = requestAnimationFrame(measure)
      }
    }
    raf = requestAnimationFrame(measure)
    return () => {
      live = false
      if (raf !== null) cancelAnimationFrame(raf)
    }
  }, [active, geometry])

  useEffect(() => {
    if (!active || !geometry || !bar.current) return
    const entry: ShimmerEntry = {
      bar: bar.current,
      trackWidth: geometry.trackWidth,
      bandWidth: geometry.bandWidth,
      animator: null,
    }
    registerShimmer(entry)
    return () => {
      unregisterShimmer(entry)
    }
  }, [active, geometry])

  return (
    <View
      ref={track}
      isUserInteractionEnabled={false}
      layout={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, overflow: 'hidden' }}
    >
      <View
        ref={bar}
        layout={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          width: geometry?.bandWidth ?? 160,
        }}
        style={{ background: shimmerGradient, opacity: active && geometry ? 1 : 0 }}
      />
    </View>
  )
}
