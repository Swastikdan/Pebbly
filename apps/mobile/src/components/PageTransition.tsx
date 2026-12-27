import { View } from 'nitro-ui-renderer'
import type { ComponentType, ReactNode } from 'react'
import { ShimmerVisibility, useShimmerScreenFocus } from '@/components/Shimmer'
import { useColors } from '@/theme'

/**
 * Pushed pages are animated by the native stack: a card slides in from the
 * right on both platforms. This wrapper only supplies the page background.
 */
export function PageEnter({ children }: { children: ReactNode }) {
  const colors = useColors()
  const focused = useShimmerScreenFocus()
  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <ShimmerVisibility.Provider value={focused}>{children}</ShimmerVisibility.Provider>
    </View>
  )
}

export function withPageEnter<Props extends object>(Screen: ComponentType<Props>) {
  function EnteringScreen(props: Props) {
    return (
      <PageEnter>
        <Screen {...props} />
      </PageEnter>
    )
  }
  return EnteringScreen
}
