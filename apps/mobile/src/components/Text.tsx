import { Text as NativeText, type TextProps } from 'nitro-ui-renderer'
import { fonts, useColors } from '@/theme'

export type AppTextProps = Omit<TextProps, 'font' | 'fontWeight'> & {
  weight?: 'regular' | 'medium' | 'bold' | 'black'
  tone?: 'default' | 'muted' | 'quiet'
}

export function Text({ weight = 'regular', tone = 'default', color, ...props }: AppTextProps) {
  const colors = useColors()
  const toneColor = tone === 'muted' ? colors.muted : tone === 'quiet' ? colors.quiet : colors.ink
  return <NativeText font={fonts[weight]} color={color ?? toneColor} {...props} />
}
