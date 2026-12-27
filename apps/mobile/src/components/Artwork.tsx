import { View } from 'nitro-ui-renderer'
import type { ReactNode } from 'react'
import { posterUrl } from '@/remote-image'
import { useColors } from '@/theme'
import { ArtworkImage } from '@/components/ArtworkImage'

/** A TMDB image path painted edge to edge, with a quiet surface behind it. */
export function Artwork({
  path,
  size = 'original',
  radius = 0,
  children,
}: {
  path: string | null | undefined
  size?: 'w342' | 'w500' | 'w780' | 'w1280' | 'original'
  radius?: number
  children?: ReactNode
}) {
  const colors = useColors()
  return (
    <View
      layout={{ overflow: 'hidden', flex: 1 }}
      style={{ background: colors.surface, cornerRadius: radius }}
    >
      {path ? <ArtworkImage url={posterUrl(path, size)} /> : null}
      {children}
    </View>
  )
}
