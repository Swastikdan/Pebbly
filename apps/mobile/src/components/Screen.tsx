import { View, useSafeAreaInsets } from 'nitro-ui-renderer'
import type { ReactNode } from 'react'
import chevronLeft from '@/assets/icons/chevron-left.svg'
import { useColors } from '@/theme'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'

function HeaderTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  const colors = useColors()
  const compact = title.length >= 8
  return (
    <View layout={{ flex: 1, gap: 4 }}>
      <Text
        weight="black"
        fontSize={compact ? 26 : 30}
        lineHeight={36}
        numberOfLines={2}
        color={colors.ink}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text weight="regular" fontSize={13} lineHeight={18} numberOfLines={2} color={colors.muted}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  )
}

export function PageHeader({
  title,
  subtitle,
  onBack,
  right,
}: {
  title: string
  subtitle?: string
  onBack: () => void
  right?: ReactNode
}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View
      layout={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingTop: insets.top + 18,
        paddingHorizontal: 20,
        paddingBottom: 12,
        gap: 8,
      }}
      style={{ background: colors.canvas }}
    >
      <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 2 }}>
        <Pressable
          onPress={onBack}
          haptic="light"
          pressScale={0.9}
          pressOpacity={0.72}
          layout={{
            width: 48,
            height: 48,
            marginLeft: -10,
            marginTop: -6,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon source={chevronLeft} size={26} color={colors.ink} />
        </Pressable>
        <HeaderTitle title={title} subtitle={subtitle} />
      </View>
      {right ? (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '45%' }}>
          {right}
        </View>
      ) : null}
    </View>
  )
}

export function TabHeader({
  title,
  subtitle,
  right,
  onBack,
}: {
  title: string
  subtitle?: string
  right?: ReactNode
  onBack?: () => void
}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  return (
    <View
      layout={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingTop: insets.top + 18,
        paddingHorizontal: 20,
        paddingBottom: 12,
        gap: 8,
      }}
      style={{ background: colors.canvas }}
    >
      <View layout={{ flex: 1, flexDirection: 'row', alignItems: 'flex-start', gap: 2 }}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            haptic="light"
            pressScale={0.9}
            pressOpacity={0.72}
            layout={{
              width: 48,
              height: 48,
              marginLeft: -10,
              marginTop: -6,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon source={chevronLeft} size={26} color={colors.ink} />
          </Pressable>
        ) : null}
        <HeaderTitle title={title} subtitle={subtitle} />
      </View>
      {right ? (
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '45%' }}>
          {right}
        </View>
      ) : null}
    </View>
  )
}
