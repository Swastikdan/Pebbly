import { View, type Animator, type ViewRef } from 'nitro-ui-renderer'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { triggerHaptic } from '@/haptics'
import { mixHex, useColors } from '@/theme'
import { Pressable } from '@/components/Pressable'

export type ToggleProps = {
  value: boolean
  onValueChange: (value: boolean) => void
  disabled?: boolean
  size?: 'regular' | 'compact'
  activeColor?: string
  activeThumbColor?: string
  inactiveTrackColor?: string
  inactiveBorderColor?: string
  inactiveThumbColor?: string
}

const SIZES = {
  regular: { width: 52, height: 26, rim: 2, thumbWidth: 28 },
  compact: { width: 44, height: 22, rim: 2, thumbWidth: 24 },
} as const

/**
 * Pill switch matching the Playback settings design:
 * - ON: solid white capsule with a dark stadium cutout on the right.
 * - OFF: dark capsule with a crisp neutral rim and a muted stadium thumb on the left.
 */
export function Toggle({
  value,
  onValueChange,
  disabled = false,
  size = 'regular',
  activeColor,
  activeThumbColor,
  inactiveTrackColor,
  inactiveBorderColor,
  inactiveThumbColor,
}: ToggleProps) {
  const colors = useColors()
  const spec = SIZES[size]
  const innerHeight = spec.height - spec.rim * 2
  const travel = spec.width - spec.rim * 2 - spec.thumbWidth
  const thumbRef = useRef<ViewRef>(null)
  const animRef = useRef<Animator | null>(null)
  const mounted = useRef(false)
  const press = useMemo(
    () => () => {
      const next = !value
      triggerHaptic(next ? 'toggleOn' : 'toggleOff')
      onValueChange(next)
    },
    [onValueChange, value],
  )

  useLayoutEffect(() => {
    const thumb = thumbRef.current
    if (!thumb) return
    const targetX = value ? travel : 0
    if (!mounted.current) {
      mounted.current = true
      thumb.setTranslation(targetX, 0, 0)
      return
    }
    animRef.current?.stopAnimation(true)
    const animator = thumb.animateSpring(0.28, 0.72, () => {
      thumb.setTranslation(targetX, 0, 0)
    })
    animRef.current = animator
    animator.startAnimation()
  }, [travel, value])

  useEffect(
    () => () => {
      animRef.current?.stopAnimation(true)
      animRef.current = null
    },
    [],
  )

  const onFill = activeColor ?? colors.brand
  const onThumb = activeThumbColor ?? colors.onBrand
  const offBorder = inactiveBorderColor ?? mixHex(colors.line, colors.muted, 0.3)
  const offFill = inactiveTrackColor ?? colors.surface
  const offThumb = inactiveThumbColor ?? colors.muted

  return (
    <Pressable
      onPress={press}
      disabled={disabled}
      pressScale={0.95}
      layout={{ width: spec.width, height: spec.height, justifyContent: 'center' }}
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <View
        layout={{ width: spec.width, height: spec.height }}
        style={{ background: value ? onFill : offBorder, cornerRadius: 999 }}
      >
        <View
          layout={{
            position: 'absolute',
            top: spec.rim,
            right: spec.rim,
            bottom: spec.rim,
            left: spec.rim,
            flexDirection: 'row',
            alignItems: 'center',
          }}
          style={{ background: value ? onFill : offFill, cornerRadius: 999 }}
        >
          <View
            ref={thumbRef}
            layout={{ width: spec.thumbWidth, height: innerHeight }}
            style={{
              background: value ? onThumb : offThumb,
              cornerRadius: 999,
            }}
          />
        </View>
      </View>
    </Pressable>
  )
}
