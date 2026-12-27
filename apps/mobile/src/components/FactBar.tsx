import { View } from 'nitro-ui-renderer'
import type { ImageLoader } from 'nitro-ui-renderer/hybrids'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'
import { useColors } from '@/theme'

export type Fact = {
  label?: string
  icon?: ImageLoader
}

/**
 * Segmented badges: compact tonal pills separated by a hairline gap,
 * matching the segmented-button look used elsewhere in the app.
 */
export function FactBar({ facts, height = 30 }: { facts: Fact[]; height?: number }) {
  const colors = useColors()
  const visible = facts.filter((fact) => fact.label || fact.icon)
  if (!visible.length) return null
  return (
    <View
      layout={{
        maxWidth: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        overflow: 'hidden',
      }}
      style={{ cornerRadius: 999 }}
    >
      {visible.map((fact, index) => {
        const isFirst = index === 0
        const isLast = index === visible.length - 1
        return (
          <View
            key={`${fact.label ?? 'icon'}-${index}`}
            layout={{
              height,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              paddingLeft: isFirst ? 13 : 10,
              paddingRight: isLast ? 13 : 10,
            }}
            style={{ background: colors.tonal, cornerRadius: 7 }}
          >
            {fact.icon ? <Icon source={fact.icon} size={13} color={colors.ink} /> : null}
            {fact.label ? (
              <Text weight="medium" fontSize={12} color={colors.ink} numberOfLines={1}>
                {fact.label}
              </Text>
            ) : null}
          </View>
        )
      })}
    </View>
  )
}
