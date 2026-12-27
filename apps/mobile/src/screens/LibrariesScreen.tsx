import { type StackNavigationProp, useNavigation } from 'nitro-ui-navigation'
import {
  ScrollView,
  ScrollViewContent,
  TextInput,
  useSafeAreaInsets,
  View,
} from 'nitro-ui-renderer'
import { useCallback, useEffect, useMemo, useState } from 'react'
import arrowUpDownIcon from '@/assets/icons/arrow-up-down.svg'
import calendarIcon from '@/assets/icons/calendar.svg'
import chevronRight from '@/assets/icons/chevron-right.svg'
import collectionsIcon from '@/assets/icons/collections.svg'
import filmIcon from '@/assets/icons/film.svg'
import folderIcon from '@/assets/icons/folder.svg'
import plusIcon from '@/assets/icons/plus.svg'
import slidersIcon from '@/assets/icons/sliders.svg'
import { ArtworkImage } from '@/components/ArtworkImage'
import { BottomSheet, SheetRow } from '@/components/BottomSheet'
import { PrimaryButton } from '@/components/Buttons'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { warmTitleArt } from '@/components/MediaCard'
import { Poster } from '@/components/Poster'
import { type PosterGridItem, PosterGridList } from '@/components/PosterGridList'
import { Pressable } from '@/components/Pressable'
import { PullToRefresh } from '@/components/PullToRefresh'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup } from '@/components/Settings'
import { SwipeTabBar, type SwipeTabOption, useTabSwipe } from '@/components/SwipeTabs'
import { Text } from '@/components/Text'
import { TitleContextMenu, type TitleContextTarget } from '@/components/TitleContextMenu'
import { getTitle, type Title } from '@/data/catalog'
import { triggerHaptic } from '@/haptics'
import { tmdbCollections } from '@/local-library'
import type { RootStackParamList } from '@/navigation'
import { useApp, usePlaybackProgress } from '@/state'
import { tabBarHeight, useTabSwitcher } from '@/tab-context'
import { useColors } from '@/theme'

type LibraryTab = 'all' | 'movies' | 'shows' | 'local' | 'collections'
type SortMode = 'recent' | 'name' | 'year' | 'rating'

type Stack = StackNavigationProp<RootStackParamList>

const tabOptions: SwipeTabOption<LibraryTab>[] = [
  { value: 'all', label: 'All' },
  { value: 'movies', label: 'Movies' },
  { value: 'shows', label: 'Shows' },
  { value: 'local', label: 'Local' },
  { value: 'collections', label: 'Collections' },
]

const sortOptions: { value: SortMode; label: string; short: string }[] = [
  { value: 'recent', label: 'Recently added', short: 'Recent' },
  { value: 'name', label: 'Name', short: 'Name' },
  { value: 'year', label: 'Year', short: 'Year' },
  { value: 'rating', label: 'Rating', short: 'Rating' },
]

export function LibrariesScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const contentBottomPadding = insets.bottom + tabBarHeight + 38
  const { activeTab, showTab } = useTabSwitcher()
  const {
    preferences,
    isHidden,
    isFamilyAllowed,
    familyRatingsLoading,
    syncPebbly,
    customCollections,
    createCollection,
    collectionsSynced,
    libraryCatalog: catalog,
    serverTmdbCollections,
    requestServerCollections,
    hydrateOnlineTitles,
    refreshLibrary,
    refreshServer,
  } = useApp()
  const { progressFor } = usePlaybackProgress()
  const [tab, setTab] = useState<LibraryTab>('all')
  useEffect(() => {
    if (activeTab === 'libraries' && tab === 'collections') requestServerCollections()
  }, [activeTab, requestServerCollections, tab])
  const [sort, setSort] = useState<SortMode>('recent')
  const [unwatchedOnly, setUnwatchedOnly] = useState(false)
  const [genre, setGenre] = useState<string | undefined>()
  const [maxRuntime, setMaxRuntime] = useState<number | undefined>()
  const [sheet, setSheet] = useState<'sort' | 'filter' | 'genre' | 'runtime' | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [collectionName, setCollectionName] = useState('')
  const [collectionLimit, setCollectionLimit] = useState(20)
  const [contextTarget, setContextTarget] = useState<TitleContextTarget | null>(null)
  const tabKeys = useMemo(() => tabOptions.map((option) => option.value), [])
  const { gestures: tabSwipeGestures, contentRef: tabContentRef } = useTabSwipe({
    tabs: tabKeys,
    value: tab,
    onChange: (nextTab) => {
      triggerHaptic('selection')
      setTab(nextTab)
    },
    enabled: !sheet && !createOpen,
  })

  const genreList = useMemo(
    () => [...new Set(catalog.flatMap((title) => title.genres))].sort(),
    [catalog],
  )

  const visible = useMemo(() => {
    const base = catalog.filter((title) =>
      tab === 'movies'
        ? title.kind === 'movie'
        : tab === 'shows'
          ? title.kind === 'series'
          : tab === 'local'
            ? title.source === 'local'
            : true,
    )
    const filtered = base
      .filter((title) => !isHidden(title.id) && isFamilyAllowed(title))
      .filter((title) => !genre || title.genres.includes(genre))
      .filter((title) => tab === 'shows' || !maxRuntime || title.runtime <= maxRuntime)
      .filter((title) => {
        if (!unwatchedOnly) return true
        const entry = progressFor(title.id)
        return !entry || entry.position / entry.duration < 0.95
      })
    return [...filtered].sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name)
      if (sort === 'year') return b.year - a.year
      if (sort === 'rating') return b.rating - a.rating
      return b.addedAt - a.addedAt
    })
  }, [tab, sort, unwatchedOnly, genre, maxRuntime, isHidden, isFamilyAllowed, progressFor, catalog])

  const open = useCallback(
    (title: Title) => {
      warmTitleArt(title)
      navigation.navigate('Title', { id: title.id })
    },
    [navigation],
  )
  const sortLabel = sortOptions.find((option) => option.value === sort)?.short ?? 'Recent'
  const filterCount = [genre, maxRuntime, unwatchedOnly].filter(Boolean).length
  const goHome = () => showTab('home')
  const automatic = useMemo(
    () =>
      tab === 'collections'
        ? tmdbCollections(catalog.filter((item) => !isHidden(item.id) && isFamilyAllowed(item)))
        : [],
    [tab, catalog, isHidden, isFamilyAllowed],
  )
  const custom = useMemo(() => {
    if (tab !== 'collections') return []
    return [...automatic, ...customCollections]
      .map((entry) => ({
        automatic: entry.id.startsWith('tmdb-'),
        id: entry.id,
        name: entry.name,
        count: entry.titleIds.length,
        cover: entry.titleIds.map(getTitle).find((title): title is Title => Boolean(title)),
        poster: undefined as string | undefined,
      }))
      .concat(
        serverTmdbCollections.map((entry) => ({
          ...entry,
          automatic: true,
          cover: undefined,
          poster: entry.poster,
        })),
      )
  }, [tab, automatic, customCollections, serverTmdbCollections])

  const gridItems = useMemo<PosterGridItem[]>(
    () =>
      visible.map((title) => {
        const entry = progressFor(title.id)
        return {
          title,
          progress: entry && entry.duration > 0 ? entry.position / entry.duration : undefined,
          online: title.source === 'online',
        }
      }),
    [visible, progressFor],
  )

  const handleVisibleItems = useCallback(
    (slice: PosterGridItem[]) => {
      if (activeTab !== 'libraries') return
      const missingIds = slice
        .filter(
          (entry) =>
            entry.title.source === 'online' &&
            (!entry.title.posterPath || /^(?:Movie|TV show) #\d+$/.test(entry.title.name)),
        )
        .map((entry) => entry.title.id)
      if (missingIds.length) hydrateOnlineTitles(missingIds)
    },
    [activeTab, hydrateOnlineTitles],
  )

  const gridResetKey = `${tab}:${sort}:${genre ?? ''}:${maxRuntime ?? ''}:${unwatchedOnly ? '1' : '0'}`
  const handleRefresh = useCallback(async () => {
    const tasks: Promise<unknown>[] = [syncPebbly()]
    if (preferences.source !== 'server') {
      tasks.push(refreshLibrary())
    }
    if (['all', 'server'].includes(preferences.source)) {
      tasks.push(refreshServer())
    }
    if (tab === 'collections') {
      requestServerCollections()
    }
    await Promise.allSettled(tasks)
  }, [preferences.source, refreshLibrary, refreshServer, requestServerCollections, syncPebbly, tab])
  const create = () => {
    const name = collectionName.trim()
    if (!name) return
    const id = createCollection(name)
    setCollectionName('')
    setCreateOpen(false)
    navigation.navigate('CustomCollection', { id })
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title="Libraries"
        onBack={goHome}
        right={
          <View layout={{ height: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => navigation.navigate('Calendar')}
              haptic="light"
              pressScale={0.92}
              layout={{
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
              }}
              style={{ background: colors.surface, cornerRadius: 999 }}
            >
              <Icon source={calendarIcon} size={18} color={colors.ink} />
            </Pressable>
            {tab !== 'collections' ? (
              <View
                layout={{ height: 44, flexDirection: 'row', alignItems: 'center' }}
                style={{ background: colors.surface, cornerRadius: 999 }}
              >
                <Pressable
                  onPress={() => setSheet('sort')}
                  haptic="light"
                  pressScale={0.96}
                  layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon source={arrowUpDownIcon} size={17} color={colors.ink} />
                </Pressable>
                <Pressable
                  onPress={() => setSheet('filter')}
                  haptic="light"
                  pressScale={0.96}
                  layout={{
                    height: 44,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    minWidth: 44,
                    justifyContent: 'center',
                    paddingHorizontal: 8,
                  }}
                >
                  <Icon source={slidersIcon} size={15} color={colors.ink} />
                  {filterCount ? (
                    <View
                      layout={{
                        height: 18,
                        minWidth: 18,
                        alignItems: 'center',
                        justifyContent: 'center',
                        paddingHorizontal: 4,
                      }}
                      style={{ background: colors.ink, cornerRadius: 999 }}
                    >
                      <Text weight="bold" fontSize={11} color={colors.canvas}>
                        {String(filterCount)}
                      </Text>
                    </View>
                  ) : null}
                </Pressable>
              </View>
            ) : null}
          </View>
        }
      />
      <View layout={{ flex: 1 }} gestureRecognizers={tabSwipeGestures}>
        <View layout={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <SwipeTabBar options={tabOptions} value={tab} onChange={setTab} />
        </View>

        <View ref={tabContentRef} layout={{ flex: 1 }}>
          {tab === 'collections' ? (
            <PullToRefresh
              onRefresh={handleRefresh}
              enabled={!sheet && !createOpen}
              indicatorTop={8}
            >
              <ScrollView
                layout={{ flex: 1 }}
                contentInsetAdjustmentBehavior="never"
                showsVerticalScrollIndicator={false}
              >
                <ScrollViewContent layout={{ paddingBottom: contentBottomPadding }}>
                  {custom.length ? (
                    <View layout={{ paddingHorizontal: 20, gap: 12 }}>
                      <SettingsGroup>
                        {custom.slice(0, collectionLimit).map((entry) => (
                          <Pressable
                            key={entry.id}
                            onPress={() =>
                              entry.automatic
                                ? navigation.navigate('Collection', { id: entry.id })
                                : navigation.navigate('CustomCollection', { id: entry.id })
                            }
                            layout={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 12,
                              paddingHorizontal: 14,
                              paddingVertical: 12,
                            }}
                            style={{ background: colors.surface, cornerRadius: 6 }}
                          >
                            {entry.cover ? (
                              <Poster title={entry.cover} width={44} height={64} radius={8} />
                            ) : entry.poster ? (
                              <View
                                layout={{ width: 44, height: 64, overflow: 'hidden' }}
                                style={{ cornerRadius: 8 }}
                              >
                                <ArtworkImage url={entry.poster} />
                              </View>
                            ) : (
                              <View
                                layout={{
                                  width: 44,
                                  height: 64,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                                style={{ background: colors.elevated, cornerRadius: 8 }}
                              >
                                <Icon source={folderIcon} size={20} color={colors.muted} />
                              </View>
                            )}
                            <View layout={{ flex: 1, gap: 2 }}>
                              <Text
                                weight="bold"
                                fontSize={15}
                                color={colors.ink}
                                numberOfLines={1}
                              >
                                {entry.name}
                              </Text>
                              <Text weight="regular" fontSize={12} color={colors.muted}>
                                {`${entry.count} ${entry.count === 1 ? 'title' : 'titles'} · ${entry.automatic ? 'TMDB' : 'Custom'}`}
                              </Text>
                            </View>
                            <Icon source={chevronRight} size={18} color={colors.muted} />
                          </Pressable>
                        ))}
                      </SettingsGroup>
                      {collectionLimit < custom.length ? (
                        <Pressable
                          onPress={() => setCollectionLimit((count) => count + 20)}
                          haptic="selection"
                          layout={{
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: 14,
                            borderWidth: 0.75,
                          }}
                          style={{
                            background: colors.surface,
                            borderColor: colors.line,
                            cornerRadius: 999,
                          }}
                        >
                          <Text weight="medium" fontSize={13} color={colors.ink}>
                            {`Show more collections (${custom.length - collectionLimit} remaining)`}
                          </Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => setCreateOpen(true)}
                        haptic="light"
                        layout={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          padding: 14,
                          borderWidth: 0.75,
                        }}
                        style={{
                          background: colors.elevated,
                          borderColor: colors.line,
                          cornerRadius: 999,
                        }}
                      >
                        <Icon source={plusIcon} size={16} color={colors.ink} />
                        <Text weight="bold" fontSize={14} color={colors.ink}>
                          New collection
                        </Text>
                      </Pressable>
                    </View>
                  ) : (
                    <View layout={{ paddingHorizontal: 20, paddingTop: 8, minHeight: 390 }}>
                      <EmptyState
                        icon={collectionsIcon}
                        title="No collections yet"
                        message="Franchise collections appear here automatically from TMDB. Create your own to group titles for a mood or a movie night."
                        action={{ label: 'Create collection', onPress: () => setCreateOpen(true) }}
                      />
                    </View>
                  )}
                </ScrollViewContent>
              </ScrollView>
            </PullToRefresh>
          ) : gridItems.length ? (
            <PosterGridList
              items={gridItems}
              pageSize={21}
              resetKey={gridResetKey}
              onVisibleItemsChange={handleVisibleItems}
              topPadding={4}
              bottomPadding={contentBottomPadding}
              onRefresh={handleRefresh}
              refreshIndicatorTop={8}
              onPress={open}
              onLongPress={(title) => setContextTarget({ title })}
            />
          ) : (
            <PullToRefresh
              onRefresh={handleRefresh}
              enabled={!sheet && !createOpen}
              indicatorTop={8}
            >
              <View
                layout={{ flex: 1, paddingHorizontal: 20, paddingBottom: contentBottomPadding }}
              >
                <EmptyState
                  icon={tab === 'local' ? folderIcon : filmIcon}
                  title={
                    filterCount
                      ? 'No titles match this filter'
                      : preferences.familyLevel !== 'off' && catalog.length
                        ? familyRatingsLoading
                          ? 'Checking age ratings…'
                          : 'Hidden by Kids & family'
                        : tab === 'local'
                          ? 'No local titles yet'
                          : 'Your library is empty'
                  }
                  message={
                    filterCount
                      ? 'Clear the filters to see every title again.'
                      : preferences.familyLevel !== 'off' && catalog.length
                        ? familyRatingsLoading
                          ? 'Fetching maturity ratings for your library.'
                          : 'Titles in your library are above the current limit or unrated.'
                        : tab === 'local'
                          ? 'Local files added from your device folders will appear here.'
                          : 'Add a media folder and Flux will bring your movies and shows together here.'
                  }
                  action={{
                    label: filterCount
                      ? 'Clear filters'
                      : preferences.familyLevel !== 'off' && catalog.length
                        ? 'Kids & family settings'
                        : 'Add media folder',
                    onPress: () => {
                      if (filterCount) {
                        setGenre(undefined)
                        setMaxRuntime(undefined)
                        setUnwatchedOnly(false)
                      } else if (preferences.familyLevel !== 'off' && catalog.length) {
                        navigation.navigate('SettingsPage', { page: 'family' })
                      } else {
                        navigation.navigate('SettingsPage', { page: 'folders' })
                      }
                    },
                  }}
                />
              </View>
            </PullToRefresh>
          )}
        </View>
      </View>

      <BottomSheet open={sheet === 'sort'} title="Sort by" onClose={() => setSheet(null)}>
        {sortOptions.map((option) => (
          <SheetRow
            key={option.value}
            label={option.label}
            role="radio"
            active={sort === option.value}
            onPress={() => {
              setSort(option.value)
              setSheet(null)
            }}
          />
        ))}
      </BottomSheet>

      <BottomSheet open={sheet === 'filter'} title="Filter" onClose={() => setSheet(null)}>
        <SheetRow label="Genre" value={genre ?? 'Any'} onPress={() => setSheet('genre')} />
        {tab !== 'shows' ? (
          <SheetRow
            label="Movie runtime"
            value={maxRuntime ? `Up to ${maxRuntime} min` : 'Any'}
            onPress={() => setSheet('runtime')}
          />
        ) : null}
        <SheetRow
          label="Unwatched only"
          role="switch"
          active={unwatchedOnly}
          onPress={() => setUnwatchedOnly((value) => !value)}
        />
        {filterCount ? (
          <View layout={{ paddingTop: 8 }}>
            <PrimaryButton
              label="Clear filters"
              onPress={() => {
                setGenre(undefined)
                setMaxRuntime(undefined)
                setUnwatchedOnly(false)
                setSheet(null)
              }}
            />
          </View>
        ) : null}
      </BottomSheet>

      <BottomSheet
        open={sheet === 'genre'}
        title="Genre"
        scrollable={genreList.length > 5}
        onClose={() => setSheet('filter')}
      >
        <View layout={{ paddingBottom: 8 }}>
          <SheetRow
            label="Any genre"
            role="radio"
            active={!genre}
            onPress={() => {
              setGenre(undefined)
              setSheet('filter')
            }}
          />
          {genreList.map((value) => (
            <SheetRow
              key={value}
              label={value}
              role="radio"
              active={genre === value}
              onPress={() => {
                setGenre(value)
                setSheet('filter')
              }}
            />
          ))}
        </View>
      </BottomSheet>

      <BottomSheet
        open={sheet === 'runtime'}
        title="Movie runtime"
        onClose={() => setSheet('filter')}
      >
        <View layout={{ paddingBottom: 8 }}>
          <SheetRow
            label="Any runtime"
            role="radio"
            active={!maxRuntime}
            onPress={() => {
              setMaxRuntime(undefined)
              setSheet('filter')
            }}
          />
          {[60, 90, 120, 150].map((value) => (
            <SheetRow
              key={value}
              label={`Up to ${value} minutes`}
              role="radio"
              active={maxRuntime === value}
              onPress={() => {
                setMaxRuntime(value)
                setSheet('filter')
              }}
            />
          ))}
        </View>
      </BottomSheet>

      <BottomSheet open={createOpen} title="New collection" onClose={() => setCreateOpen(false)}>
        <View layout={{ paddingHorizontal: 14, paddingBottom: 10 }}>
          <View
            layout={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 14 }}
            style={{ background: colors.surface, cornerRadius: 14 }}
          >
            <TextInput
              placeholder="Collection name"
              defaultValue={collectionName}
              onBeforeTextChange={
                collectionsSynced ? ({ proposedText }) => proposedText.slice(0, 50) : undefined
              }
              onTextChanged={(change) => setCollectionName(change.text)}
              layout={{ minHeight: 52 }}
            />
          </View>
        </View>
        <View layout={{ paddingHorizontal: 14, paddingBottom: 8 }}>
          <PrimaryButton label="Create" onPress={create} disabled={!collectionName.trim()} />
        </View>
      </BottomSheet>
      <TitleContextMenu target={contextTarget} onClose={() => setContextTarget(null)} />
    </View>
  )
}
