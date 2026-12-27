/**
 * Flux Mobile UI component library barrel (`@/ui`).
 *
 * Reuse and extend these primitives instead of writing one-off colors, radii,
 * buttons, switches, headers, sheets, or settings rows in feature screens.
 * See `docs/MOBILE_DESIGN_SYSTEM.md` for tokens, icon rules, and specs.
 */

// Theme tokens & helpers
export {
  alphaColor,
  artworkFadeToCanvas,
  brandBlue,
  fonts,
  gradient,
  minutesLabel,
  mixHex,
  motion,
  rgba,
  shadows,
  timeLabel,
  useColors,
  type AppColors,
} from '@/theme'

// Core primitives
export { Icon, type IconProps } from '@/components/Icon'
export { Pressable } from '@/components/Pressable'
export { Text, type AppTextProps } from '@/components/Text'
export { Toggle, type ToggleProps } from '@/components/Toggle'

// Actions & selection
export {
  Button,
  ButtonGroup,
  Chip,
  CircleButton,
  PrimaryButton,
  SecondaryButton,
  SegmentedControl,
  type ButtonProps,
} from '@/components/Buttons'

// Settings, sheets & feedback
export { BottomSheet, SheetRow } from '@/components/BottomSheet'
export { CenterMenuModal } from '@/components/CenterMenuModal'
export { EmptyState } from '@/components/EmptyState'
export { anchorOf, FloatingMenu, FloatingMenuItem } from '@/components/FloatingMenu'
export { Notice } from '@/components/Notice'
export {
  SettingsGroup,
  SettingsRow,
  SettingsSectionLabel,
  type SettingsRowProps,
} from '@/components/Settings'

// Chrome, tabs & metadata
export { FactBar, type Fact } from '@/components/FactBar'
export { PageHeader, TabHeader } from '@/components/Screen'
export {
  TabContentTransition,
  TabSwipeArea,
  SwipeTabBar,
  useTabSwipe,
  useTabSwipeController,
  type SwipeTabOption,
  type TabSwipeController,
} from '@/components/SwipeTabs'
export { TopFade } from '@/components/TopFade'

// Brand, loading & refresh
export { FluxLogo, FluxMark } from '@/components/Brand'
export { FluxSpinner, PullToRefresh } from '@/components/PullToRefresh'
export {
  MotionAllowed,
  MotionProvider,
  ShimmerBlock,
  ShimmerVisibility,
  useShimmerScreenFocus,
} from '@/components/Shimmer'
