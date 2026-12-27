import {
  List,
  View,
  createListDataSource,
  type ListItem,
  type ListRenderers,
} from 'nitro-ui-renderer'
import { useEffect, useMemo, useRef, useState } from 'react'
import chevronRight from '@/assets/icons/chevron-right.svg'
import playIcon from '@/assets/icons/play.svg'
import type { Episode, Title } from '@/data/catalog'
import { useColors } from '@/theme'
import { Icon } from '@/components/Icon'
import {
  CARD_META_LINE_HEIGHT,
  CARD_TITLE_LINE_HEIGHT,
  GRID_GAP,
  MediaCard,
  WideCard,
  useGridCardWidth,
  warmTitleArt,
} from '@/components/MediaCard'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'

export type RailItem = {
  title: Title
  label?: string
  progress?: number
  action?: 'open' | 'play'
  season?: number
  episode?: number
  episodeInfo?: Episode
}

type CellItem = RailItem & {
  onPress: () => void
  onLongPress?: () => void
  cardWidth: number
}

type RowTypes = {
  poster: CellItem
  wide: CellItem
  continue: CellItem
}

const WIDE_CARD_WIDTH = 212

function PosterCell({ item }: { item: CellItem }) {
  return (
    <View layout={{ paddingRight: GRID_GAP }}>
      <MediaCard
        title={item.title}
        width={item.cardWidth}
        progress={item.progress}
        subtitle={item.label}
        online={item.title.source === 'online'}
        onPress={item.onPress}
        onLongPress={item.onLongPress}
      />
    </View>
  )
}

function WideCell({ item }: { item: CellItem }) {
  return (
    <View layout={{ paddingRight: GRID_GAP }}>
      <WideCard
        title={item.title}
        width={WIDE_CARD_WIDTH}
        label={item.label}
        progress={item.progress}
        online={item.title.source === 'online'}
        onPress={item.onPress}
        onLongPress={item.onLongPress}
      />
    </View>
  )
}

function ContinueCell({ item }: { item: CellItem }) {
  return (
    <View layout={{ paddingRight: GRID_GAP }}>
      <WideCard
        title={item.title}
        width={WIDE_CARD_WIDTH}
        label={item.label}
        progress={item.progress}
        episode={item.episodeInfo ? { stillPath: item.episodeInfo.stillPath } : undefined}
        onPress={item.onPress}
        onLongPress={item.onLongPress}
      />
    </View>
  )
}

const renderers: ListRenderers<RowTypes> = {
  poster: ({ item }) => <PosterCell item={item.data} />,
  wide: ({ item }) => <WideCell item={item.data} />,
  continue: ({ item }) => <ContinueCell item={item.data} />,
}

const equal = (before: { data: CellItem }, after: { data: CellItem }) => {
  const a = before.data
  const b = after.data
  return (
    a.title.id === b.title.id &&
    a.title.name === b.title.name &&
    a.title.year === b.title.year &&
    a.title.kind === b.title.kind &&
    a.title.posterPath === b.title.posterPath &&
    a.title.backdropPath === b.title.backdropPath &&
    a.title.source === b.title.source &&
    a.title.genres[0] === b.title.genres[0] &&
    a.progress === b.progress &&
    a.label === b.label &&
    a.action === b.action &&
    a.season === b.season &&
    a.episode === b.episode &&
    a.episodeInfo?.id === b.episodeInfo?.id &&
    a.episodeInfo?.stillPath === b.episodeInfo?.stillPath &&
    a.cardWidth === b.cardWidth
  )
}

function createSource() {
  return createListDataSource<RowTypes>({
    isContentEqualByType: { poster: equal, wide: equal, continue: equal },
  })
}

export function CatalogRow({
  title,
  items,
  variant = 'poster',
  onOpen,
  onPlay,
  onLongPress,
  onSeeAll,
  continueWatching = false,
}: {
  title: string
  items: RailItem[]
  variant?: 'poster' | 'wide' | 'continue'
  onOpen: (title: Title) => void
  onPlay?: (title: Title, season?: number, episode?: number) => void
  onLongPress?: (item: RailItem) => void
  onSeeAll?: () => void
  continueWatching?: boolean
}) {
  const colors = useColors()
  const cardWidth = useGridCardWidth()
  const [source] = useState(createSource)
  const onOpenRef = useRef(onOpen)
  onOpenRef.current = onOpen
  const onPlayRef = useRef(onPlay)
  onPlayRef.current = onPlay
  const onLongPressRef = useRef(onLongPress)
  onLongPressRef.current = onLongPress

  useEffect(() => {
    for (const item of items.slice(0, 6)) {
      warmTitleArt(item.title)
    }
  }, [items])

  const data = useMemo<ListItem<RowTypes>[]>(() => {
    const seen = new Set<string>()
    const result: ListItem<RowTypes>[] = []
    for (const item of items) {
      const key = `${variant}-${item.title.id}-${item.episodeInfo?.id ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      result.push({
        key,
        type: variant,
        data: {
          ...item,
          onPress: () => {
            if (item.action === 'play' && onPlayRef.current) {
              onPlayRef.current(item.title, item.season, item.episode)
            } else {
              onOpenRef.current(item.title)
            }
          },
          onLongPress: onLongPressRef.current ? () => onLongPressRef.current?.(item) : undefined,
          cardWidth,
        },
      })
    }
    return result
  }, [cardWidth, items, variant])

  useEffect(() => {
    source.replaceData(data)
  }, [data, source])

  useEffect(() => () => source.release(), [source])

  const textBlockHeight = 6 + CARD_TITLE_LINE_HEIGHT + CARD_META_LINE_HEIGHT + 12
  const height =
    variant === 'poster'
      ? Math.round(cardWidth * 1.5) + textBlockHeight
      : Math.round(WIDE_CARD_WIDTH * (9 / 16)) + textBlockHeight

  return (
    <View layout={{ marginBottom: 20, gap: 6 }}>
      <Pressable
        onPress={() => onSeeAll?.()}
        haptic="selection"
        disabled={!onSeeAll}
        layout={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          alignSelf: 'flex-start',
          paddingHorizontal: 20,
          paddingVertical: 6,
          minHeight: 40,
        }}
      >
        {continueWatching ? (
          <View
            layout={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}
            style={{ background: colors.brand, cornerRadius: 999 }}
          >
            <Icon source={playIcon} size={12} color={colors.onBrand} />
          </View>
        ) : null}
        <Text weight="bold" fontSize={16} color={colors.ink}>
          {title}
        </Text>
        {onSeeAll ? <Icon source={chevronRight} size={16} color={colors.ink} /> : null}
      </Pressable>
      <List
        horizontal
        layout={{ height, flex: 0 }}
        estimatedItemSize={variant === 'poster' ? cardWidth + GRID_GAP : WIDE_CARD_WIDTH + GRID_GAP}
        dataSource={source}
        renderers={renderers}
        contentPadding={{ left: 20, right: 20 }}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  )
}
