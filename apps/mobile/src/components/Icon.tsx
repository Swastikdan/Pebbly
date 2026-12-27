import { Image } from 'nitro-ui-renderer'
import type { Image as NativeImage, ImageLoader } from 'nitro-ui-renderer/hybrids'
import closeIcon from '@/assets/icons/close.svg'
import pauseIcon from '@/assets/icons/pause.svg'
import playIcon from '@/assets/icons/play.svg'

// Resolve the transport controls before opening the player or populating the
// episode drawer so they can render without waiting behind remote artwork.
const controls = new Map<ImageLoader | NativeImage, NativeImage>()
for (const source of [closeIcon, pauseIcon, playIcon]) {
  void source
    .loadImage()
    .then((image) => controls.set(source, image))
    .catch(() => {})
}

export type IconProps = {
  source: ImageLoader | NativeImage
  size?: number
  color: string
}

export function Icon({ source, size = 20, color }: IconProps) {
  return (
    <Image
      image={controls.get(source) ?? source}
      resizeMode="contain"
      decodeSize="original"
      layout={{ width: size, height: size }}
      style={{ tintColor: color }}
    />
  )
}
