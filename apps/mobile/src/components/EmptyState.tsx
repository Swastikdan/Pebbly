import { View } from 'nitro-ui-renderer'
import type { ImageLoader } from 'nitro-ui-renderer/hybrids'
import { useColors } from '@/theme'
import { PrimaryButton, SecondaryButton } from '@/components/Buttons'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'

export function EmptyState({
  icon,
  title,
  message,
  action,
}: {
  icon?: ImageLoader
  title: string
  message?: string
  action?: { label: string; onPress: () => void; primary?: boolean }
}) {
  const colors = useColors()
  return (
    <View
      layout={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        paddingVertical: 40,
        gap: 8,
      }}
    >
      {icon ? (
        <View
          layout={{
            width: 64,
            height: 64,
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 8,
          }}
          style={{ background: colors.surface, cornerRadius: 999 }}
        >
          <Icon source={icon} size={28} color={colors.muted} />
        </View>
      ) : null}
      <Text weight="bold" fontSize={24} lineHeight={30} textAlign="center" color={colors.ink}>
        {title}
      </Text>
      {message ? (
        <Text
          weight="regular"
          fontSize={14}
          lineHeight={21}
          textAlign="center"
          color={colors.muted}
        >
          {message}
        </Text>
      ) : null}
      {action ? (
        <View layout={{ marginTop: 16, minWidth: 170 }}>
          {action.primary === false ? (
            <SecondaryButton label={action.label} onPress={action.onPress} />
          ) : (
            <PrimaryButton label={action.label} onPress={action.onPress} />
          )}
        </View>
      ) : null}
    </View>
  )
}
