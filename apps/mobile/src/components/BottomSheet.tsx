import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  ScrollView,
  ScrollViewContent,
  View,
  useKeyboardInset,
  useRootContext,
  useSafeAreaInsets,
  type Animator,
  type ViewRef,
} from 'nitro-ui-renderer'
import type { ImageLoader } from 'nitro-ui-renderer/hybrids'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import checkIcon from '@/assets/icons/check.svg'
import closeIcon from '@/assets/icons/close.svg'
import { alphaColor, useColors, shadows } from '@/theme'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'
import { useSheetDock } from '@/sheet-dock'

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }
const SCROLL_SHEET_SLIDE = 32

/** A dark-scrim sheet anchored to the bottom edge, matching the mobile sheets. */
export function BottomSheet({
  open,
  title,
  onClose,
  scrollable = false,
  children,
}: {
  open: boolean
  title: string
  onClose: () => void
  scrollable?: boolean
  children: ReactNode
}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const keyboardInset = useKeyboardInset()
  const controller = useRootContext()
  const { registerSheet } = useSheetDock()
  const [visible, setVisible] = useState(open)
  const [expanded, setExpanded] = useState<{ top: number; height: number } | null>(null)
  const scrim = useRef<ViewRef>(null)
  const sheet = useRef<ViewRef>(null)
  const scrimAnim = useRef<Animator | null>(null)
  const sheetAnim = useRef<Animator | null>(null)
  const dragAnim = useRef<Animator | null>(null)
  const transitionId = useRef(0)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const stopAnimations = () => {
    scrimAnim.current?.stopAnimation(true)
    scrimAnim.current = null
    sheetAnim.current?.stopAnimation(true)
    sheetAnim.current = null
    dragAnim.current?.stopAnimation(true)
    dragAnim.current = null
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }

  // The floating tab dock sits above screens, so it must step aside while any
  // sheet is mounted, otherwise it covers the sheet's bottom actions.
  useEffect(() => {
    if (!visible) return
    return registerSheet()
  }, [registerSheet, visible])

  const closeSheet = () => {
    setExpanded(null)
    onClose()
  }

  const springBack = () => {
    const panel = sheet.current
    const background = scrim.current
    dragAnim.current?.stopAnimation(true)
    if (!panel) return
    dragAnim.current = panel.animateSpring(0.34, 0.72, () => {
      panel.setTranslation(0, 0, 0)
    })
    dragAnim.current.startAnimation()
    background
      ?.animate(0.18, AnimationCurve.EaseOut, () => {
        background.opacity = 1
      })
      .startAnimation()
  }

  const expandSheet = () => {
    const panel = sheet.current
    if (!panel) return
    dragAnim.current?.stopAnimation(true)
    panel.setTranslation(0, 0, 0)
    const screen = controller.view.getFrame()
    const current = panel.getFrame()
    const available = Math.max(220, screen.height - insets.top - insets.bottom - 56)
    const height = Math.max(220, Math.min(current.height || 420, available))
    const top = Math.max(insets.top + 28, (screen.height - height) / 2)
    setExpanded({ top, height })
  }

  const dragGesture = useMemo(() => {
    const pan = new PanGestureRecognizer()
    pan.gestureRecognizerShouldBegin = (recognizer, view) => {
      if (!open) return false
      const { x, y } = recognizer.translation(view)
      return Math.abs(y) > Math.abs(x) * 1.2
    }
    pan.onPan = (recognizer, view) => {
      const panel = sheet.current
      const background = scrim.current
      if (!panel) return
      const state = recognizer.state
      if (state === GestureRecognizerState.Began) {
        dragAnim.current?.stopAnimation(true)
        dragAnim.current = null
        return
      }
      if (state === GestureRecognizerState.Changed) {
        const { y } = recognizer.translation(view)
        const offset = expanded ? Math.max(0, y) : !scrollable ? Math.max(-24, y) : y
        panel.setTranslation(0, offset, 0)
        if (background) {
          const fade = expanded ? Math.max(0, offset) / 420 : Math.max(0, offset) / 380
          background.opacity = Math.max(0.3, 1 - fade)
        }
        return
      }
      if (state !== GestureRecognizerState.Ended) {
        springBack()
        return
      }
      const { y } = recognizer.translation(view)
      const velocity = recognizer.velocity(view)
      if (!scrollable) {
        if (y > 72 || velocity.y > 620) closeSheet()
        else springBack()
        return
      }
      if (expanded) {
        if (y > 84 || velocity.y > 650) setExpanded(null)
        else springBack()
        return
      }
      if (y < -52 || velocity.y < -520) {
        expandSheet()
        return
      }
      if (y > 92 || velocity.y > 760) {
        closeSheet()
        return
      }
      springBack()
    }
    return pan
  }, [open, expanded, scrollable, controller, insets.top, insets.bottom, onClose])

  useEffect(() => () => dragGesture.dispose(), [dragGesture])

  // Soften the jump from a bottom sheet into a floating card.
  useLayoutEffect(() => {
    const panel = sheet.current
    if (!panel) return
    if (!expanded) {
      panel.setTranslation(0, 0, 0)
      panel.setScale(1, 1, 1)
      return
    }
    panel.setTranslation(0, 0, 0)
    panel.setScale(0.965, 0.965, 1)
    panel.opacity = 0.6
    const animator = panel.animate(0.18, AnimationCurve.EaseOut, () => {
      panel.setScale(1, 1, 1)
      panel.opacity = 1
    })
    animator.startAnimation()
    return () => animator.stopAnimation(true)
  }, [expanded])

  useLayoutEffect(() => {
    const token = ++transitionId.current
    stopAnimations()

    if (open && !visible) {
      setVisible(true)
      return
    }

    if (!visible) return

    const background = scrim.current
    const panel = sheet.current
    if (!background || !panel) return

    if (open) {
      if (!scrollable) {
        panel.setTranslation(0, 18, 0)
        panel.setScale(0.95, 0.95, 1)
        panel.opacity = 0
        background.opacity = 0
        const nextScrim = background.animate(0.16, AnimationCurve.EaseOut, () => {
          background.opacity = 1
        })
        const nextSheet = panel.animate(0.18, AnimationCurve.EaseOut, () => {
          panel.setTranslation(0, 0, 0)
          panel.setScale(1, 1, 1)
          panel.opacity = 1
        })
        scrimAnim.current = nextScrim
        sheetAnim.current = nextSheet
        nextScrim.startAnimation()
        nextSheet.startAnimation()
        return
      }
      // Keep scrollable sheets inside window bounds during entry so Android's
      // VisibleImageView does not drop button icons while sliding in.
      panel.setTranslation(0, SCROLL_SHEET_SLIDE, 0)
      panel.setScale(1, 1, 1)
      panel.opacity = 0
      background.opacity = 0
      const nextScrim = background.animate(0.18, AnimationCurve.EaseOut, () => {
        background.opacity = 1
      })
      const nextSheet = panel.animate(0.22, AnimationCurve.EaseOut, () => {
        panel.setTranslation(0, 0, 0)
        panel.opacity = 1
      })
      scrimAnim.current = nextScrim
      sheetAnim.current = nextSheet
      nextScrim.startAnimation()
      nextSheet.startAnimation()
      return
    }

    if (!scrollable) {
      const nextScrim = background.animate(0.14, AnimationCurve.EaseOut, () => {
        background.opacity = 0
      })
      const nextSheet = panel.animate(0.14, AnimationCurve.EaseOut, () => {
        panel.setTranslation(0, 14, 0)
        panel.setScale(0.96, 0.96, 1)
        panel.opacity = 0
      })
      scrimAnim.current = nextScrim
      sheetAnim.current = nextSheet
      nextScrim.startAnimation()
      nextSheet.startAnimation()
      closeTimer.current = setTimeout(() => {
        if (transitionId.current !== token) return
        closeTimer.current = null
        setVisible(false)
      }, 150)
      return
    }

    const nextScrim = background.animate(0.16, AnimationCurve.EaseOut, () => {
      background.opacity = 0
    })
    const nextSheet = panel.animate(0.18, AnimationCurve.EaseOut, () => {
      panel.setTranslation(0, SCROLL_SHEET_SLIDE, 0)
      panel.opacity = 0
    })
    scrimAnim.current = nextScrim
    sheetAnim.current = nextSheet
    nextScrim.startAnimation()
    nextSheet.startAnimation()
    closeTimer.current = setTimeout(() => {
      if (transitionId.current !== token) return
      closeTimer.current = null
      setVisible(false)
    }, 190)
  }, [open, visible, scrollable])

  useEffect(() => {
    if (!open) setExpanded(null)
  }, [open])

  useEffect(
    () => () => {
      transitionId.current += 1
      stopAnimations()
    },
    [],
  )

  if (!visible) return null
  const screenHeight = controller.view.getFrame().height || 844
  const compactFloating = !scrollable
  const floating = compactFloating || Boolean(expanded)
  const contentMaxHeight = compactFloating
    ? Math.max(180, screenHeight - insets.top - insets.bottom - keyboardInset - 150)
    : expanded
      ? Math.max(120, expanded.height - 112)
      : 520
  return (
    <View
      layout={
        compactFloating
          ? {
              ...fill,
              alignItems: 'center',
              justifyContent: 'center',
              paddingHorizontal: 20,
              paddingTop: insets.top + 16,
              paddingBottom: Math.max(insets.bottom, 16) + keyboardInset + 16,
            }
          : fill
      }
    >
      <View ref={scrim} layout={fill} style={{ background: 'rgba(0,0,0,0.66)', opacity: 0 }}>
        <Pressable onPress={closeSheet} layout={fill} pressScale={1} pressOpacity={1} />
      </View>
      <View
        ref={sheet}
        layout={
          compactFloating
            ? {
                width: '100%',
                maxWidth: 420,
                paddingTop: 6,
                paddingHorizontal: 12,
                paddingBottom: 14,
                borderWidth: 0.33,
                overflow: 'hidden',
              }
            : expanded
              ? {
                  position: 'absolute',
                  left: 20,
                  right: 20,
                  top: expanded.top,
                  height: expanded.height,
                  paddingTop: 4,
                  paddingHorizontal: 12,
                  paddingBottom: 12,
                  borderWidth: 0.33,
                  overflow: 'hidden',
                }
              : {
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: 0,
                  paddingTop: 8,
                  paddingHorizontal: 12,
                  paddingBottom: Math.max(insets.bottom, 12),
                  borderWidth: 0.33,
                }
        }
        style={{
          background: colors.surface,
          borderColor: colors.line,
          cornerRadius: 28,
          maskedCorners: floating
            ? ['topLeft', 'topRight', 'bottomLeft', 'bottomRight']
            : ['topLeft', 'topRight'],
          boxShadow: floating ? shadows.menuShadow : shadows.sheetShadow,
          opacity: 0,
        }}
      >
        {scrollable ? (
          <View layout={{ height: 28 }} gestureRecognizers={[dragGesture]}>
            <Pressable
              onPress={() => {
                if (expanded) setExpanded(null)
                else expandSheet()
              }}
              pressScale={1}
              pressOpacity={0.85}
              layout={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
            >
              <View
                layout={{ width: 36, height: 4 }}
                style={{ background: alphaColor(colors.ink, 0.22), cornerRadius: 2 }}
              />
            </Pressable>
          </View>
        ) : (
          <View
            layout={{ height: 22, alignItems: 'center', justifyContent: 'center' }}
            gestureRecognizers={[dragGesture]}
          >
            <View
              layout={{ width: 36, height: 4 }}
              style={{ background: alphaColor(colors.ink, 0.22), cornerRadius: 2 }}
            />
          </View>
        )}
        <View
          layout={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 8,
            paddingBottom: 12,
          }}
        >
          <Text weight="bold" fontSize={22} color={colors.ink} layout={{ flex: 1 }}>
            {title}
          </Text>
          <Pressable
            onPress={closeSheet}
            haptic="light"
            layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            style={{ background: colors.elevated, cornerRadius: 999 }}
          >
            <Icon source={closeIcon} size={20} color={colors.ink} />
          </Pressable>
        </View>
        {scrollable ? (
          <ScrollView
            layout={{ flex: 0, maxHeight: contentMaxHeight }}
            contentInsetAdjustmentBehavior="never"
            showsVerticalScrollIndicator={false}
          >
            <ScrollViewContent layout={{ paddingBottom: 4 }}>{children}</ScrollViewContent>
          </ScrollView>
        ) : (
          <View layout={{ paddingBottom: 4, maxHeight: contentMaxHeight }}>{children}</View>
        )}
      </View>
    </View>
  )
}

export function SheetRow({
  label,
  value,
  icon,
  active = false,
  role = 'button',
  onPress,
}: {
  label: string
  value?: string
  icon?: ImageLoader
  active?: boolean
  role?: 'button' | 'radio' | 'switch'
  onPress: () => void
}) {
  const colors = useColors()
  const ink = active && role === 'radio' ? colors.onBrand : colors.ink
  return (
    <Pressable
      onPress={onPress}
      haptic={role === 'switch' ? (active ? 'toggleOff' : 'toggleOn') : 'selection'}
      layout={{
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        paddingHorizontal: 14,
        marginBottom: 4,
      }}
      style={{
        background: active && role === 'radio' ? colors.brand : colors.elevated,
        cornerRadius: 14,
      }}
    >
      <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {icon ? <Icon source={icon} size={19} color={ink} /> : null}
        <Text weight={active ? 'bold' : 'medium'} fontSize={15} color={ink}>
          {label}
        </Text>
      </View>
      {role === 'switch' ? (
        <View
          layout={{
            width: 50,
            height: 31,
            padding: 3,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: active ? 'flex-end' : 'flex-start',
          }}
          style={{ background: active ? colors.brand : colors.hover, cornerRadius: 999 }}
        >
          <View
            layout={{ width: 25, height: 25 }}
            style={{ background: active ? colors.onBrand : colors.muted, cornerRadius: 999 }}
          />
        </View>
      ) : active && role === 'radio' ? (
        <Icon source={checkIcon} size={18} color={colors.onBrand} />
      ) : (
        <Text weight="regular" fontSize={14} color={colors.muted}>
          {value ?? ''}
        </Text>
      )}
    </Pressable>
  )
}
