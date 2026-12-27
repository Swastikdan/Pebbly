import {
  AnimationCurve,
  Keyboard,
  PanGestureRecognizer,
  View,
  useRootContext,
  useSafeAreaInsets,
  type Animator,
  type ViewRef,
} from 'nitro-ui-renderer'
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import homeFilledIcon from '@/assets/icons/home-filled.svg'
import homeIcon from '@/assets/icons/home.svg'
import libraryFilledIcon from '@/assets/icons/library-filled.svg'
import libraryIcon from '@/assets/icons/library.svg'
import searchFilledIcon from '@/assets/icons/search-filled.svg'
import searchIcon from '@/assets/icons/search.svg'
import settingsFilledIcon from '@/assets/icons/settings-filled.svg'
import settingsIcon from '@/assets/icons/settings.svg'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { MotionAllowed, ShimmerVisibility, useShimmerScreenFocus } from '@/components/Shimmer'
import { Text } from '@/components/Text'
import { triggerHaptic } from '@/haptics'
import { SheetDockContext } from '@/sheet-dock'
import { tabBarHeight, tabBarScale, TabSwitcherContext, type AppTab } from '@/tab-context'
import { useColors, shadows } from '@/theme'
import { HomeScreen } from '@/screens/HomeScreen'
import { LibrariesScreen } from '@/screens/LibrariesScreen'
import { SearchScreen } from '@/screens/SearchScreen'
import { SettingsScreen } from '@/screens/SettingsScreen'

type Tab = AppTab

const tabs: { key: Tab; label: string; icon: typeof homeIcon; activeIcon: typeof homeIcon }[] = [
  { key: 'home', label: 'Home', icon: homeIcon, activeIcon: homeFilledIcon },
  { key: 'libraries', label: 'Library', icon: libraryIcon, activeIcon: libraryFilledIcon },
  { key: 'search', label: 'Search', icon: searchIcon, activeIcon: searchFilledIcon },
  { key: 'settings', label: 'Settings', icon: settingsIcon, activeIcon: settingsFilledIcon },
]

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }
const tabBarPadding = Math.round(5 * tabBarScale)
const pillHeight = tabBarHeight - 2 * tabBarPadding
const TAB_PILL_DURATION = 0.23
const ACTIVE_TAB_WEIGHT = 2
const BASE_DOCK_WIDTH = 316
const MAX_DOCK_WIDTH = Math.round(BASE_DOCK_WIDTH * tabBarScale)
const PILL_WIDTH = Math.round(122 * tabBarScale)
const dockColors = { surface: '#272727', pill: '#F4F4F4', ink: '#141414', muted: '#BCBCBC' }

const BottomTabDock = memo(function BottomTabDock({
  activeTab,
  hidden,
  bottomInset,
  onSelect,
}: {
  activeTab: Tab
  hidden: boolean
  bottomInset: number
  onSelect: (tab: Tab) => void
}) {
  const dockRef = useRef<ViewRef>(null)
  const dockAnimatorRef = useRef<Animator | null>(null)
  const motionAllowed = useContext(MotionAllowed)
  const controller = useRootContext()
  const [screenWidth, setScreenWidth] = useState(() => controller.view.getFrame().width || 390)
  const dockWidth = Math.min(MAX_DOCK_WIDTH, screenWidth - 28)
  // Scale the label with the available width to keep Settings inside the pill.
  const labelScale = Math.min(tabBarScale, Math.max(1, dockWidth / BASE_DOCK_WIDTH))
  const trackRef = useRef<ViewRef>(null)
  const pillRef = useRef<ViewRef>(null)
  const labelRef = useRef<ViewRef>(null)
  const pillAnimator = useRef<Animator | null>(null)
  const lastPositionedTab = useRef<number | undefined>(undefined)
  const activeIndex = tabs.findIndex((entry) => entry.key === activeTab)

  // A sheet belongs to the screen, but the dock is drawn above every screen.
  // Fade and nudge the dock while staying inside window bounds so Android's
  // VisibleImageView retains loaded tab icons instead of dropping them.
  useLayoutEffect(() => {
    const node = dockRef.current
    if (!node) return
    dockAnimatorRef.current?.stopAnimation(true)
    node.isUserInteractionEnabled = !hidden
    const animator = hidden
      ? node.animate(0.16, AnimationCurve.EaseOut, () => {
          node.setTranslation(0, 24, 0)
          node.opacity = 0
        })
      : node.animateSpring(0.24, 0.86, () => {
          node.setTranslation(0, 0, 0)
          node.opacity = 1
        })
    dockAnimatorRef.current = animator
    animator.startAnimation()
    return () => animator.stopAnimation(true)
  }, [hidden])

  useLayoutEffect(() => {
    const pill = pillRef.current
    const track = trackRef.current
    const label = labelRef.current
    if (!pill || !track || !label) return
    let frame: number | undefined

    const place = (animate: boolean, attempt = 0) => {
      const space = track.getFrame().width
      if (space <= 0) {
        if (attempt < 8) frame = requestAnimationFrame(() => place(animate, attempt + 1))
        return
      }
      const unit = space / (tabs.length - 1 + ACTIVE_TAB_WEIGHT)
      const pillWidth = unit * ACTIVE_TAB_WEIGHT
      const center = activeIndex * unit + pillWidth / 2
      const translation = center - PILL_WIDTH / 2

      const previousTab = lastPositionedTab.current
      lastPositionedTab.current = activeIndex
      const animateMove =
        animate && motionAllowed && previousTab !== undefined && previousTab !== activeIndex
      const current = animateMove ? pill.getFrameInWindow() : null
      pillAnimator.current?.stopAnimation(true)
      pillAnimator.current = null
      const settle = () => {
        pill.setTranslation(translation, 0, 0)
        pill.setScale(pillWidth / PILL_WIDTH, 1, 1)
        label.setTranslation(0, 0, 0)
        label.opacity = 1
      }
      if (current) {
        const trackX = track.getFrameInWindow().x
        pill.setTranslation(current.x - trackX + (current.width - PILL_WIDTH) / 2, 0, 0)
        pill.setScale(current.width / PILL_WIDTH, 1, 1)
        label.opacity = 0
        label.setTranslation(-4, 0, 0)
        const animator = pill.animate(TAB_PILL_DURATION, AnimationCurve.EaseOut, settle)
        pillAnimator.current = animator
        animator.startAnimation()
      } else {
        settle()
        pill.opacity = 1
      }
    }

    place(true)
    const subscription = controller.addOnSizeChangedListener((size) => {
      if (size.width > 0) setScreenWidth(size.width)
      if (frame !== undefined) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => place(false))
    })
    return () => {
      if (frame !== undefined) cancelAnimationFrame(frame)
      subscription.remove()
    }
  }, [activeIndex, controller, motionAllowed, dockWidth])

  useEffect(
    () => () => {
      dockAnimatorRef.current?.stopAnimation(true)
      dockAnimatorRef.current = null
      pillAnimator.current?.stopAnimation(true)
    },
    [],
  )

  return (
    <View
      ref={dockRef}
      layout={{
        position: 'absolute',
        left: Math.round((screenWidth - dockWidth) / 2),
        width: dockWidth,
        bottom: Math.max(bottomInset, 12),
        height: tabBarHeight,
        paddingHorizontal: tabBarPadding,
        justifyContent: 'center',
      }}
      style={{
        background: dockColors.surface,
        cornerRadius: 999,
        boxShadow: shadows.dockShadow,
      }}
    >
      <View
        ref={trackRef}
        layout={{ height: tabBarHeight, flexDirection: 'row', alignItems: 'center' }}
      >
        <View
          ref={pillRef}
          isUserInteractionEnabled={false}
          layout={{
            position: 'absolute',
            left: 0,
            top: tabBarPadding,
            width: PILL_WIDTH,
            height: pillHeight,
          }}
          style={{ background: dockColors.pill, cornerRadius: 999, opacity: 0 }}
        />
        {tabs.map((entry) => {
          const active = activeTab === entry.key
          return (
            <Pressable
              key={entry.key}
              onPress={() => onSelect(entry.key)}
              pressScale={0.94}
              pressOpacity={0.85}
              allowableMovement={24}
              layout={{
                height: tabBarHeight,
                width: 0,
                flexGrow: active ? ACTIVE_TAB_WEIGHT : 1,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: Math.round(6 * labelScale),
              }}
            >
              <Icon
                source={active ? entry.activeIcon : entry.icon}
                size={Math.round(18 * tabBarScale)}
                color={active ? dockColors.ink : dockColors.muted}
              />
              {active ? (
                <View ref={labelRef} isUserInteractionEnabled={false}>
                  <Text
                    weight="medium"
                    fontSize={Math.round(12 * labelScale)}
                    lineHeight={Math.round(16 * labelScale)}
                    color={dockColors.ink}
                    numberOfLines={1}
                  >
                    {entry.label}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          )
        })}
      </View>
    </View>
  )
})

function screenFor(tab: Tab) {
  if (tab === 'home') return <HomeScreen />
  if (tab === 'libraries') return <LibrariesScreen />
  if (tab === 'search') return <SearchScreen />
  return <SettingsScreen />
}

/** The four primary tabs with expanding active icon+label pill transitions. */
export function TabsScreen() {
  const focused = useShimmerScreenFocus()
  const [tab, setTab] = useState<Tab>('home')
  const [loaded, setLoaded] = useState<Tab[]>([tab])
  const [openSheets, setOpenSheets] = useState(0)
  const [scrollHidden, setScrollHidden] = useState(false)
  const pages = useRef<Partial<Record<Tab, ViewRef>>>({})
  const animators = useRef<Partial<Record<Tab, Animator>>>({})
  const step = useRef(0)
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const showTab = useCallback((next: Tab) => {
    setScrollHidden(false)
    setTab((currentTab) => {
      if (next === currentTab) return currentTab
      triggerHaptic('selection')
      void Keyboard.dismiss().catch(() => {})
      const order = tabs.map((entry) => entry.key)
      step.current = order.indexOf(next) > order.indexOf(currentTab) ? 1 : -1
      setLoaded((current) => (current.includes(next) ? current : [...current, next]))
      return next
    })
  }, [])

  const scrollGestures = useMemo(() => {
    const pan = new PanGestureRecognizer()
    pan.gestureRecognizerShouldBegin = (recognizer, view) => {
      const translation = recognizer.translation(view)
      const velocity = recognizer.velocity(view)
      const hasTranslation = translation.x !== 0 || translation.y !== 0
      const dx = hasTranslation ? translation.x : velocity.x
      const dy = hasTranslation ? translation.y : velocity.y
      if (Math.abs(dy) > Math.abs(dx) * 1.1 && Math.abs(dy) > 3) {
        setScrollHidden(dy < 0)
      }
      return false
    }
    return [pan]
  }, [])

  useEffect(
    () => () => {
      for (const gesture of scrollGestures) gesture.dispose()
    },
    [scrollGestures],
  )

  const registerSheet = useCallback(() => {
    setOpenSheets((count) => count + 1)
    return () => setOpenSheets((count) => Math.max(0, count - 1))
  }, [])
  const sheetDock = useMemo(() => ({ registerSheet }), [registerSheet])

  // Sibling tabs shift a little toward the tapped side while they fade in, cancelling any in-flight tab transition.
  useLayoutEffect(() => {
    for (const key of loaded) {
      animators.current[key]?.stopAnimation(true)
      animators.current[key] = undefined
      if (key !== tab && pages.current[key]) {
        pages.current[key].opacity = 0
        pages.current[key].setTranslation(0, 0, 0)
      }
    }
    const node = pages.current[tab]
    if (node) {
      if (step.current === 0) {
        node.setTranslation(0, 0, 0)
        node.opacity = 1
      } else {
        node.setTranslation(step.current * 14, 0, 0)
        node.opacity = 0
        const animator = node.animate(0.18, AnimationCurve.EaseOut, () => {
          node.setTranslation(0, 0, 0)
          node.opacity = 1
        })
        animators.current[tab] = animator
        animator.startAnimation()
        step.current = 0
      }
    }
  }, [tab, loaded])

  useEffect(
    () => () => {
      for (const animator of Object.values(animators.current)) {
        animator?.stopAnimation(true)
      }
      animators.current = {}
    },
    [],
  )

  const contextValue = useMemo(() => ({ activeTab: tab, showTab }), [tab, showTab])

  return (
    <SheetDockContext.Provider value={sheetDock}>
      <TabSwitcherContext.Provider value={contextValue}>
        <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
          <View layout={{ flex: 1 }} gestureRecognizers={scrollGestures}>
            {loaded.map((key) => (
              <View
                key={key}
                ref={(node: ViewRef | null) => {
                  if (node) pages.current[key] = node
                }}
                layout={fill}
                style={{ background: colors.canvas }}
                isUserInteractionEnabled={key === tab}
              >
                <ShimmerVisibility.Provider value={focused && key === tab}>
                  {screenFor(key)}
                </ShimmerVisibility.Provider>
              </View>
            ))}
          </View>
          <BottomTabDock
            activeTab={tab}
            hidden={openSheets > 0 || scrollHidden}
            bottomInset={insets.bottom}
            onSelect={showTab}
          />
        </View>
      </TabSwitcherContext.Provider>
    </SheetDockContext.Provider>
  )
}
