import { View } from 'nitro-ui-renderer'
import type { ImageLoader } from 'nitro-ui-renderer/hybrids'
import type { ReactNode } from 'react'
import checkIcon from '@/assets/icons/check.svg'
import chevronRight from '@/assets/icons/chevron-right.svg'
import { alphaColor, useColors } from '@/theme'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'

export function SettingsSectionLabel({ children }: { children: string }) {
  const colors = useColors()
  return (
    <Text
      weight="medium"
      fontSize={13}
      color={colors.muted}
      layout={{ marginTop: 14, marginLeft: 2 }}
    >
      {children}
    </Text>
  )
}

/**
 * Grouped settings container: transparent background with small gaps so the
 * canvas background separates rows, while outer corners clip to 20dp and inner
 * row edges keep subtle 6dp roundness.
 */
export function SettingsGroup({ children }: { children: ReactNode }) {
  return (
    <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 20 }}>
      {children}
    </View>
  )
}

export type SettingsRowProps = {
  title: string
  subtitle?: string
  value?: string
  icon?: ImageLoader
  onPress?: () => void
  right?: ReactNode
  selected?: boolean
  navigation?: boolean
  danger?: boolean
  surface?: string
  last?: boolean
  divider?: boolean
  children?: ReactNode
}

export function SettingsRow({
  title,
  subtitle,
  value,
  icon,
  onPress,
  right,
  selected,
  navigation = false,
  danger = false,
  surface,
  last: _last = false,
  divider: _divider = true,
  children,
}: SettingsRowProps) {
  const colors = useColors()
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      pressScale={0.99}
      layout={{
        minHeight: 66,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        paddingHorizontal: 16,
        paddingVertical: 14,
      }}
      style={{
        background: selected ? alphaColor(colors.ink, 0.1) : (surface ?? colors.surface),
        cornerRadius: 6,
      }}
    >
      {icon ? (
        <View layout={{ width: 24, alignItems: 'center' }}>
          <Icon source={icon} size={20} color={colors.muted} />
        </View>
      ) : null}
      <View layout={{ flex: 1, gap: 4 }}>
        <Text
          weight={selected ? 'bold' : 'medium'}
          fontSize={15}
          color={danger ? colors.danger : colors.ink}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text weight="regular" fontSize={12} lineHeight={18} color={colors.muted}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text
          weight="medium"
          fontSize={12}
          color={colors.muted}
          numberOfLines={1}
          layout={{ maxWidth: '38%' }}
        >
          {value}
        </Text>
      ) : null}
      {children ??
        right ??
        (selected ? (
          <Icon source={checkIcon} size={18} color={colors.brand} />
        ) : navigation ? (
          <Icon source={chevronRight} size={20} color={colors.muted} />
        ) : null)}
    </Pressable>
  )
}
