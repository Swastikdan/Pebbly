import { AnimationCurve, View, type Animator, type ViewRef } from 'nitro-ui-renderer'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import chevronLeft from '@/assets/icons/chevron-left.svg'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'
import { useColors, shadows } from '@/theme'

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }

/**
 * Centered floating modal card for compact action menus (title context menu,
 * episode actions) so small options stay within easy thumb reach without moving
 * the bottom navigation bar.
 */
export function CenterMenuModal({
  open,
  title,
  onBack,
  onClose,
  children,
}: {
  open: boolean
  title?: string
  onBack?: () => void
  onClose: () => void
  children: ReactNode
}) {
  const colors = useColors()
  const [visible, setVisible] = useState(open)
  const scrim = useRef<ViewRef>(null)
  const card = useRef<ViewRef>(null)
  const scrimAnim = useRef<Animator | null>(null)
  const cardAnim = useRef<Animator | null>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tokenRef = useRef(0)

  const stopAnimations = () => {
    scrimAnim.current?.stopAnimation(true)
    scrimAnim.current = null
    cardAnim.current?.stopAnimation(true)
    cardAnim.current = null
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  useLayoutEffect(() => {
    const token = ++tokenRef.current
    stopAnimations()

    if (open && !visible) {
      setVisible(true)
      return
    }
    if (!visible) return

    const background = scrim.current
    const panel = card.current
    if (!background || !panel) return

    if (open) {
      background.opacity = 0
      panel.opacity = 0
      panel.setScale(0.94, 0.94, 1)
      const nextScrim = background.animate(0.14, AnimationCurve.EaseOut, () => {
        background.opacity = 1
      })
      const nextCard = panel.animate(0.16, AnimationCurve.EaseOut, () => {
        panel.opacity = 1
        panel.setScale(1, 1, 1)
      })
      scrimAnim.current = nextScrim
      cardAnim.current = nextCard
      nextScrim.startAnimation()
      nextCard.startAnimation()
      return
    }

    const nextScrim = background.animate(0.12, AnimationCurve.EaseOut, () => {
      background.opacity = 0
    })
    const nextCard = panel.animate(0.12, AnimationCurve.EaseOut, () => {
      panel.opacity = 0
      panel.setScale(0.95, 0.95, 1)
    })
    scrimAnim.current = nextScrim
    cardAnim.current = nextCard
    nextScrim.startAnimation()
    nextCard.startAnimation()
    closeTimer.current = setTimeout(() => {
      if (tokenRef.current !== token) return
      closeTimer.current = null
      setVisible(false)
    }, 130)
  }, [open, visible])

  useEffect(
    () => () => {
      tokenRef.current += 1
      stopAnimations()
    },
    [],
  )

  if (!visible) return null

  return (
    <View
      layout={{ ...fill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }}
    >
      <View ref={scrim} layout={fill} style={{ background: 'rgba(0,0,0,0.58)', opacity: 0 }}>
        <Pressable onPress={onClose} layout={fill} pressScale={1} pressOpacity={1} />
      </View>
      <View
        ref={card}
        layout={{
          width: '100%',
          maxWidth: 336,
          paddingVertical: 12,
          paddingHorizontal: 10,
          borderWidth: 0.75,
        }}
        style={{
          background: colors.surface,
          borderColor: colors.line,
          cornerRadius: 28,
          boxShadow: shadows.menuShadow,
          opacity: 0,
        }}
      >
        {title ? (
          <View
            layout={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 8,
              paddingTop: 4,
              paddingBottom: 6,
            }}
          >
            {onBack ? (
              <Pressable
                onPress={onBack}
                haptic="selection"
                layout={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
                style={{ cornerRadius: 999 }}
              >
                <Icon source={chevronLeft} size={18} color={colors.muted} />
              </Pressable>
            ) : null}
            <Text
              weight="bold"
              fontSize={14}
              color={colors.muted}
              numberOfLines={1}
              layout={{ flex: 1, paddingHorizontal: onBack ? 0 : 6 }}
            >
              {title}
            </Text>
          </View>
        ) : null}
        {children}
      </View>
    </View>
  )
}
