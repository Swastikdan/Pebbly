import { View } from 'nitro-ui-renderer'
import checkIcon from '@/assets/icons/check.svg'
import filmIcon from '@/assets/icons/film.svg'
import globeIcon from '@/assets/icons/globe.svg'
import tvIcon from '@/assets/icons/tv.svg'
import { backdropUrl, posterUrl } from '@/remote-image'
import { gradient, rgba, useColors } from '@/theme'
import { ArtworkImage } from '@/components/ArtworkImage'
import { useApp } from '@/state'
import { watchStatusOption } from '@/watchlist'
import { Icon } from '@/components/Icon'
import { Text } from '@/components/Text'

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }

export function Poster({
  title,
  path,
  width,
  height,
  aspectRatio,
  radius = 8,
  progress,
  recyclingKey,
  overlay,
  online = false,
  watched = false,
  showBadge,
}: {
  title: { id: string; name: string; posterPath: string; backdropPath?: string; kind?: 'movie' | 'series' }
  /** Override the title poster, for example with an episode still. */
  path?: string | null
  width?: number
  height?: number
  aspectRatio?: number
  radius?: number
  progress?: number
  recyclingKey?: string
  overlay?: boolean
  /** Hybrid sources mark online titles with a globe. */
  online?: boolean
  watched?: boolean
  showBadge?: boolean
}) {
  const colors = useColors()
  const { watchStatusFor } = useApp()
  const watchStatus = watchStatusFor(title.id)
  const status = watchStatus ? watchStatusOption(watchStatus) : null
  const badgeVisible = showBadge ?? (width === undefined || width >= 80)
  const art = path ?? (title.posterPath || title.backdropPath)
  return (
    <View
      layout={{
        width: width ?? '100%',
        height,
        aspectRatio: height ? undefined : (aspectRatio ?? 2 / 3),
        overflow: 'hidden',
      }}
      style={{ background: colors.elevated, cornerRadius: radius }}
    >
      {art ? (
        <ArtworkImage
          url={art === title.backdropPath ? backdropUrl(art) : posterUrl(art)}
          recyclingKey={recyclingKey ?? title.id}
          fallback={
            <View layout={{ ...fill, alignItems: 'center', justifyContent: 'center' }}>
              <Icon
                source={title.kind === 'series' ? tvIcon : filmIcon}
                size={28}
                color={colors.muted}
              />
            </View>
          }
        />
      ) : (
        <View layout={{ ...fill, alignItems: 'center', justifyContent: 'center' }}>
          <Icon
            source={title.kind === 'series' ? tvIcon : filmIcon}
            size={28}
            color={colors.muted}
          />
        </View>
      )}
      {overlay ? (
        <View
          layout={fill}
          style={{ background: gradient([rgba('#000000', 0), rgba('#000000', 0.55)]) }}
        />
      ) : null}
      {badgeVisible && (status || watched) ? (
        <View
          layout={{
            position: 'absolute',
            top: 6,
            right: 6,
            maxWidth: '88%',
            height: 20,
            paddingHorizontal: 7,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}
          style={{ background: colors.brand, cornerRadius: 6 }}
        >
          <Icon source={status?.icon ?? checkIcon} size={11} color={colors.onBrand} />
          <Text
            weight="bold"
            fontSize={9.5}
            lineHeight={12}
            color={colors.onBrand}
            numberOfLines={1}
            layout={{ flexShrink: 1 }}
          >
            {status?.label ?? 'Seen'}
          </Text>
        </View>
      ) : null}
      {badgeVisible && online ? (
        <View
          layout={{
            position: 'absolute',
            bottom: progress !== undefined && progress > 0 ? 10 : 6,
            right: 6,
            maxWidth: '88%',
            height: 20,
            paddingHorizontal: 7,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            borderWidth: 0.75,
          }}
          style={{
            background: 'rgba(20, 20, 20, 0.88)',
            borderColor: colors.line,
            cornerRadius: 6,
          }}
        >
          <Icon source={globeIcon} size={11} color={colors.ink} />
          <Text
            weight="bold"
            fontSize={9.5}
            lineHeight={12}
            color={colors.ink}
            numberOfLines={1}
            layout={{ flexShrink: 1 }}
          >
            Online
          </Text>
        </View>
      ) : null}
      {progress !== undefined && progress > 0 ? (
        <View
          layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 4 }}
          style={{ background: 'rgba(0,0,0,0.4)' }}
        >
          <View
            layout={{ height: 4, width: `${Math.min(100, Math.max(0, progress * 100))}%` }}
            style={{ background: colors.brand }}
          />
        </View>
      ) : null}
    </View>
  )
}
