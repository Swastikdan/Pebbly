import {
  List,
  View,
  createListDataSource,
  type ListItem,
  type ListRenderers,
} from 'nitro-ui-renderer'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Title } from '@/data/catalog'
import {
  GRID_COLUMNS,
  GRID_GAP,
  GRID_PADDING,
  GridCard,
  useGridCardWidth,
} from '@/components/MediaCard'
import { Pressable } from '@/components/Pressable'
import { PullToRefresh } from '@/components/PullToRefresh'
import { Text } from '@/components/Text'
import { useColors } from '@/theme'

export type PosterGridItem = {
  title: Title
  subtitle?: string
  progress?: number
  online?: boolean
  watched?: boolean
}

type GridRowData = {
  cells: PosterGridItem[]
  cardWidth: number
  onPress: (title: Title) => void
  onLongPress?: (title: Title) => void
  onAppear?: () => void
}

type GridFooterData = {
  remaining: number
  onLoadMore: () => void
}

type GridRowTypes = {
  row: GridRowData
  footer: GridFooterData
}

function itemEqual(a?: PosterGridItem, b?: PosterGridItem): boolean {
  if (!a || !b) return a === b
  return (
    a.title.id === b.title.id &&
    a.title.name === b.title.name &&
    a.title.year === b.title.year &&
    a.title.posterPath === b.title.posterPath &&
    a.title.backdropPath === b.title.backdropPath &&
    a.title.source === b.title.source &&
    a.subtitle === b.subtitle &&
    a.progress === b.progress &&
    a.online === b.online &&
    a.watched === b.watched
  )
}

function GridRowView({ data }: { data: GridRowData }) {
  const { cells, cardWidth, onPress, onLongPress, onAppear } = data
  const appearRef = useRef(onAppear)
  appearRef.current = onAppear
  const firstId = cells[0]?.title.id ?? ''
  useEffect(() => {
    if (!appearRef.current) return
    const frame = requestAnimationFrame(() => appearRef.current?.())
    return () => cancelAnimationFrame(frame)
  }, [firstId, Boolean(onAppear)])

  const fillers = Math.max(0, GRID_COLUMNS - cells.length)

  return (
    <View
      layout={{
        flexDirection: 'row',
        columnGap: GRID_GAP,
        paddingHorizontal: GRID_PADDING,
        paddingBottom: 14,
      }}
    >
      {cells.map((cell) => (
        <GridCard
          key={cell.title.id}
          title={cell.title}
          width={cardWidth}
          subtitle={cell.subtitle}
          progress={cell.progress}
          online={cell.online}
          watched={cell.watched}
          onPress={() => onPress(cell.title)}
          onLongPress={onLongPress ? () => onLongPress(cell.title) : undefined}
        />
      ))}
      {Array.from({ length: fillers }, (_, index) => (
        <View key={`empty-${index}`} layout={{ width: cardWidth }} />
      ))}
    </View>
  )
}

function GridFooterView({ data }: { data: GridFooterData }) {
  const colors = useColors()
  return (
    <View layout={{ paddingHorizontal: GRID_PADDING, paddingBottom: 16, alignItems: 'center' }}>
      <Pressable
        onPress={data.onLoadMore}
        layout={{ paddingHorizontal: 18, minHeight: 42, justifyContent: 'center' }}
        style={{ background: colors.surface, cornerRadius: 999 }}
      >
        <Text weight="medium" fontSize={13} color={colors.muted}>
          {`Load more (${data.remaining} remaining)`}
        </Text>
      </Pressable>
    </View>
  )
}

const renderers: ListRenderers<GridRowTypes> = {
  row: ({ item }) => <GridRowView data={item.data} />,
  footer: ({ item }) => <GridFooterView data={item.data} />,
}

function createGridSource() {
  return createListDataSource<GridRowTypes>({
    isContentEqualByType: {
      row: (before, after) =>
        before.data.cardWidth === after.data.cardWidth &&
        Boolean(before.data.onAppear) === Boolean(after.data.onAppear) &&
        before.data.cells.length === after.data.cells.length &&
        before.data.cells.every((cell, index) => itemEqual(cell, after.data.cells[index])),
      footer: (before, after) => before.data.remaining === after.data.remaining,
    },
  })
}

/** Recycled three-column poster grid with incremental infinite scrolling. */
export function PosterGridList({
  items,
  onPress,
  onLongPress,
  pageSize = 21,
  resetKey,
  onVisibleItemsChange,
  topPadding = 12,
  bottomPadding = 28,
  onRefresh,
  refreshing,
  refreshIndicatorTop = 10,
}: {
  items: PosterGridItem[]
  onPress: (title: Title) => void
  onLongPress?: (title: Title) => void
  pageSize?: number
  resetKey?: string
  onVisibleItemsChange?: (items: PosterGridItem[]) => void
  topPadding?: number
  bottomPadding?: number
  onRefresh?: () => void | Promise<unknown>
  refreshing?: boolean
  refreshIndicatorTop?: number
}) {
  const cardWidth = useGridCardWidth()
  const [source] = useState(createGridSource)
  const onPressRef = useRef(onPress)
  onPressRef.current = onPress
  const onLongPressRef = useRef(onLongPress)
  onLongPressRef.current = onLongPress
  const onVisibleRef = useRef(onVisibleItemsChange)
  onVisibleRef.current = onVisibleItemsChange

  const deduped = useMemo(() => {
    const result: PosterGridItem[] = []
    const seen = new Set<string>()
    for (const item of items) {
      if (seen.has(item.title.id)) continue
      seen.add(item.title.id)
      result.push(item)
    }
    return result
  }, [items])

  const [visibleCount, setVisibleCount] = useState(() =>
    Math.min(pageSize, deduped.length || pageSize),
  )
  const lastLoadedCountRef = useRef(0)

  useEffect(() => {
    lastLoadedCountRef.current = 0
    setVisibleCount(pageSize)
  }, [resetKey, pageSize])

  const clampedVisible = Math.min(visibleCount, deduped.length)
  const hasMore = clampedVisible < deduped.length
  const visibleSlice = useMemo(
    () => (hasMore ? deduped.slice(0, clampedVisible) : deduped),
    [deduped, clampedVisible, hasMore],
  )

  useEffect(() => {
    if (visibleSlice.length) onVisibleRef.current?.(visibleSlice)
  }, [visibleSlice])

  const loadMore = useCallback(() => {
    setVisibleCount((current) => {
      if (current >= deduped.length) return current
      if (lastLoadedCountRef.current === current) return current
      lastLoadedCountRef.current = current
      return Math.min(deduped.length, current + pageSize)
    })
  }, [deduped.length, pageSize])

  const rows = useMemo<ListItem<GridRowTypes>[]>(() => {
    const rowCount = Math.ceil(visibleSlice.length / GRID_COLUMNS)
    const triggerIndex = Math.max(0, rowCount - 1)
    const result: ListItem<GridRowTypes>[] = []
    for (let index = 0; index < visibleSlice.length; index += GRID_COLUMNS) {
      const rowIndex = index / GRID_COLUMNS
      const cells = visibleSlice.slice(index, index + GRID_COLUMNS)
      result.push({
        key: cells[0]!.title.id,
        type: 'row',
        data: {
          cells,
          cardWidth,
          onPress: (title) => onPressRef.current(title),
          onLongPress: onLongPressRef.current
            ? (title) => onLongPressRef.current?.(title)
            : undefined,
          onAppear: hasMore && rowIndex >= triggerIndex ? loadMore : undefined,
        },
      })
    }
    if (hasMore) {
      result.push({
        key: 'grid-footer',
        type: 'footer',
        data: {
          remaining: deduped.length - clampedVisible,
          onLoadMore: loadMore,
        },
      })
    }
    return result
  }, [visibleSlice, hasMore, loadMore, deduped.length, clampedVisible, cardWidth])

  useEffect(() => {
    source.replaceData(rows)
  }, [rows, source])

  useEffect(() => () => source.release(), [source])

  const list = (
    <List
      layout={{ flex: 1 }}
      estimatedItemSize={Math.round(cardWidth * 1.5) + 52}
      dataSource={source}
      renderers={renderers}
      contentPadding={{ top: topPadding, bottom: bottomPadding }}
      showsVerticalScrollIndicator={false}
    />
  )

  if (!onRefresh) return list

  return (
    <PullToRefresh onRefresh={onRefresh} refreshing={refreshing} indicatorTop={refreshIndicatorTop}>
      {list}
    </PullToRefresh>
  )
}
