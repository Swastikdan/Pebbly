import { View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { gradient, rgba, useColors } from '@/theme'

/** The soft scrim that keeps status-bar content readable over artwork. */
export function TopFade({ color }: { color?: string } = {}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const scrim = color ?? colors.canvas
  return (
    <View
      isUserInteractionEnabled={false}
      layout={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: insets.top + 96,
      }}
      style={{
        background: gradient(
          [rgba(scrim, 0.44), rgba(scrim, 0.14), rgba(scrim, 0)],
          { x: 0, y: 0 },
          { x: 0, y: 1 },
        ),
      }}
    />
  )
}
