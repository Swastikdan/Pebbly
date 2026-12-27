import { Image, View } from 'nitro-ui-renderer'
import logo from '@/assets/brand/flux-beta-mark.svg'
import { useColors } from '@/theme'
import { Text } from '@/components/Text'

export function FluxMark({ size = 24 }: { size?: number }) {
  return (
    <Image
      image={logo}
      resizeMode="contain"
      decodeSize="original"
      layout={{ width: size, height: size }}
    />
  )
}

export function FluxLogo({ size = 24, showText = true }: { size?: number; showText?: boolean }) {
  const colors = useColors()
  return (
    <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <FluxMark size={size} />
      {showText ? (
        <Text weight="black" fontSize={size * 0.95} color={colors.ink}>
          Flux
        </Text>
      ) : null}
    </View>
  )
}
