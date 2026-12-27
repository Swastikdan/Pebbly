import { View } from 'nitro-ui-renderer'
import alertIcon from '@/assets/icons/alert-triangle.svg'
import { alphaColor, useColors } from '@/theme'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'

export function Notice({
  message,
  tone = 'neutral',
}: {
  message: string
  tone?: 'neutral' | 'danger'
}) {
  const colors = useColors()
  return (
    <View
      layout={{
        flexDirection: 'row',
        gap: 12,
        padding: 14,
        alignItems: 'center',
        borderWidth: 0.75,
      }}
      style={{
        background: tone === 'danger' ? alphaColor(colors.danger, 0.12) : colors.surface,
        borderColor: tone === 'danger' ? alphaColor(colors.danger, 0.35) : colors.line,
        cornerRadius: 20,
      }}
    >
      <View
        layout={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
        style={{
          background: tone === 'danger' ? alphaColor(colors.danger, 0.18) : colors.elevated,
          cornerRadius: 999,
        }}
      >
        <Icon
          source={alertIcon}
          size={16}
          color={tone === 'danger' ? colors.danger : colors.muted}
        />
      </View>
      <Text
        weight="regular"
        fontSize={13}
        lineHeight={19}
        color={tone === 'danger' ? colors.ink : colors.muted}
        layout={{ flex: 1 }}
      >
        {message}
      </Text>
    </View>
  )
}
