import { Linking } from 'nitro-ui-core'
import { pebblyAction } from '@/pebbly'
import { useQuery } from '@tanstack/react-query'
import { Platform } from 'nitro-ui-core'
import {
  AnimationCurve,
  List,
  PanGestureRecognizer,
  View,
  createListDataSource,
  useSafeAreaInsets,
  type Animator,
  type ListItem,
  type ListRenderers,
  type ViewRef,
} from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import arrowUpDownIcon from '@/assets/icons/arrow-up-down.svg'
import bookmarkIcon from '@/assets/icons/bookmark.svg'
import checkIcon from '@/assets/icons/check.svg'
import chevronDownIcon from '@/assets/icons/chevron-down.svg'
import closeIcon from '@/assets/icons/close.svg'
import cloudIcon from '@/assets/icons/cloud.svg'
import collectionsIcon from '@/assets/icons/collections.svg'
import downloadIcon from '@/assets/icons/download.svg'
import eyeOffIcon from '@/assets/icons/eye-off.svg'
import filmIcon from '@/assets/icons/film.svg'
import lockIcon from '@/assets/icons/lock.svg'
import arrowLeft from '@/assets/icons/arrow-left.svg'
import chevronLeft from '@/assets/icons/chevron-left.svg'
import chevronRight from '@/assets/icons/chevron-right.svg'
import moreIcon from '@/assets/icons/more.svg'
import pauseIcon from '@/assets/icons/pause.svg'
import playIcon from '@/assets/icons/play.svg'
import plusIcon from '@/assets/icons/plus.svg'
import searchIcon from '@/assets/icons/search.svg'
import slidersIcon from '@/assets/icons/sliders.svg'
import starIcon from '@/assets/icons/star.svg'
import trashIcon from '@/assets/icons/trash.svg'
import { BottomSheet } from '@/components/BottomSheet'
import { CenterMenuModal } from '@/components/CenterMenuModal'
import {
  Button,
  ButtonGroup,
  CircleButton,
  Chip,
  PrimaryButton,
  SecondaryButton,
} from '@/components/Buttons'
import { EmptyState } from '@/components/EmptyState'
import { FactBar } from '@/components/FactBar'
import {
  anchorOf,
  FloatingMenu,
  FloatingMenuItem,
  type MenuAnchor,
} from '@/components/FloatingMenu'
import { ArtworkImage, TitleLogo } from '@/components/ArtworkImage'
import { Icon } from '@/components/Icon'
import {
  GRID_GAP,
  GRID_PADDING,
  GridCard,
  useGridCardWidth,
  warmTitleArt,
} from '@/components/MediaCard'
import { Notice } from '@/components/Notice'
import { Poster } from '@/components/Poster'
import { FluxSpinner, PullToRefresh } from '@/components/PullToRefresh'
import { SkeletonBlock } from '@/components/Skeleton'
import { Pressable } from '@/components/Pressable'
import { SettingsGroup, SettingsRow, SettingsSectionLabel } from '@/components/Settings'
import {
  SwipeTabBar,
  TabContentTransition,
  TabSwipeArea,
  useTabSwipeController,
  type SwipeTabOption,
  type TabSwipeController,
} from '@/components/SwipeTabs'
import { Text } from '@/components/Text'
import { TitleContextMenu, type TitleContextTarget } from '@/components/TitleContextMenu'
import { TopFade } from '@/components/TopFade'
import { EpisodeRowSkeleton, TitleSkeleton } from '@/components/TitleSkeleton'
import {
  episodesFor,
  mergeHybridEpisodes,
  mergeHybridSeasons,
  getTitle,
  relatedTitles,
  mediaKey,
  registerOnlineTitle,
  titleHasFile,
  uniqueTitles,
  totalEpisodes,
  type SeasonInfo,
  type Title,
} from '@/data/catalog'
import type { RootStackParamList } from '@/navigation'
import { downloadPercent, offlineDownloadFor, offlineDownloadsForTitle } from '@/offline-downloads'
import {
  fetchOnlineCollection,
  fetchOnlineRecommendations,
  getMetadataPreferences,
  loadOnlineArtwork,
  loadOnlineTitle,
  loadOnlineSeason,
  loadPersonDetails,
  onlineId,
  parseOnlineId,
  type PersonDetails,
} from '@/online'
import { openTrailer } from '@/trailer'
import { queryClient, queryKeys } from '@/query'
import { queueServerDownload, type OfflineDownload } from '@/server/downloads'
import { cachedServerDetail, loadServerDetail } from '@/server/catalog'
import {
  artworkColor,
  artworkPalette,
  backdropUrl,
  heroArtwork,
  cachedArtworkColor,
  posterUrl,
  type ArtworkPalette,
} from '@/remote-image'
import { useApp, usePlaybackProgress } from '@/state'
import { triggerHaptic } from '@/haptics'
import { localTitleDeleteTargets, nativeLibrary } from '@/local-library'
import {
  alphaColor,
  artworkFadeToCanvas,
  gradient,
  minutesLabel,
  rgba,
  useColors,
  shadows,
} from '@/theme'
import {
  noMoodIcon,
  watchMoodOption,
  watchMoodOptions,
  watchStatusOption,
  watchStatusOptions,
  type WatchMood,
  type WatchStatus,
} from '@/watchlist'

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }

type Stack = StackNavigationProp<RootStackParamList>
type DetailTab = 'episodes' | 'collection' | 'more' | 'details'

type EpisodeSummary = {
  id: string
  season: number
  episode: number
  name: string
  overview: string
  runtime: number
  stillPath: string
}

type TitleCellTypes = {
  header: { version: string; render: () => React.ReactNode }
  episode: {
    episode: EpisodeSummary
    progressValue: number
    isWatched: boolean
    selecting: boolean
    isSelected: boolean
    downloadStatus?: 'queued' | 'downloading' | 'paused' | 'completed' | 'failed'
    downloadPercent: number
    onPauseDownload?: () => void
    onResumeDownload?: () => void
    onCancelDownload?: () => void
    onRowPress?: () => void
    onRowLongPress: () => void
  }
  episodesStatus: { status: 'loading' | 'retry' | 'empty'; season: number; onRetry: () => void }
  collectionHeader: { name: string; count: number }
  moreRow: { items: Title[]; onPress: (item: Title) => void; onLongPress: (item: Title) => void }
  moreStatus: { loading: boolean; error: boolean; emptyLabel: string; onRetry?: () => void }
  details: { version: string; render: () => React.ReactNode }
}

const TitleSwipeContext = createContext<TabSwipeController<DetailTab> | null>(null)

function TitleSwipeRow({ children }: { children: React.ReactNode }) {
  const controller = useContext(TitleSwipeContext)
  return controller ? (
    <TabSwipeArea controller={controller}>{children}</TabSwipeArea>
  ) : (
    <>{children}</>
  )
}

const titleRenderers: ListRenderers<TitleCellTypes> = {
  header: ({ item }) => item.data.render(),
  episode: ({ item }) => (
    <TitleSwipeRow>
      <EpisodeListRow data={item.data} />
    </TitleSwipeRow>
  ),
  episodesStatus: ({ item }) => (
    <TitleSwipeRow>
      <EpisodesStatusRow data={item.data} />
    </TitleSwipeRow>
  ),
  collectionHeader: ({ item }) => (
    <TitleSwipeRow>
      <CollectionHeaderRow data={item.data} />
    </TitleSwipeRow>
  ),
  moreRow: ({ item }) => (
    <TitleSwipeRow>
      <MoreRow data={item.data} />
    </TitleSwipeRow>
  ),
  moreStatus: ({ item }) => (
    <TitleSwipeRow>
      <MoreStatusRow data={item.data} />
    </TitleSwipeRow>
  ),
  details: ({ item }) => <TitleSwipeRow>{item.data.render()}</TitleSwipeRow>,
}

function createTitleDataSource() {
  return createListDataSource<TitleCellTypes>({
    isContentEqualByType: {
      header: (a, b) => a.data.version === b.data.version,
      episode: (a, b) => {
        const x = a.data
        const y = b.data
        return (
          x.episode.id === y.episode.id &&
          x.episode.name === y.episode.name &&
          x.episode.overview === y.episode.overview &&
          x.episode.stillPath === y.episode.stillPath &&
          x.episode.runtime === y.episode.runtime &&
          x.episode.season === y.episode.season &&
          x.episode.episode === y.episode.episode &&
          x.progressValue === y.progressValue &&
          x.isWatched === y.isWatched &&
          Boolean(x.onRowPress) === Boolean(y.onRowPress) &&
          x.selecting === y.selecting &&
          x.isSelected === y.isSelected &&
          Boolean(x.onPauseDownload) === Boolean(y.onPauseDownload) &&
          Boolean(x.onResumeDownload) === Boolean(y.onResumeDownload) &&
          Boolean(x.onCancelDownload) === Boolean(y.onCancelDownload) &&
          x.downloadStatus === y.downloadStatus &&
          x.downloadPercent === y.downloadPercent
        )
      },
      episodesStatus: (a, b) => a.data.status === b.data.status && a.data.season === b.data.season,
      collectionHeader: (a, b) => a.data.name === b.data.name && a.data.count === b.data.count,
      moreRow: (a, b) =>
        a.data.items.length === b.data.items.length &&
        a.data.items.every((item, index) => {
          const other = b.data.items[index]
          return (
            other != null &&
            item.id === other.id &&
            item.name === other.name &&
            item.year === other.year &&
            item.posterPath === other.posterPath &&
            item.backdropPath === other.backdropPath &&
            item.source === other.source
          )
        }),
      moreStatus: (a, b) =>
        a.data.loading === b.data.loading &&
        a.data.error === b.data.error &&
        a.data.emptyLabel === b.data.emptyLabel,
      details: (a, b) => a.data.version === b.data.version,
    },
  })
}

function EpisodeListRow({ data }: { data: TitleCellTypes['episode'] }) {
  const colors = useColors()
  const {
    episode,
    progressValue,
    isWatched,
    selecting,
    isSelected,
    downloadStatus,
    downloadPercent: percent,
    onPauseDownload,
    onResumeDownload,
    onCancelDownload,
    onRowPress,
    onRowLongPress,
  } = data
  const isActiveDownload =
    downloadStatus === 'queued' || downloadStatus === 'downloading' || downloadStatus === 'paused'
  const overlayRef = useRef<ViewRef>(null)
  const overlayAnimRef = useRef<Animator | null>(null)

  useEffect(() => {
    const node = overlayRef.current
    overlayAnimRef.current?.stopAnimation(true)
    overlayAnimRef.current = null
    if (!node || downloadStatus !== 'downloading') {
      if (node) node.opacity = 1
      return
    }
    let live = true
    let dim = true
    let timer: ReturnType<typeof setTimeout> | null = null
    const pulse = () => {
      if (!live) return
      const anim = node.animate(0.75, AnimationCurve.EaseInOut, () => {
        node.opacity = dim ? 0.55 : 1
      })
      dim = !dim
      overlayAnimRef.current = anim
      anim.startAnimation()
      timer = setTimeout(pulse, 780)
    }
    pulse()
    return () => {
      live = false
      if (timer) clearTimeout(timer)
      overlayAnimRef.current?.stopAnimation(true)
      overlayAnimRef.current = null
    }
  }, [downloadStatus])

  return (
    <View layout={{ paddingHorizontal: 20, paddingBottom: 8 }}>
      <View
        layout={{
          flexDirection: 'row',
          gap: 10,
          alignItems: 'center',
          padding: 10,
          overflow: 'hidden',
          borderWidth: selecting && isSelected ? 1.5 : undefined,
        }}
        style={{
          background: selecting && isSelected ? alphaColor(colors.brand, 0.14) : colors.surface,
          borderColor: selecting && isSelected ? colors.brand : undefined,
          cornerRadius: 18,
        }}
      >
        {!selecting && isActiveDownload ? (
          <>
            <View
              ref={overlayRef}
              isUserInteractionEnabled={false}
              layout={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                width: `${Math.max(6, percent)}%`,
              }}
              style={{
                background: alphaColor(colors.brand, downloadStatus === 'paused' ? 0.06 : 0.13),
              }}
            />
            <View
              isUserInteractionEnabled={false}
              layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 }}
              style={{ background: alphaColor(colors.ink, 0.1) }}
            >
              <View
                layout={{ height: 3, width: `${Math.max(4, percent)}%` }}
                style={{ background: downloadStatus === 'paused' ? colors.muted : colors.brand }}
              />
            </View>
          </>
        ) : null}
        <Pressable
          onPress={onRowPress ?? onRowLongPress}
          onLongPress={onRowLongPress}
          longHaptic="longPress"
          layout={{ flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center' }}
          pressScale={0.985}
        >
          <View
            layout={{ width: 142, aspectRatio: 16 / 9, overflow: 'hidden' }}
            style={{ cornerRadius: 12, background: colors.elevated }}
          >
            {episode.stillPath ? (
              <ArtworkImage url={posterUrl(episode.stillPath, 'w300')} recyclingKey={episode.id} />
            ) : null}
            {!selecting && onRowPress ? (
              <View
                isUserInteractionEnabled={false}
                layout={{ ...fill, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                  style={{ background: '#FFFFFF', cornerRadius: 999 }}
                >
                  <Icon source={playIcon} size={24} color="#000000" />
                </View>
              </View>
            ) : null}
            {selecting ? (
              <View
                isUserInteractionEnabled={false}
                layout={{
                  position: 'absolute',
                  top: 6,
                  right: 6,
                  width: 24,
                  height: 24,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 1.5,
                }}
                style={{
                  background: isSelected ? colors.brand : 'rgba(0,0,0,0.55)',
                  borderColor: isSelected ? colors.brand : 'rgba(255,255,255,0.85)',
                  cornerRadius: 999,
                }}
              >
                {isSelected ? <Icon source={checkIcon} size={14} color={colors.onBrand} /> : null}
              </View>
            ) : (
              <View
                layout={{
                  position: 'absolute',
                  top: 6,
                  right: 6,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                }}
                style={{ background: colors.surfaceLow, cornerRadius: 5 }}
              >
                <Text weight="medium" fontSize={10} color="#FFFFFF">{`${episode.runtime}:00`}</Text>
              </View>
            )}
            {progressValue > 0 || isWatched ? (
              <View
                layout={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 3 }}
                style={{ background: 'rgba(255,255,255,0.18)' }}
              >
                <View
                  layout={{ height: 3, width: `${isWatched ? 100 : progressValue * 100}%` }}
                  style={{ background: '#FFFFFF' }}
                />
              </View>
            ) : null}
          </View>
          <View layout={{ flex: 1, gap: 6 }}>
            <Text weight="bold" fontSize={14} lineHeight={18} numberOfLines={1} color={colors.ink}>
              {episode.name}
            </Text>
            <Text
              weight="regular"
              fontSize={12}
              lineHeight={18}
              numberOfLines={2}
              color={colors.muted}
            >
              {episode.overview || 'No description available.'}
            </Text>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text
                weight="medium"
                fontSize={11}
                color={colors.muted}
              >{`Episode ${episode.episode}`}</Text>
              {!selecting && isActiveDownload ? (
                <Text
                  weight="bold"
                  fontSize={11}
                  color={downloadStatus === 'paused' ? colors.muted : colors.brand}
                >
                  {downloadStatus === 'paused'
                    ? percent > 0
                      ? `Paused · ${percent}%`
                      : 'Paused'
                    : downloadStatus === 'queued'
                      ? 'Queued'
                      : `${percent}%`}
                </Text>
              ) : !selecting && downloadStatus === 'failed' ? (
                <Text weight="bold" fontSize={11} color={colors.danger}>
                  Failed
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
        {!selecting && isActiveDownload ? (
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Pressable
              onPress={downloadStatus === 'paused' ? onResumeDownload : onPauseDownload}
              haptic="light"
              pressScale={0.92}
              layout={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}
              style={{ background: colors.elevated, cornerRadius: 999 }}
            >
              <Icon
                source={downloadStatus === 'paused' ? playIcon : pauseIcon}
                size={15}
                color={colors.ink}
              />
            </Pressable>
            <Pressable
              onPress={onCancelDownload}
              haptic="light"
              pressScale={0.92}
              layout={{ width: 34, height: 34, alignItems: 'center', justifyContent: 'center' }}
              style={{ background: colors.elevated, cornerRadius: 999 }}
            >
              <Icon source={closeIcon} size={15} color={colors.muted} />
            </Pressable>
          </View>
        ) : !selecting && downloadStatus === 'completed' ? (
          <View
            layout={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
            style={{ background: alphaColor(colors.brand, 0.16), cornerRadius: 999 }}
          >
            <Icon source={checkIcon} size={14} color={colors.brand} />
          </View>
        ) : null}
      </View>
    </View>
  )
}

function EpisodesStatusRow({ data }: { data: TitleCellTypes['episodesStatus'] }) {
  const colors = useColors()
  if (data.status === 'retry') {
    return (
      <View layout={{ paddingHorizontal: 20 }}>
        <PrimaryButton label="Retry loading episodes" onPress={data.onRetry} />
      </View>
    )
  }
  if (data.status === 'loading') {
    return (
      <View>
        {[0, 1, 2, 3].map((index) => (
          <EpisodeRowSkeleton key={index} />
        ))}
      </View>
    )
  }
  return (
    <View layout={{ paddingHorizontal: 20 }}>
      <Text fontSize={13} color={colors.muted} layout={{ paddingVertical: 10 }}>
        No episodes available.
      </Text>
    </View>
  )
}

function CollectionHeaderRow({ data }: { data: TitleCellTypes['collectionHeader'] }) {
  const colors = useColors()
  return (
    <View
      layout={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: GRID_PADDING,
        paddingBottom: 12,
      }}
    >
      <Text weight="bold" fontSize={17} color={colors.ink} layout={{ flex: 1 }} numberOfLines={1}>
        {data.name}
      </Text>
      {data.count > 0 ? (
        <Text
          weight="medium"
          fontSize={12}
          color={colors.muted}
        >{`${data.count} ${data.count === 1 ? 'movie' : 'movies'}`}</Text>
      ) : null}
    </View>
  )
}

function MoreRow({ data }: { data: TitleCellTypes['moreRow'] }) {
  const cardWidth = useGridCardWidth()
  return (
    <View
      layout={{
        flexDirection: 'row',
        columnGap: GRID_GAP,
        paddingHorizontal: GRID_PADDING,
        paddingBottom: 14,
      }}
    >
      {data.items.map((item) => (
        <GridCard
          key={item.id}
          title={item}
          width={cardWidth}
          online={item.source === 'online'}
          onPress={() => data.onPress(item)}
          onLongPress={() => data.onLongPress(item)}
        />
      ))}
    </View>
  )
}

function MoreStatusRow({ data }: { data: TitleCellTypes['moreStatus'] }) {
  const colors = useColors()
  const cardWidth = useGridCardWidth()
  if (data.loading) {
    return (
      <View layout={{ flexDirection: 'row', columnGap: GRID_GAP, paddingHorizontal: GRID_PADDING }}>
        {[0, 1, 2].map((index) => (
          <View key={index} layout={{ width: cardWidth, gap: 6 }}>
            <SkeletonBlock aspectRatio={2 / 3} />
            <SkeletonBlock width="78%" height={12} radius={3} />
            <SkeletonBlock width="40%" height={10} radius={3} />
          </View>
        ))}
      </View>
    )
  }
  if (data.error && data.onRetry) {
    return (
      <View layout={{ paddingHorizontal: GRID_PADDING, gap: 10 }}>
        <PrimaryButton label="Retry loading" onPress={data.onRetry} />
      </View>
    )
  }
  return (
    <View layout={{ paddingHorizontal: GRID_PADDING }}>
      <Text fontSize={13} color={colors.muted}>
        {data.emptyLabel}
      </Text>
    </View>
  )
}

export function TitleScreen({ route }: { route: { params: { id: string } } }) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const { language, region } = getMetadataPreferences()
  const {
    preferences,
    online,
    pebbly,
    syncPebbly,
    matches,
    setWatchStatus,
    removeWatchlist,
    watchStatusFor,
    moodFor,
    setMood,
    isHidden,
    toggleHidden,
    isFamilyAllowed,
    customCollections,
    collectionsSynced,
    serverSession,
    libraryRoots,
    libraryTitles,
    offlineDownloads,
    refreshDownloads,
    pauseDownload,
    resumeDownload,
    cancelDownload,
    localCatalogRevision,
    refreshLibrary,
    syncServerTitleDetail,
  } = useApp()
  const {
    progressFor,
    isEpisodeWatched: isEpisodeWatchedSaved,
    setEpisodeWatched,
    setEpisodesWatched,
  } = usePlaybackProgress()
  const [title, setTitle] = useState(
    () =>
      (serverSession && cachedServerDetail(serverSession, route.params.id)) ||
      getTitle(route.params.id),
  )
  const canDeleteLocal = title
    ? Boolean(localTitleDeleteTargets(title, libraryRoots)?.fileUris.length)
    : false
  const entry = title ? progressFor(title.id) : undefined
  const [tab, setTab] = useState<DetailTab>(title?.kind === 'series' ? 'episodes' : 'details')
  const [viewer, setViewer] = useState<ArtworkSelection | null>(null)
  const viewingArtwork = viewer !== null
  useLayoutEffect(() => {
    if (!viewingArtwork || Platform.OS !== 'android') return
    navigation.setOptions({ onAndroidBackPress: () => setViewer(null) })
    return () => navigation.setOptions({ onAndroidBackPress: undefined })
  }, [navigation, viewingArtwork])
  const [season, setSeason] = useState(entry?.season ?? title?.seasons?.[0]?.number ?? 1)
  const [expanded, setExpanded] = useState(false)
  const [overviewOverflows, setOverviewOverflows] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [remotePlayer, setRemotePlayer] = useState<string>()
  const remoteTitle = getTitle(route.params.id)
  const remoteId = remoteTitle?.tmdbId
  const remoteKind = remoteTitle?.kind
  const remoteProgress = progressFor(route.params.id)
  useEffect(() => {
    let current = true
    setRemotePlayer(undefined)
    if (!menuOpen || !online || !remoteId || !pebbly.token.startsWith('flux_tracking_')) return
    void pebblyAction<string | null>(pebbly, 'playbackLink', {
      tmdbId: remoteId,
      mediaType: remoteKind === 'movie' ? 'movie' : 'tv',
      season: remoteProgress?.season,
      episode: remoteProgress?.episode,
    })
      .then((url) => {
        if (current && url?.startsWith('https://')) setRemotePlayer(url)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [
    menuOpen,
    online,
    pebbly.token,
    pebbly.url,
    remoteKind,
    remoteId,
    remoteProgress?.season,
    remoteProgress?.episode,
  ])
  const [watchMenu, setWatchMenu] = useState<{ anchor: MenuAnchor; align: 'start' | 'end' } | null>(
    null,
  )
  const [episodeSort, setEpisodeSort] = useState<'oldest' | 'newest'>('oldest')
  const [seasonMenu, setSeasonMenu] = useState<{
    kind: 'season' | 'sort' | 'actions'
    anchor: MenuAnchor
  } | null>(null)
  const [episodeContext, setEpisodeContext] = useState<EpisodeSummary | null>(null)
  const [contextTarget, setContextTarget] = useState<TitleContextTarget | null>(null)
  const seasonTrigger = useRef<ViewRef>(null)
  const sortTrigger = useRef<ViewRef>(null)
  const actionsTrigger = useRef<ViewRef>(null)
  const watchTrigger = useRef<ViewRef>(null)
  const moreTrigger = useRef<ViewRef>(null)
  const heroArtRef = useRef<ViewRef>(null)
  const [selecting, setSelecting] = useState(false)
  const [selectedEpisodes, setSelectedEpisodes] = useState<string[]>([])
  const [downloadSheetOpen, setDownloadSheetOpen] = useState(false)
  const [manageDownloadsOpen, setManageDownloadsOpen] = useState(false)
  const [downloadMessage, setDownloadMessage] = useState('')
  const [queueingDownload, setQueueingDownload] = useState(false)
  const [selectedPerson, setSelectedPerson] = useState<CastMember | null>(null)
  const [personBioExpanded, setPersonBioExpanded] = useState(false)
  const wantsRecommendations = Boolean(
    title?.tmdbId && (title.source === 'online' || preferences.metadataEnabled),
  )
  const [serverDetailsLoading, setServerDetailsLoading] = useState(() =>
    Boolean(serverSession && title?.source === 'server' && !title.onlineSeasonsLoaded),
  )
  const [ambient, setAmbient] = useState<string | null>(() => {
    const initialPath = heroArtwork(title).path
    return initialPath ? cachedArtworkColor(initialPath) : null
  })
  const onlineIdentity = parseOnlineId(route.params.id)
  const isOnlineId = Boolean(onlineIdentity)
  const onlineMetadataId = isOnlineId
    ? route.params.id
    : title?.tmdbId && preferences.metadataEnabled
      ? onlineId(title.kind === 'series' ? 'tv' : 'movie', title.tmdbId)
      : null

  useEffect(() => {
    const next = getTitle(route.params.id)
    if (next?.source === 'local') setTitle({ ...next })
  }, [localCatalogRevision, route.params.id])

  const titleDetailQuery = useQuery({
    queryKey: queryKeys.onlineTitle(onlineMetadataId ?? route.params.id, language, region),
    queryFn: () => loadOnlineTitle(onlineMetadataId!),
    enabled: Boolean(onlineMetadataId && online),
    retry: 0,
    staleTime: 10 * 60_000,
  })

  useEffect(() => {
    const next = titleDetailQuery.data
    if (!next) return
    if (isOnlineId) {
      const merged = getTitle(next.id) ?? next
      setTitle((prev) => {
        if (!prev) {
          setTab(merged.kind === 'series' ? 'episodes' : 'details')
          setSeason((selected) =>
            merged.seasons?.some((s) => s.number === selected)
              ? selected
              : (merged.seasons?.[0]?.number ?? selected),
          )
        }
        return { ...merged }
      })
    } else if (next.tmdbCollection !== undefined) {
      setTitle((prev) =>
        prev && prev.tmdbCollection === undefined
          ? { ...prev, tmdbCollection: next.tmdbCollection }
          : prev,
      )
    }
  }, [isOnlineId, titleDetailQuery.data])

  const titleLoading = !title && isOnlineId && online && titleDetailQuery.isPending
  const detailsPending = Boolean(
    title?.source === 'online' &&
    !title.onlineDetailsLoaded &&
    online &&
    titleDetailQuery.isPending,
  )

  useEffect(() => {
    const current = getTitle(route.params.id)
    if (!current || current.source !== 'server') return
    if (!serverSession) {
      setServerDetailsLoading(false)
      return
    }
    let live = true
    void loadServerDetail(serverSession, current)
      .then((next) => {
        if (!live) return
        syncServerTitleDetail(next)
        setTitle(next)
        const firstSeason = next.seasons?.[0]?.number
        if (!current.onlineSeasonsLoaded && !entry?.season && firstSeason !== undefined) {
          setSeason((selected) =>
            next.seasons?.some((s) => s.number === selected) ? selected : firstSeason,
          )
        }
      })
      .catch(() => {})
      .finally(() => {
        if (live) setServerDetailsLoading(false)
      })
    return () => {
      live = false
    }
  }, [route.params.id, serverSession])

  const relatedQuery = useQuery({
    queryKey: queryKeys.onlineRecommendations(title?.id ?? route.params.id, language),
    queryFn: () => fetchOnlineRecommendations(title!),
    enabled: Boolean(
      title && wantsRecommendations && online && (tab === 'more' || title.kind === 'movie'),
    ),
    retry: 0,
    staleTime: 10 * 60_000,
  })

  const collectionId = title?.kind === 'movie' ? title.tmdbCollection?.id : undefined
  const collectionQuery = useQuery({
    queryKey: queryKeys.onlineCollection(collectionId ?? 0, language),
    queryFn: () => fetchOnlineCollection(collectionId!),
    enabled: Boolean(collectionId && online),
    retry: 0,
    staleTime: 10 * 60_000,
  })

  const personQuery = useQuery({
    queryKey: queryKeys.personDetails(selectedPerson?.id, selectedPerson?.name ?? '', language),
    queryFn: () => loadPersonDetails({ id: selectedPerson!.id, name: selectedPerson!.name }),
    enabled: Boolean(selectedPerson && online),
    staleTime: 24 * 60 * 60_000,
  })
  const personDetails: PersonDetails | null = personQuery.data ?? null
  const personLoading = Boolean(selectedPerson && online && personQuery.isPending)

  const ambientPath = heroArtwork(title).path
  useEffect(() => {
    if (!ambientPath) {
      setAmbient(null)
      return
    }
    const immediate = cachedArtworkColor(ambientPath)
    if (immediate) {
      setAmbient(immediate)
      return
    }
    let live = true
    // Wait briefly so the stack transition stays silky while reading uncached artwork pixels.
    const timer = setTimeout(() => {
      void artworkColor(ambientPath).then((color) => {
        if (live) setAmbient(color)
      })
    }, 60)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [ambientPath])

  useEffect(() => {
    setExpanded(false)
    setOverviewOverflows(false)
  }, [route.params.id, title?.overview])

  useEffect(() => {
    setPersonBioExpanded(false)
  }, [selectedPerson?.id, selectedPerson?.name])

  const hasCollectionTab = Boolean(title?.kind === 'movie' && title.tmdbCollection?.id)
  const detailTabs = useMemo<DetailTab[]>(
    () =>
      title?.kind === 'series'
        ? ['episodes', 'details', 'more']
        : hasCollectionTab
          ? ['details', 'more', 'collection']
          : ['details', 'more'],
    [title?.kind, hasCollectionTab],
  )
  const detailTabOptions = useMemo<SwipeTabOption<DetailTab>[]>(
    () =>
      detailTabs.map((key) => ({
        value: key,
        label:
          key === 'episodes'
            ? 'Episodes'
            : key === 'details'
              ? 'Details'
              : key === 'collection'
                ? 'Collection'
                : 'More Like This',
      })),
    [detailTabs],
  )

  useEffect(() => {
    if (title && !detailTabs.includes(tab)) {
      setTab(detailTabs[0]!)
    }
  }, [title, detailTabs, tab])

  const {
    controller: tabSwipeController,
    suppressSwipe,
    lastDirection,
  } = useTabSwipeController({
    tabs: detailTabs,
    value: tab,
    onChange: (nextTab) => {
      triggerHaptic('selection')
      setTab(nextTab)
    },
    enabled:
      Boolean(title) &&
      !viewingArtwork &&
      !selecting &&
      !menuOpen &&
      !watchMenu &&
      !seasonMenu &&
      !selectedPerson &&
      !episodeContext &&
      !contextTarget &&
      !downloadSheetOpen &&
      !manageDownloadsOpen,
  })

  const handleRefresh = useCallback(async () => {
    const tasks: Promise<unknown>[] = []
    if (online) tasks.push(syncPebbly())
    if (onlineMetadataId && online) {
      tasks.push(
        loadOnlineTitle(onlineMetadataId, true).then((fresh) => {
          if (!fresh) return
          if (isOnlineId) setTitle({ ...(getTitle(fresh.id) ?? fresh) })
          else if (fresh.tmdbCollection !== undefined) {
            setTitle((prev) => (prev ? { ...prev, tmdbCollection: fresh.tmdbCollection } : prev))
          }
        }),
      )
    }
    if (title?.source === 'local') {
      tasks.push(refreshLibrary())
    }
    if (title?.source === 'server' && serverSession) {
      tasks.push(
        loadServerDetail(serverSession, title).then((next) => {
          syncServerTitleDetail(next)
          setTitle(next)
        }),
      )
    }
    if (wantsRecommendations && title && online) {
      tasks.push(
        fetchOnlineRecommendations(title, 12, true).then((items) => {
          queryClient.setQueryData(queryKeys.onlineRecommendations(title.id, language), items)
        }),
      )
    }
    if (collectionId && online) {
      tasks.push(
        fetchOnlineCollection(collectionId, true).then((collectionData) => {
          queryClient.setQueryData(
            queryKeys.onlineCollection(collectionId, language),
            collectionData,
          )
        }),
      )
    }
    await Promise.allSettled(tasks)
  }, [
    collectionId,
    isOnlineId,
    language,
    online,
    syncPebbly,
    onlineMetadataId,
    refreshLibrary,
    route.params.id,
    season,
    serverSession,
    tab,
    title,
    wantsRecommendations,
  ])

  const handleOverflowsChange = useCallback((next: boolean) => {
    setOverviewOverflows(next)
  }, [])

  const palette = useMemo(() => artworkPalette(ambient, colors), [ambient, colors])
  const pageTint = palette.backdrop
  const { isPoster: hasPosterHero, url: artUrl } = heroArtwork(title)
  const heroFade = useMemo(
    () => artworkFadeToCanvas(pageTint, colors.backdrop, hasPosterHero ? 0.34 : 0.3, 0.94),
    [pageTint, colors.backdrop, hasPosterHero],
  )
  const recommendationsLoading = Boolean(
    tab === 'more' && online && wantsRecommendations && relatedQuery.isPending,
  )
  const recommendationsError = Boolean(
    tab === 'more' &&
    online &&
    wantsRecommendations &&
    !relatedQuery.isPending &&
    relatedQuery.isError,
  )
  const onlineRelated = relatedQuery.data
  const related = useMemo(() => {
    if (!title || tab !== 'more' || recommendationsLoading) return []
    const visible = (item: Title) => !isHidden(item.id) && isFamilyAllowed(item)
    const available = libraryTitles.filter(visible)
    const byKey = new Map(available.map((item) => [mediaKey(item), item]))
    return uniqueTitles([
      ...(onlineRelated ?? []).map((item) => byKey.get(mediaKey(item)) ?? item).filter(visible),
      ...relatedTitles(title, available),
    ]).slice(0, 12)
  }, [title, tab, recommendationsLoading, onlineRelated, libraryTitles, isHidden, isFamilyAllowed])

  const collectionLoading = Boolean(
    tab === 'collection' && online && collectionId && collectionQuery.isPending,
  )
  const collectionError = Boolean(
    tab === 'collection' &&
    online &&
    collectionId &&
    !collectionQuery.isPending &&
    collectionQuery.isError,
  )
  const collectionParts = useMemo(() => {
    if (!title || tab !== 'collection' || !collectionId) return []
    const visible = (item: Title) => !isHidden(item.id) && isFamilyAllowed(item)
    const available = libraryTitles.filter(visible)
    const byKey = new Map(available.map((item) => [mediaKey(item), item]))
    const remoteParts = (collectionQuery.data?.parts ?? [])
      .map((item) => byKey.get(mediaKey(item)) ?? item)
      .filter(visible)
    if (remoteParts.length) return remoteParts
    if (collectionLoading) return []
    return available
      .filter((item) => item.tmdbCollection?.id === collectionId)
      .sort((a, b) => (a.year || 9999) - (b.year || 9999))
  }, [
    title,
    tab,
    collectionId,
    collectionQuery.data,
    collectionLoading,
    libraryTitles,
    isHidden,
    isFamilyAllowed,
  ])

  const isEpisodeWatched = useCallback(
    (seasonNumber: number, episodeNumber: number) =>
      Boolean(title && isEpisodeWatchedSaved(title.id, seasonNumber, episodeNumber)),
    [title, isEpisodeWatchedSaved],
  )

  const seasonId = isOnlineId || title?.source === 'local' ? onlineMetadataId : null
  const seasonQuery = useQuery({
    queryKey: queryKeys.onlineSeason(seasonId ?? route.params.id, season, language),
    queryFn: () => loadOnlineSeason({ id: seasonId! }, season),
    enabled:
      online &&
      preferences.metadataEnabled &&
      Boolean(seasonId) &&
      title?.kind === 'series' &&
      tab === 'episodes',
    staleTime: 10 * 60_000,
    retry: false,
  })
  const episodes = useMemo(() => {
    if (!title || title.kind !== 'series') return []
    const local = episodesFor(title, season)
    if (!seasonId || !seasonQuery.data?.length) return local
    return isOnlineId ? seasonQuery.data : mergeHybridEpisodes(local, seasonQuery.data)
  }, [title, season, seasonId, isOnlineId, seasonQuery.data])

  const visibleEpisodes = useMemo(
    () => (episodeSort === 'newest' ? [...episodes].reverse() : episodes),
    [episodes, episodeSort],
  )
  const seasonWatched =
    episodes.length > 0 &&
    episodes.every((episode) => isEpisodeWatched(episode.season, episode.episode))
  const seasonOptions = useMemo(() => {
    if (title?.source !== 'local' || !seasonId) return title?.seasons ?? []
    const saved = matches[title.id]
    const catalog =
      titleDetailQuery.data?.seasons ??
      (saved?.tmdbId === title.tmdbId ? saved?.seasons : undefined)
    return mergeHybridSeasons(title.seasons, catalog)
  }, [title, seasonId, matches, titleDetailQuery.data])
  const activeSeason = seasonOptions.find((item) => item.number === season) ?? seasonOptions[0]
  const openSeasonMenu = (kind: 'season' | 'sort' | 'actions', node: ViewRef | null) => {
    const anchor = anchorOf(node)
    if (anchor) setSeasonMenu({ kind, anchor })
  }
  const openWatchMenu = (node: ViewRef | null, align: 'start' | 'end' = 'start') => {
    if (!title) return
    if (!watchStatus) {
      triggerHaptic('light')
      setWatchStatus(title.id, 'watch-later')
      return
    }
    triggerHaptic('light')
    const anchor = anchorOf(node)
    if (anchor) setWatchMenu({ anchor, align })
  }
  const toggleSeasonWatched = () => {
    if (!title) return
    triggerHaptic('light')
    setEpisodesWatched(title.id, episodes, !seasonWatched)
    setSeasonMenu(null)
  }
  const collection = title
    ? customCollections.find((item) => item.titleIds.includes(title.id))
    : undefined
  const watchStatus = title ? watchStatusFor(title.id) : null
  const watchMood = title ? moodFor(title.id) : null
  const titleDownloads = useMemo(
    () => offlineDownloadsForTitle(offlineDownloads, title),
    [offlineDownloads, title],
  )
  const movieDownload = useMemo(
    () => (title?.kind === 'movie' ? offlineDownloadFor(offlineDownloads, title) : undefined),
    [offlineDownloads, title],
  )
  const titleDownloadSignature = useMemo(
    () =>
      titleDownloads.map((item) => `${item.key}:${item.status}:${downloadPercent(item)}`).join(','),
    [titleDownloads],
  )
  const titleMetadata = titleDetailQuery.data
  const trailer = titleMetadata?.trailer ?? title?.trailer
  const artworkQuery = useQuery({
    queryKey: queryKeys.onlineArtwork(onlineMetadataId ?? route.params.id),
    queryFn: () => loadOnlineArtwork(onlineMetadataId!),
    enabled: Boolean(onlineMetadataId && online && tab === 'details'),
    retry: 0,
    staleTime: 24 * 60 * 60_000,
  })
  const posters = useMemo(
    () =>
      uniquePaths([
        title?.posterPath,
        titleMetadata?.posterPath,
        ...(artworkQuery.data?.posters ?? []),
      ]),
    [title?.posterPath, titleMetadata?.posterPath, artworkQuery.data],
  )
  const backdrops = useMemo(
    () =>
      uniquePaths([
        title?.backdropPath,
        titleMetadata?.backdropPath,
        ...(titleMetadata?.backdropGallery ?? title?.backdropGallery ?? []),
        ...(artworkQuery.data?.backdrops ?? []),
      ]),
    [
      title?.backdropPath,
      titleMetadata?.backdropPath,
      titleMetadata?.backdropGallery,
      title?.backdropGallery,
      artworkQuery.data,
    ],
  )
  const cast = title?.castArtwork ?? titleMetadata?.castArtwork ?? []
  const blockedReason = title
    ? !isFamilyAllowed(title)
      ? 'family'
      : isHidden(title.id)
        ? 'hidden'
        : null
    : null
  const blockedMessage = blockedReason
    ? blockedReason === 'family'
      ? title?.certification
        ? `Restricted · ${title.certification}`
        : 'Restricted'
      : 'Hidden title'
    : null
  const [titleSource] = useState(createTitleDataSource)
  const headerRenderRef = useRef<() => React.ReactNode>(() => null)
  const detailsRenderRef = useRef<() => React.ReactNode>(() => null)
  const episodeActionsRef = useRef({
    playEpisode: (_s: number, _e: number) => {},
    openEpisodeContext: (_ep: EpisodeSummary) => {},
    pauseDownloadItem: (_key: string) => {},
    resumeDownloadItem: (_item: OfflineDownload) => {},
    cancelDownloadItem: (_key: string) => {},
    toggleSelected: (_id: string) => {},
    retrySeason: () => {},
    retryRelated: () => {},
    retryCollection: () => {},
    pushTitle: (_id: string) => {},
    openMoreContext: (_item: Title) => {},
  })

  const headerVersion = title
    ? [
        title.id,
        title.name,
        title.backdropPath ?? '',
        title.posterPath,
        title.logoPath ?? '',
        title.overview,
        title.rating,
        title.year,
        title.certification,
        title.runtime,
        title.genres.join(','),
        title.tmdbCollection?.id ?? '',
        title.tmdbCollection?.name ?? '',
        detailsPending ? '1' : '0',
        pageTint,
        expanded ? '1' : '0',
        overviewOverflows ? '1' : '0',
        watchStatus ?? '',
        watchMood ?? '',
        tab,
        season,
        seasonOptions.length,
        episodes.length,
        activeSeason?.episodes ?? '',
        selecting ? '1' : '0',
        episodeSort,
        downloadMessage,
        titleDownloadSignature,
        insets.top,
      ].join('|')
    : ''

  const detailsError = Boolean(
    title?.source === 'online' &&
    !title.onlineDetailsLoaded &&
    online &&
    !detailsPending &&
    titleDetailQuery.isError,
  )
  const detailsVersion = title
    ? [
        title.id,
        detailsPending ? '1' : '0',
        detailsError ? '1' : '0',
        title.tagline ?? '',
        posters.join(','),
        backdrops.join(','),
        title.director,
        title.releaseDate ?? '',
        title.year,
        title.certification,
        title.genres.join(','),
        title.runtime,
        title.rating,
        title.country,
        seasonOptions.length,
        totalEpisodes({ ...title, seasons: seasonOptions }),
        cast.map((p) => `${p.name}:${p.character}:${p.profile ?? ''}`).join(','),
        collection?.id ?? '',
        collection?.name ?? '',
        collection?.titleIds.length ?? 0,
      ].join('|')
    : ''

  const localPlaybackTitle = title
    ? title.source === 'online'
      ? libraryTitles.find((item) => item.source === 'local' && mediaKey(item) === mediaKey(title))
      : title
    : undefined
  const fileAllowed = Boolean(localPlaybackTitle)
  const listItems = useMemo<ListItem<TitleCellTypes>[]>(() => {
    if (!title) return []
    const rows: ListItem<TitleCellTypes>[] = [
      {
        key: 'header',
        type: 'header',
        data: { version: headerVersion, render: () => headerRenderRef.current() },
      },
    ]
    if (tab === 'episodes' && title.kind === 'series') {
      const seenEpisodes = new Set<string>()
      for (const episode of visibleEpisodes) {
        if (seenEpisodes.has(episode.id)) continue
        seenEpisodes.add(episode.id)
        const current = entry?.season === episode.season && entry?.episode === episode.episode
        const progressValue =
          current && entry && entry.duration > 0 ? entry.position / entry.duration : 0
        const isWatched = isEpisodeWatched(episode.season, episode.episode)
        const isSelected = selectedEpisodes.includes(episode.id)
        const epDownload = offlineDownloadFor(
          offlineDownloads,
          title,
          episode.season,
          episode.episode,
        )
        const epHasOffline = epDownload?.status === 'completed' && Boolean(epDownload.uri)
        rows.push({
          key: episode.id,
          type: 'episode',
          data: {
            episode,
            progressValue,
            isWatched,
            selecting,
            isSelected,
            downloadStatus: epDownload?.status,
            downloadPercent: downloadPercent(epDownload),
            onPauseDownload:
              epDownload && (epDownload.status === 'downloading' || epDownload.status === 'queued')
                ? () => episodeActionsRef.current.pauseDownloadItem(epDownload.key)
                : undefined,
            onResumeDownload:
              epDownload && epDownload.status === 'paused'
                ? () => episodeActionsRef.current.resumeDownloadItem(epDownload)
                : undefined,
            onCancelDownload:
              epDownload &&
              (epDownload.status === 'downloading' ||
                epDownload.status === 'queued' ||
                epDownload.status === 'paused')
                ? () => episodeActionsRef.current.cancelDownloadItem(epDownload.key)
                : undefined,
            onRowPress:
              selecting ||
              (!blockedMessage &&
                (epHasOffline ||
                  (fileAllowed &&
                    localPlaybackTitle &&
                    titleHasFile(localPlaybackTitle, episode.season, episode.episode))))
                ? () => {
                    if (selecting) episodeActionsRef.current.toggleSelected(episode.id)
                    else episodeActionsRef.current.playEpisode(episode.season, episode.episode)
                  }
                : undefined,
            onRowLongPress: () => {
              if (selecting) episodeActionsRef.current.toggleSelected(episode.id)
              else episodeActionsRef.current.openEpisodeContext(episode)
            },
          },
        })
      }
      if (visibleEpisodes.length === 0) {
        const status =
          (title.source === 'server' && serverDetailsLoading && online) || seasonQuery.isFetching
            ? 'loading'
            : seasonQuery.isError && online
              ? 'retry'
              : 'empty'
        rows.push({
          key: `episodes-status-${season}`,
          type: 'episodesStatus',
          data: { status, season, onRetry: () => episodeActionsRef.current.retrySeason() },
        })
      }
    } else if (tab === 'collection') {
      if (collectionParts.length) {
        rows.push({
          key: `collection-header-${collectionId ?? 'none'}`,
          type: 'collectionHeader',
          data: {
            name: collectionQuery.data?.name ?? title.tmdbCollection?.name ?? 'Collection',
            count: collectionParts.length,
          },
        })
        for (let index = 0; index < collectionParts.length; index += 3) {
          const chunk = collectionParts.slice(index, index + 3)
          rows.push({
            key: `collection-${chunk[0]!.id}`,
            type: 'moreRow',
            data: {
              items: chunk,
              onPress: (item) => episodeActionsRef.current.pushTitle(item.id),
              onLongPress: (item) => episodeActionsRef.current.openMoreContext(item),
            },
          })
        }
      } else {
        rows.push({
          key: `collection-status-${collectionId ?? 'none'}`,
          type: 'moreStatus',
          data: {
            loading: collectionLoading,
            error: collectionError,
            emptyLabel: online
              ? 'Nothing in this collection yet'
              : 'Connect to the internet to load collection movies.',
            onRetry: () => episodeActionsRef.current.retryCollection(),
          },
        })
      }
    } else if (tab === 'more') {
      if (related.length) {
        for (let index = 0; index < related.length; index += 3) {
          const chunk = related.slice(index, index + 3)
          rows.push({
            key: `more-${chunk[0]!.id}`,
            type: 'moreRow',
            data: {
              items: chunk,
              onPress: (item) => episodeActionsRef.current.pushTitle(item.id),
              onLongPress: (item) => episodeActionsRef.current.openMoreContext(item),
            },
          })
        }
      } else {
        rows.push({
          key: 'more-status',
          type: 'moreStatus',
          data: {
            loading: recommendationsLoading,
            error: recommendationsError,
            emptyLabel: online
              ? 'Nothing similar yet'
              : 'Connect to the internet to load recommendations.',
            onRetry: () => episodeActionsRef.current.retryRelated(),
          },
        })
      }
    } else if (tab === 'details') {
      rows.push({
        key: 'details',
        type: 'details',
        data: { version: detailsVersion, render: () => detailsRenderRef.current() },
      })
    }
    return rows
  }, [
    title,
    headerVersion,
    detailsVersion,
    tab,
    visibleEpisodes,
    entry,
    isEpisodeWatched,
    selecting,
    selectedEpisodes,
    season,
    online,
    serverDetailsLoading,
    seasonQuery.isFetching,
    seasonQuery.isError,
    related,
    recommendationsLoading,
    recommendationsError,
    collectionId,
    collectionParts,
    collectionQuery.data?.name,
    collectionLoading,
    collectionError,
    fileAllowed,
    localPlaybackTitle,
    blockedMessage,
    offlineDownloads,
  ])

  useEffect(() => {
    titleSource.replaceData(listItems)
  }, [listItems, titleSource])

  useEffect(() => () => titleSource.release(), [titleSource])

  const currentTitleId = title?.id
  const currentTmdbId = title?.tmdbId
  const personMatches = useMemo(() => {
    if (!selectedPerson || !currentTitleId) return []
    const needle = selectedPerson.name.toLowerCase()
    return libraryTitles.filter(
      (item) =>
        item.id !== currentTitleId &&
        !isHidden(item.id) &&
        isFamilyAllowed(item) &&
        (item.cast.some((name) => name.toLowerCase() === needle) ||
          item.castArtwork?.some((member) => member.name.toLowerCase() === needle) ||
          item.director.toLowerCase().includes(needle)),
    )
  }, [selectedPerson, libraryTitles, currentTitleId, isHidden, isFamilyAllowed])

  const personCredits = useMemo(() => {
    if (!personDetails) return []
    const matchKeys = new Set(personMatches.map((item) => mediaKey(item)))
    const libraryByKey = new Map(
      libraryTitles
        .filter((item) => !isHidden(item.id) && isFamilyAllowed(item))
        .map((item) => [mediaKey(item), item]),
    )
    return personDetails.credits
      .filter((credit) => {
        if (
          currentTmdbId &&
          credit.title.tmdbId === currentTmdbId &&
          credit.title.kind === title?.kind
        )
          return false
        if (matchKeys.has(mediaKey(credit.title))) return false
        return true
      })
      .map((credit) => {
        const localMatch = libraryByKey.get(mediaKey(credit.title))
        return { ...credit, title: localMatch ?? credit.title, inLibrary: Boolean(localMatch) }
      })
  }, [
    personDetails,
    personMatches,
    libraryTitles,
    currentTmdbId,
    title?.kind,
    isHidden,
    isFamilyAllowed,
  ])

  if (!title) {
    if (titleLoading)
      return (
        <TitleSkeleton
          onBack={() => navigation.goBack()}
          series={false}
          tint={pageTint}
          palette={palette}
        />
      )
    return (
      <View layout={{ flex: 1 }} style={{ background: colors.backdrop }}>
        <View layout={{ paddingTop: insets.top + 12, paddingHorizontal: 16 }}>
          <CircleButton
            icon={arrowLeft}
            onPress={() => navigation.goBack()}
            size={48}
            iconSize={22}
          />
        </View>
        <EmptyState
          title={titleDetailQuery.isError ? 'Could not load title' : 'Title unavailable'}
          message={titleDetailQuery.isError ? 'Check your connection and try again.' : undefined}
        />
        {isOnlineId && online ? (
          <View layout={{ paddingHorizontal: 20, marginTop: 12 }}>
            <PrimaryButton label="Retry" onPress={() => void titleDetailQuery.refetch()} />
          </View>
        ) : null}
      </View>
    )
  }

  const resumeSeason = title.source === 'local' ? season : (entry?.season ?? season)
  const resumeEpisode =
    (entry?.season === resumeSeason ? entry.episode : undefined) ??
    (resumeSeason === season
      ? episodes[0]?.episode
      : (episodesFor(title, resumeSeason)[0]?.episode ??
        title.onlineEpisodes?.[resumeSeason]?.[0]?.episode)) ??
    1
  const finished = entry ? entry.position / entry.duration >= 0.95 : false
  const started = entry ? entry.position > 0 && !finished : false
  const localFileAt = (seasonNumber: number, episodeNumber: number) =>
    fileAllowed &&
    localPlaybackTitle &&
    titleHasFile(
      localPlaybackTitle,
      title.kind === 'series' ? seasonNumber : undefined,
      title.kind === 'series' ? episodeNumber : undefined,
    )
  const offlineAt = (seasonNumber: number, episodeNumber: number) => {
    const match = offlineDownloadFor(
      offlineDownloads,
      title,
      title.kind === 'series' ? seasonNumber : undefined,
      title.kind === 'series' ? episodeNumber : undefined,
    )
    return match?.status === 'completed' ? match.uri : undefined
  }
  const localAt = (seasonNumber: number, episodeNumber: number) =>
    Boolean(localFileAt(seasonNumber, episodeNumber) || offlineAt(seasonNumber, episodeNumber))
  const fallbackEpisode =
    title.kind === 'series' && !localAt(resumeSeason, resumeEpisode)
      ? title.source === 'local'
        ? episodes.find((episode) => localAt(season, episode.episode))
        : (Object.values(title.onlineEpisodes ?? {})
            .flat()
            .find((episode) => localAt(episode.season, episode.episode)) ??
          (localPlaybackTitle && fileAllowed
            ? Object.values(localPlaybackTitle.onlineEpisodes ?? {})
                .flat()
                .find((episode) =>
                  titleHasFile(localPlaybackTitle, episode.season, episode.episode),
                )
            : undefined))
      : undefined
  const playSeason = fallbackEpisode ? fallbackEpisode.season : resumeSeason
  const playEpisodeNumber = fallbackEpisode ? fallbackEpisode.episode : resumeEpisode
  const canPlay = localAt(playSeason, playEpisodeNumber)

  const playEpisode = (seasonNumber: number, episodeNumber: number) => {
    if (blockedMessage) return
    if (localPlaybackTitle && localFileAt(seasonNumber, episodeNumber)) {
      navigation.push('Player', {
        id: localPlaybackTitle.id,
        season: seasonNumber,
        episode: episodeNumber,
      })
    } else if (offlineAt(seasonNumber, episodeNumber)) {
      navigation.push('Player', {
        id: title.id,
        season: title.kind === 'series' ? seasonNumber : undefined,
        episode: title.kind === 'series' ? episodeNumber : undefined,
      })
    }
  }

  const canDownload =
    Platform.OS === 'android' && !!serverSession && title.source === 'server' && !blockedMessage
  const download = async (
    fileId: number,
    label: string,
    meta?: { season?: number; episode?: number },
  ) => {
    if (!serverSession || queueingDownload) return
    setQueueingDownload(true)
    setDownloadMessage('')
    try {
      await queueServerDownload(serverSession, fileId, label, title.certification, {
        titleId: title.id,
        kind: title.kind,
        tmdbId: title.tmdbId,
        season: meta?.season,
        episode: meta?.episode,
      })
      await refreshDownloads()
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : 'Could not queue the download.')
    } finally {
      setQueueingDownload(false)
    }
  }
  const downloadServerBatch = async (
    items: Array<{ fileId: number; label: string; season?: number; episode?: number }>,
  ) => {
    if (!serverSession || queueingDownload || !items.length) return
    setQueueingDownload(true)
    setDownloadMessage('')
    try {
      for (const item of items) {
        await queueServerDownload(serverSession, item.fileId, item.label, title.certification, {
          titleId: title.id,
          kind: title.kind,
          tmdbId: title.tmdbId,
          season: item.season,
          episode: item.episode,
        })
      }
      setDownloadSheetOpen(false)
      await refreshDownloads()
    } catch (error) {
      setDownloadMessage(error instanceof Error ? error.message : 'Could not queue the download.')
    } finally {
      setQueueingDownload(false)
    }
  }
  const downloadSingleEpisode = (ep: EpisodeSummary) => {
    const fileId = episodesFor(title, ep.season).find((item) => item.episode === ep.episode)?.fileId
    if (canDownload && fileId) {
      const label = `${title.name} · S${ep.season} E${ep.episode} · ${ep.name}`
      void download(fileId, label, { season: ep.season, episode: ep.episode })
    }
  }
  const movieFileId = title.server?.fileId ?? title.server?.playFileId
  const canDownloadMovie = title.kind === 'movie' && canDownload && Boolean(movieFileId)
  const canDownloadSeries = title.kind === 'series' && canDownload

  const resuming =
    (entry?.season === playSeason && entry?.episode === playEpisodeNumber) || title.kind === 'movie'
  const playLabel = `${resuming && finished ? 'Watch again' : resuming && started ? 'Continue watching' : 'Start watching'}${title.kind === 'series' ? ` S${playSeason}E${playEpisodeNumber}` : ''}`

  const facts = [
    title.kind === 'series' ? 'TV Show' : 'Movie',
    title.year ? String(title.year) : '',
    title.certification,
    title.kind === 'series'
      ? seasonOptions.length
        ? `${seasonOptions.length} ${seasonOptions.length === 1 ? 'Season' : 'Seasons'}`
        : ''
      : title.runtime
        ? minutesLabel(title.runtime)
        : '',
  ].filter(Boolean)
  const genres = title.genres.slice(0, 3)

  const logo = title.logoPath
  const markEpisode = (episode: { id: string; season: number; episode: number }) => {
    const epWatched = isEpisodeWatched(episode.season, episode.episode)
    setEpisodeWatched(title.id, episode.season, episode.episode, !epWatched)
  }
  const toggleSelected = (id: string) => {
    setSelectedEpisodes((current) =>
      current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id],
    )
  }
  const startSelection = (id?: string) => {
    setSelecting(true)
    setSelectedEpisodes(id ? [id] : [])
  }
  const clearSelection = () => {
    triggerHaptic('selection')
    setSelecting(false)
    setSelectedEpisodes([])
  }
  const finishSelected = () => {
    if (!selectedEpisodes.length) return
    triggerHaptic('success')
    const chosen = visibleEpisodes.filter((episode) => selectedEpisodes.includes(episode.id))
    setEpisodesWatched(title.id, chosen, true)
    setSelecting(false)
    setSelectedEpisodes([])
  }
  episodeActionsRef.current = {
    playEpisode,
    openEpisodeContext: (episode: EpisodeSummary) => setEpisodeContext(episode),
    pauseDownloadItem: (key: string) => {
      void pauseDownload(key).catch(() => setDownloadMessage('Could not pause the download.'))
    },
    resumeDownloadItem: (item: OfflineDownload) => {
      void resumeDownload(item).catch((error) => {
        setDownloadMessage(
          error instanceof Error ? error.message : 'Could not resume the download.',
        )
      })
    },
    cancelDownloadItem: (key: string) => {
      void cancelDownload(key).catch(() => setDownloadMessage('Could not cancel the download.'))
    },
    toggleSelected,
    retrySeason: () => {
      void seasonQuery.refetch()
    },
    retryRelated: () => {
      void relatedQuery.refetch()
    },
    retryCollection: () => {
      void collectionQuery.refetch()
    },
    pushTitle: (id: string) => {
      const target = getTitle(id)
      if (target) warmTitleArt(target)
      navigation.push('Title', { id })
    },
    openMoreContext: (item: Title) => setContextTarget({ title: item }),
  }

  headerRenderRef.current = () => (
    <View layout={{ paddingBottom: 16 }}>
      <View layout={{ height: 440 + insets.top, overflow: 'hidden' }}>
        <View ref={heroArtRef} layout={fill}>
          {artUrl ? (
            <>
              {hasPosterHero ? (
                <View
                  layout={{ position: 'absolute', top: 0, left: 0, right: 0, aspectRatio: 2 / 3 }}
                >
                  <ArtworkImage url={artUrl} resizeMode="cover" />
                </View>
              ) : (
                <ArtworkImage url={artUrl} resizeMode="cover" />
              )}
              <View layout={fill} style={{ background: heroFade }} />
            </>
          ) : null}
          <View
            layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 }}
            style={{ background: gradient([rgba('#000000', 0.4), rgba('#000000', 0)]) }}
          />
        </View>
        <View
          layout={{ position: 'absolute', bottom: 28, left: 20, right: 20, alignItems: 'center' }}
        >
          <TitleLogo
            path={logo}
            name={title.name}
            width="78%"
            height={92}
            fontSize={34}
            lineHeight={40}
            detailsPending={detailsPending}
          />
        </View>
      </View>

      <View layout={{ paddingHorizontal: 20, gap: 18, paddingTop: 16 }}>
        {detailsPending ? (
          <View layout={{ minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <View
              layout={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                overflow: 'hidden',
              }}
              style={{ cornerRadius: 999 }}
            >
              <SkeletonBlock width={64} height={30} radius={7} />
              <SkeletonBlock width={48} height={30} radius={7} />
              <SkeletonBlock width={84} height={30} radius={7} />
              <SkeletonBlock width={54} height={30} radius={7} />
            </View>
            <View
              layout={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                overflow: 'hidden',
              }}
              style={{ cornerRadius: 999 }}
            >
              <SkeletonBlock width={72} height={30} radius={7} />
              <SkeletonBlock width={58} height={30} radius={7} />
              <SkeletonBlock width={68} height={30} radius={7} />
            </View>
          </View>
        ) : (
          <View layout={{ minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <FactBar
              facts={[
                ...facts.map((fact) => ({ label: fact })),
                ...(title.rating > 0 ? [{ icon: starIcon, label: title.rating.toFixed(1) }] : []),
              ]}
            />
            {genres.length ? (
              <FactBar facts={genres.map((genre) => ({ label: genre }))} height={30} />
            ) : null}
          </View>
        )}

        <View layout={{ alignItems: 'center' }}>
          <View ref={watchTrigger}>
            <WatchlistPill
              status={watchStatus}
              mood={watchMood}
              onPress={() => openWatchMenu(watchTrigger.current)}
            />
          </View>
        </View>

        {titleDownloads.length > 0 ? (
          <TitleDownloadCard
            kind={title.kind}
            downloads={titleDownloads}
            movieDownload={movieDownload}
            onPause={(key) => {
              void pauseDownload(key).catch(() =>
                setDownloadMessage('Could not pause the download.'),
              )
            }}
            onResume={(item) => {
              void resumeDownload(item).catch((error) => {
                setDownloadMessage(
                  error instanceof Error ? error.message : 'Could not resume the download.',
                )
              })
            }}
            onCancel={(key) => {
              void cancelDownload(key).catch(() =>
                setDownloadMessage('Could not cancel the download.'),
              )
            }}
            onManage={() => setManageDownloadsOpen(true)}
          />
        ) : null}

        {downloadMessage ? <Notice message={downloadMessage} tone="danger" /> : null}
        <OverviewBlock
          overview={title.overview}
          expanded={expanded}
          overflows={overviewOverflows}
          onOverflowsChange={handleOverflowsChange}
          onToggle={() => setExpanded((value) => !value)}
        />

        <TabSwipeArea controller={tabSwipeController}>
          <View layout={{ gap: 18 }}>
            <SwipeTabBar options={detailTabOptions} value={tab} onChange={setTab} />

            {tab === 'episodes' && title.kind === 'series' ? (
              <View
                layout={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <View ref={seasonTrigger} layout={{ flex: 1, flexShrink: 1 }}>
                  <Pressable
                    onPress={() => openSeasonMenu('season', seasonTrigger.current)}
                    haptic="light"
                    layout={{
                      minHeight: 44,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 8,
                      alignSelf: 'flex-start',
                      paddingHorizontal: 16,
                    }}
                    style={{ background: colors.tonal, cornerRadius: 999 }}
                  >
                    <Text
                      weight="bold"
                      fontSize={14.5}
                      color={colors.ink}
                      numberOfLines={1}
                    >{`Season ${season}`}</Text>
                    <Text
                      weight="medium"
                      fontSize={13.5}
                      color={colors.muted}
                    >{`(${activeSeason?.episodes ?? episodes.length})`}</Text>
                    <Icon source={chevronDownIcon} size={17} color={colors.muted} />
                  </Pressable>
                </View>
                <View
                  layout={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 3,
                    overflow: 'hidden',
                  }}
                  style={{ cornerRadius: 999 }}
                >
                  <View ref={sortTrigger}>
                    <Pressable
                      onPress={() => openSeasonMenu('sort', sortTrigger.current)}
                      haptic="light"
                      pressScale={0.95}
                      layout={{
                        width: 46,
                        height: 44,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      style={{ background: colors.tonal, cornerRadius: 10 }}
                    >
                      <Icon source={arrowUpDownIcon} size={18} color={colors.ink} />
                    </Pressable>
                  </View>
                  <View ref={actionsTrigger}>
                    <Pressable
                      onPress={() => openSeasonMenu('actions', actionsTrigger.current)}
                      haptic="light"
                      pressScale={0.95}
                      layout={{
                        width: 46,
                        height: 44,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      style={{ background: colors.tonal, cornerRadius: 10 }}
                    >
                      <Icon source={moreIcon} size={19} color={colors.ink} />
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </TabSwipeArea>
      </View>
    </View>
  )

  const castList = cast.length
    ? cast
    : title.cast.map((name) => ({ name, character: '', profile: null }))

  const releaseLabel = formatReleaseDate(title.releaseDate, title.year)

  const detailRows: Array<{ label: string; value: string; rating?: number }> = [
    title.director
      ? { label: title.kind === 'series' ? 'Creator' : 'Director', value: title.director }
      : null,
    releaseLabel
      ? { label: title.kind === 'series' ? 'First Aired' : 'Released', value: releaseLabel }
      : null,
    title.certification ? { label: 'Age Rating', value: title.certification } : null,
    title.runtime > 0
      ? {
          label: 'Runtime',
          value:
            title.kind === 'series' ? `${title.runtime} min / ep` : minutesLabel(title.runtime),
        }
      : null,
    title.kind === 'series' && seasonOptions.length
      ? {
          label: 'Seasons',
          value: `${seasonOptions.length} (${totalEpisodes({ ...title, seasons: seasonOptions })} episodes)`,
        }
      : null,
    title.genres.length > 0 ? { label: 'Genres', value: title.genres.join(', ') } : null,
    title.rating > 0
      ? {
          label: 'Rating',
          value: `${(title.rating / 2).toFixed(1)} / 5`,
          rating: title.rating,
        }
      : null,
    title.country ? { label: 'Country', value: title.country } : null,
  ].filter((row): row is { label: string; value: string; rating?: number } => Boolean(row))

  detailsRenderRef.current = () => {
    if (detailsPending) {
      return (
        <View layout={{ gap: 22, paddingTop: 4 }}>
          <View layout={{ paddingHorizontal: 20 }}>
            <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 20 }}>
              {[0, 1, 2, 3, 4].map((index) => (
                <View
                  key={index}
                  layout={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 14,
                  }}
                  style={{ background: colors.surface, cornerRadius: 6 }}
                >
                  <SkeletonBlock width={72} height={13} radius={4} />
                  <SkeletonBlock width="58%" height={15} radius={4} />
                </View>
              ))}
            </View>
          </View>
          <View layout={{ gap: 12, paddingHorizontal: 20 }}>
            <SkeletonBlock width={116} height={18} radius={5} />
            <View layout={{ flexDirection: 'row', gap: 12 }}>
              {[0, 1, 2].map((index) => (
                <View key={index} layout={{ width: 100, gap: 6 }}>
                  <SkeletonBlock width={100} height={150} radius={12} />
                  <SkeletonBlock width="84%" height={12} radius={3} />
                  <SkeletonBlock width="62%" height={10} radius={3} />
                </View>
              ))}
            </View>
          </View>
        </View>
      )
    }
    if (detailsError) {
      return (
        <View layout={{ paddingHorizontal: 20, gap: 10 }}>
          <PrimaryButton
            label="Retry loading details"
            onPress={() => void titleDetailQuery.refetch()}
          />
        </View>
      )
    }
    return (
      <TabContentTransition tabKey={tab} direction={lastDirection}>
        <View layout={{ gap: 22, paddingTop: 4 }}>
          {title.tagline ? (
            <View layout={{ paddingHorizontal: 20 }}>
              <Text
                weight="medium"
                fontSize={15}
                lineHeight={22}
                color={alphaColor(colors.ink, 0.72)}
              >
                {`“${title.tagline}”`}
              </Text>
            </View>
          ) : null}

          {detailRows.length > 0 ? (
            <View layout={{ paddingHorizontal: 20 }}>
              <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 20 }}>
                {detailRows.map((row) => (
                  <View
                    key={row.label}
                    layout={{
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                      gap: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                    }}
                    style={{ background: colors.surface, cornerRadius: 6 }}
                  >
                    <Text
                      weight="medium"
                      fontSize={13}
                      color={colors.muted}
                      layout={{ width: 86, paddingTop: 2 }}
                    >
                      {row.label}
                    </Text>
                    <View
                      layout={{
                        flex: 1,
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      {row.rating != null ? <StarRating rating={row.rating} /> : null}
                      <Text
                        weight="bold"
                        fontSize={14.5}
                        lineHeight={20}
                        color={colors.ink}
                        layout={{ flexShrink: 1 }}
                      >
                        {row.value}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {castList.length > 0 ? (
            <CastRow
              people={castList}
              onSelect={(person) => setSelectedPerson(person)}
              onHorizontalScroll={suppressSwipe}
            />
          ) : null}

          {posters.length ? (
            <ArtworkRow
              kind="Posters"
              paths={posters}
              onOpen={setViewer}
              onHorizontalScroll={suppressSwipe}
            />
          ) : null}
          {backdrops.length ? (
            <ArtworkRow
              kind="Backdrops"
              paths={backdrops}
              onOpen={setViewer}
              onHorizontalScroll={suppressSwipe}
            />
          ) : null}

          {collection ? (
            <View layout={{ paddingHorizontal: 20 }}>
              <Pressable
                onPress={() => navigation.push('CustomCollection', { id: collection.id })}
                haptic="light"
                pressScale={0.98}
                layout={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  padding: 14,
                  borderWidth: 0.75,
                }}
                style={{ background: colors.surface, borderColor: colors.line, cornerRadius: 20 }}
              >
                <View
                  layout={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}
                  style={{ background: colors.elevated, cornerRadius: 12 }}
                >
                  <Icon source={collectionsIcon} size={19} color={colors.ink} />
                </View>
                <View layout={{ flex: 1, gap: 2 }}>
                  <Text weight="bold" fontSize={14} color={colors.ink}>
                    {collection.name}
                  </Text>
                  <Text
                    weight="regular"
                    fontSize={12}
                    color={colors.muted}
                  >{`${collection.titleIds.length} titles in this collection`}</Text>
                </View>
                <Icon source={chevronRight} size={18} color={colors.muted} />
              </Pressable>
            </View>
          ) : null}
        </View>
      </TabContentTransition>
    )
  }

  const stickyBackdrop = artUrl ? (
    <View layout={{ height: 440 + insets.top, overflow: 'hidden' }}>
      {hasPosterHero ? (
        <View layout={{ position: 'absolute', top: 0, left: 0, right: 0, aspectRatio: 2 / 3 }}>
          <ArtworkImage url={artUrl} resizeMode="cover" />
        </View>
      ) : (
        <ArtworkImage url={artUrl} resizeMode="cover" />
      )}
      <View layout={fill} style={{ background: heroFade }} />
      <View
        layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 }}
        style={{ background: gradient([rgba('#000000', 0.4), rgba('#000000', 0)]) }}
      />
    </View>
  ) : undefined

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.backdrop }}>
      <View layout={{ flex: 1 }}>
        <PullToRefresh
          onRefresh={handleRefresh}
          enabled={
            !viewingArtwork &&
            !selecting &&
            !menuOpen &&
            !watchMenu &&
            !seasonMenu &&
            !selectedPerson &&
            !episodeContext &&
            !contextTarget &&
            !downloadSheetOpen &&
            !manageDownloadsOpen
          }
          indicatorTop={insets.top + 14}
          capsuleColor={palette.tonal}
          capsuleBorder={palette.border}
          stickyBackdrop={stickyBackdrop}
          heroArtRef={heroArtRef}
        >
          <TitleSwipeContext.Provider value={tabSwipeController}>
            <List
              layout={{ flex: 1 }}
              estimatedItemSize={120}
              dataSource={titleSource}
              renderers={titleRenderers}
              contentPadding={{ bottom: 116 }}
              showsVerticalScrollIndicator={false}
            />
          </TitleSwipeContext.Provider>
        </PullToRefresh>
      </View>
      <TopFade color={colors.backdrop} />

      <View
        layout={{
          position: 'absolute',
          top: insets.top + 12,
          left: 16,
          right: 16,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <CircleButton
          icon={arrowLeft}
          onPress={() => navigation.goBack()}
          size={48}
          iconSize={22}
          background={palette.tonal}
          color={colors.ink}
          border={palette.border}
        />
        <View ref={moreTrigger}>
          <CircleButton
            icon={moreIcon}
            onPress={() => setMenuOpen((value) => !value)}
            size={48}
            iconSize={20}
            background={palette.tonal}
            color={colors.ink}
            border={palette.border}
          />
        </View>
      </View>

      {seasonMenu?.kind === 'season' ? (
        <FloatingMenu
          anchor={seasonMenu.anchor}
          width={244}
          surface={palette.surface}
          borderColor={palette.border}
          onClose={() => setSeasonMenu(null)}
        >
          {seasonOptions.map((seasonInfo) => (
            <FloatingMenuItem
              key={seasonInfo.number}
              label={`Season ${seasonInfo.number} (${seasonInfo.episodes})`}
              selected={seasonInfo.number === season}
              background={palette.elevated}
              onPress={() => {
                setSeason(seasonInfo.number)
                setSelectedEpisodes([])
                setSeasonMenu(null)
              }}
            />
          ))}
        </FloatingMenu>
      ) : null}

      {seasonMenu?.kind === 'sort' ? (
        <FloatingMenu
          anchor={seasonMenu.anchor}
          align="end"
          width={184}
          surface={palette.surface}
          borderColor={palette.border}
          onClose={() => setSeasonMenu(null)}
        >
          {(['oldest', 'newest'] as const).map((order) => (
            <FloatingMenuItem
              key={order}
              label={order === 'oldest' ? 'Oldest first' : 'Newest first'}
              selected={episodeSort === order}
              background={palette.elevated}
              onPress={() => {
                setEpisodeSort(order)
                setSeasonMenu(null)
              }}
            />
          ))}
        </FloatingMenu>
      ) : null}

      {seasonMenu?.kind === 'actions' ? (
        <FloatingMenu
          anchor={seasonMenu.anchor}
          align="end"
          width={244}
          surface={palette.surface}
          borderColor={palette.border}
          onClose={() => setSeasonMenu(null)}
        >
          {canDownloadSeries ? (
            <FloatingMenuItem
              label={`Download Season ${season}`}
              icon={downloadIcon}
              background={palette.elevated}
              onPress={() => {
                setSeasonMenu(null)
                setDownloadSheetOpen(true)
              }}
            />
          ) : null}
          <FloatingMenuItem
            label={seasonWatched ? 'Mark as unseen' : 'Mark as seen'}
            icon={seasonWatched ? eyeOffIcon : plusIcon}
            background={palette.elevated}
            onPress={toggleSeasonWatched}
          />
          <FloatingMenuItem
            label="Select episodes"
            icon={checkIcon}
            background={palette.elevated}
            onPress={() => {
              setSeasonMenu(null)
              startSelection()
            }}
          />
        </FloatingMenu>
      ) : null}

      {menuOpen ? (
        <View layout={fill}>
          <Pressable
            onPress={() => setMenuOpen(false)}
            layout={fill}
            pressScale={1}
            pressOpacity={1}
          />
          <View
            layout={{
              position: 'absolute',
              top: insets.top + 68,
              right: 16,
              width: 244,
              padding: 6,
              borderWidth: 0.75,
            }}
            style={{
              background: palette.surface,
              borderColor: palette.border,
              cornerRadius: 22,
              boxShadow: shadows.menuShadow,
            }}
          >
            <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 16 }}>
              <MenuRow
                icon={watchStatus ? watchStatusOption(watchStatus).icon : bookmarkIcon}
                label={
                  watchStatus
                    ? `Watchlist: ${watchStatusOption(watchStatus).label}`
                    : 'Add to Watchlist'
                }
                background={palette.elevated}
                onPress={() => {
                  setMenuOpen(false)
                  openWatchMenu(moreTrigger.current, 'end')
                }}
              />
              {title.tmdbId > 0 && preferences.metadataEnabled ? (
                <MenuRow
                  icon={cloudIcon}
                  label="Find similar titles"
                  background={palette.elevated}
                  onPress={() => {
                    setMenuOpen(false)
                    navigation.navigate('Pebbly', { page: 'discover', id: title.id })
                  }}
                />
              ) : null}
              {remotePlayer ? (
                <MenuRow
                  icon={playIcon}
                  label="Open Pebbly player"
                  background={palette.elevated}
                  onPress={() => {
                    setMenuOpen(false)
                    void Linking.openURL(remotePlayer)
                      .then(() => {
                        if (!watchStatus || watchStatus === 'watch-later')
                          setWatchStatus(title.id, 'watching')
                      })
                      .catch(() => {})
                  }}
                />
              ) : null}
              {canDownloadMovie ? (
                <MenuRow
                  icon={movieDownload?.status === 'completed' ? slidersIcon : downloadIcon}
                  label={
                    movieDownload
                      ? movieDownload.status === 'completed'
                        ? 'Manage download'
                        : movieDownload.status === 'paused'
                          ? `Download paused · ${downloadPercent(movieDownload)}%`
                          : movieDownload.status === 'downloading'
                            ? `Downloading · ${downloadPercent(movieDownload)}%`
                            : movieDownload.status === 'queued'
                              ? 'Download queued'
                              : 'Retry download'
                      : queueingDownload
                        ? 'Queueing…'
                        : 'Download'
                  }
                  background={palette.elevated}
                  onPress={() => {
                    setMenuOpen(false)
                    if (movieDownload && movieDownload.status !== 'failed') {
                      setManageDownloadsOpen(true)
                    } else if (canDownload && movieFileId) {
                      void download(movieFileId, title.name)
                    }
                  }}
                />
              ) : canDownloadSeries ? (
                <MenuRow
                  icon={downloadIcon}
                  label={titleDownloads.length > 0 ? 'Manage downloads' : 'Download'}
                  background={palette.elevated}
                  onPress={() => {
                    setMenuOpen(false)
                    if (titleDownloads.length > 0) setManageDownloadsOpen(true)
                    else setDownloadSheetOpen(true)
                  }}
                />
              ) : null}
              {title.source === 'local' ? (
                <MenuRow
                  icon={searchIcon}
                  label={title.tmdbId ? 'Edit title match' : 'Identify / edit'}
                  background={palette.elevated}
                  onPress={() => {
                    setMenuOpen(false)
                    navigation.push('IdentifyTitle', { id: title.id })
                  }}
                />
              ) : null}
              {!collectionsSynced || title.tmdbId ? (
                <MenuRow
                  icon={collectionsIcon}
                  label="Add to collection"
                  background={palette.elevated}
                  onPress={() => {
                    setMenuOpen(false)
                    if (customCollections.length) {
                      navigation.navigate('CustomCollection', { add: title.id })
                    } else {
                      navigation.navigate('CustomCollection', { create: true, add: title.id })
                    }
                  }}
                />
              ) : null}
              <MenuRow
                icon={isHidden(title.id) ? plusIcon : eyeOffIcon}
                label={isHidden(title.id) ? 'Restore' : 'Hide this title'}
                background={palette.elevated}
                onPress={() => {
                  const hiding = !isHidden(title.id)
                  toggleHidden(title.id)
                  setMenuOpen(false)
                  if (hiding) navigation.goBack()
                }}
              />
              {canDeleteLocal ? (
                <MenuRow
                  icon={trashIcon}
                  label="Delete from device"
                  background={palette.elevated}
                  danger
                  onPress={() => {
                    setMenuOpen(false)
                    setContextTarget({
                      title,
                      initialMode: 'delete',
                      onDeleted: () => navigation.goBack(),
                    })
                  }}
                />
              ) : null}
            </View>
          </View>
        </View>
      ) : null}

      {watchMenu && watchStatus ? (
        <FloatingMenu
          anchor={watchMenu.anchor}
          align={watchMenu.align}
          width={244}
          surface={palette.surface}
          borderColor={palette.border}
          onClose={() => setWatchMenu(null)}
        >
          {watchStatusOptions
            .filter((option) => !option.seriesOnly || title.kind === 'series')
            .map((option) => (
              <FloatingMenuItem
                key={option.value}
                label={option.label}
                icon={option.icon}
                selected={watchStatus === option.value}
                background={palette.elevated}
                onPress={() => {
                  setWatchStatus(title.id, option.value)
                  setWatchMenu(null)
                }}
              />
            ))}
          <Text
            weight="bold"
            fontSize={11}
            color={colors.muted}
            layout={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 4 }}
          >
            MOOD
          </Text>
          {watchMoodOptions.map((option) => (
            <FloatingMenuItem
              key={option.value}
              label={option.label}
              icon={option.icon}
              selected={watchMood === option.value}
              background={palette.elevated}
              onPress={() => {
                setMood(title.id, option.value)
                setWatchMenu(null)
              }}
            />
          ))}
          {watchMood ? (
            <FloatingMenuItem
              label="No mood"
              icon={noMoodIcon}
              background={palette.elevated}
              onPress={() => {
                setMood(title.id, null)
                setWatchMenu(null)
              }}
            />
          ) : null}
          <View layout={{ height: 6 }} />
          <FloatingMenuItem
            label="Remove from Watchlist"
            icon={trashIcon}
            background={palette.elevated}
            onPress={() => {
              removeWatchlist(title.id)
              setWatchMenu(null)
            }}
          />
        </FloatingMenu>
      ) : null}

      {selecting ? (
        <View
          layout={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: Math.max(insets.bottom, 12),
            padding: 8,
            flexDirection: 'row',
            gap: 10,
            borderWidth: 0.75,
          }}
          style={{
            background: palette.surface,
            borderColor: palette.border,
            cornerRadius: 999,
            boxShadow: shadows.dockShadow,
          }}
        >
          <View layout={{ flex: 1 }}>
            <SecondaryButton label="Clear" onPress={clearSelection} />
          </View>
          <View layout={{ flex: 1 }}>
            <PrimaryButton
              label="Mark as finished"
              onPress={finishSelected}
              disabled={!selectedEpisodes.length}
              haptic="success"
            />
          </View>
        </View>
      ) : blockedMessage ? (
        <View
          layout={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: Math.max(insets.bottom, 12),
            padding: 8,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            borderWidth: 0.75,
          }}
          style={{
            background: palette.surface,
            borderColor: palette.border,
            cornerRadius: 999,
            boxShadow: shadows.dockShadow,
          }}
        >
          <View
            layout={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingLeft: 12,
              paddingRight: 4,
            }}
          >
            <Icon
              source={blockedReason === 'family' ? lockIcon : eyeOffIcon}
              size={16}
              color={colors.muted}
            />
            <Text
              weight="bold"
              fontSize={14}
              lineHeight={18}
              color={colors.ink}
              numberOfLines={1}
              layout={{ flex: 1 }}
            >
              {blockedMessage}
            </Text>
          </View>
          <Button
            label="Settings"
            variant="tonal"
            background={palette.elevated}
            onPress={() =>
              navigation.navigate('SettingsPage', {
                page: blockedReason === 'family' ? 'family' : 'hidden',
              })
            }
          />
        </View>
      ) : canPlay || trailer ? (
        <View
          layout={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: Math.max(insets.bottom, 12),
            padding: 8,
            borderWidth: 0.75,
          }}
          style={{
            background: palette.surface,
            borderColor: palette.border,
            cornerRadius: 999,
            boxShadow: shadows.dockShadow,
          }}
        >
          <ButtonGroup>
            {canPlay ? (
              <Button
                joined
                full
                icon={playIcon}
                label={playLabel}
                onPress={() => playEpisode(playSeason, playEpisodeNumber)}
              />
            ) : null}
            {trailer ? (
              <Button
                joined
                full={!canPlay}
                icon={filmIcon}
                label="Trailer"
                variant={canPlay ? 'tonal' : 'primary'}
                background={canPlay ? palette.elevated : undefined}
                onPress={() => {
                  void openTrailer(trailer).catch(() =>
                    setDownloadMessage('Could not open the trailer.'),
                  )
                }}
              />
            ) : null}
          </ButtonGroup>
        </View>
      ) : null}
      <CenterMenuModal
        open={Boolean(episodeContext)}
        title={
          episodeContext
            ? `S${episodeContext.season} E${episodeContext.episode} · ${episodeContext.name}`
            : undefined
        }
        onClose={() => setEpisodeContext(null)}
      >
        {episodeContext
          ? (() => {
              const epWatched = isEpisodeWatched(episodeContext.season, episodeContext.episode)
              const fileId = episodesFor(title, episodeContext.season).find(
                (entry) => entry.episode === episodeContext.episode,
              )?.fileId
              const epDownload = offlineDownloadFor(
                offlineDownloads,
                title,
                episodeContext.season,
                episodeContext.episode,
              )
              const epDownloaded = epDownload?.status === 'completed' && Boolean(epDownload.uri)
              const epActive =
                epDownload?.status === 'downloading' || epDownload?.status === 'queued'
              const epPaused = epDownload?.status === 'paused'
              const showDownload =
                !epDownloaded && !epActive && !epPaused && canDownload && Boolean(fileId)
              return (
                <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 18 }}>
                  {epActive ? (
                    <>
                      <Pressable
                        onPress={() => {
                          const key = epDownload.key
                          setEpisodeContext(null)
                          void pauseDownload(key).catch(() =>
                            setDownloadMessage('Could not pause the download.'),
                          )
                        }}
                        haptic="light"
                        layout={{
                          minHeight: 48,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingHorizontal: 14,
                        }}
                        style={{ background: colors.elevated, cornerRadius: 6 }}
                      >
                        <Icon source={pauseIcon} size={18} color={colors.ink} />
                        <Text weight="medium" fontSize={14.5} color={colors.ink}>
                          {epDownload.status === 'downloading'
                            ? `Pause download (${downloadPercent(epDownload)}%)`
                            : 'Pause download'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          const key = epDownload.key
                          setEpisodeContext(null)
                          void cancelDownload(key).catch(() =>
                            setDownloadMessage('Could not cancel the download.'),
                          )
                        }}
                        haptic="medium"
                        layout={{
                          minHeight: 48,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingHorizontal: 14,
                        }}
                        style={{ background: colors.elevated, cornerRadius: 6 }}
                      >
                        <Icon source={closeIcon} size={18} color={colors.danger} />
                        <Text weight="medium" fontSize={14.5} color={colors.danger}>
                          Cancel download
                        </Text>
                      </Pressable>
                    </>
                  ) : epPaused ? (
                    <>
                      <Pressable
                        onPress={() => {
                          const item = epDownload
                          setEpisodeContext(null)
                          void resumeDownload(item).catch((error) => {
                            setDownloadMessage(
                              error instanceof Error
                                ? error.message
                                : 'Could not resume the download.',
                            )
                          })
                        }}
                        haptic="light"
                        layout={{
                          minHeight: 48,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingHorizontal: 14,
                        }}
                        style={{ background: colors.elevated, cornerRadius: 6 }}
                      >
                        <Icon source={playIcon} size={18} color={colors.ink} />
                        <Text weight="medium" fontSize={14.5} color={colors.ink}>
                          {downloadPercent(epDownload) > 0
                            ? `Resume download (${downloadPercent(epDownload)}%)`
                            : 'Resume download'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          const key = epDownload.key
                          setEpisodeContext(null)
                          void cancelDownload(key).catch(() =>
                            setDownloadMessage('Could not cancel the download.'),
                          )
                        }}
                        haptic="medium"
                        layout={{
                          minHeight: 48,
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingHorizontal: 14,
                        }}
                        style={{ background: colors.elevated, cornerRadius: 6 }}
                      >
                        <Icon source={closeIcon} size={18} color={colors.danger} />
                        <Text weight="medium" fontSize={14.5} color={colors.danger}>
                          Cancel download
                        </Text>
                      </Pressable>
                    </>
                  ) : epDownloaded ? (
                    <Pressable
                      onPress={() => {
                        const key = epDownload.key
                        setEpisodeContext(null)
                        void cancelDownload(key).catch(() =>
                          setDownloadMessage('Could not remove the download.'),
                        )
                      }}
                      haptic="medium"
                      layout={{
                        minHeight: 48,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        paddingHorizontal: 14,
                      }}
                      style={{ background: colors.elevated, cornerRadius: 6 }}
                    >
                      <Icon source={trashIcon} size={18} color={colors.danger} />
                      <Text weight="medium" fontSize={14.5} color={colors.danger}>
                        Remove download
                      </Text>
                    </Pressable>
                  ) : showDownload ? (
                    <Pressable
                      onPress={() => {
                        const ep = episodeContext
                        setEpisodeContext(null)
                        downloadSingleEpisode(ep)
                      }}
                      disabled={queueingDownload}
                      haptic="light"
                      layout={{
                        minHeight: 48,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        paddingHorizontal: 14,
                      }}
                      style={{ background: colors.elevated, cornerRadius: 6 }}
                    >
                      <Icon source={downloadIcon} size={18} color={colors.ink} />
                      <Text weight="medium" fontSize={14.5} color={colors.ink}>
                        {epDownload?.status === 'failed' ? 'Retry download' : 'Download episode'}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => {
                      markEpisode(episodeContext)
                      setEpisodeContext(null)
                    }}
                    haptic="light"
                    layout={{
                      minHeight: 48,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 14,
                    }}
                    style={{ background: colors.elevated, cornerRadius: 6 }}
                  >
                    <Icon
                      source={epWatched ? eyeOffIcon : checkIcon}
                      size={18}
                      color={colors.ink}
                    />
                    <Text weight="medium" fontSize={14.5} color={colors.ink}>
                      {epWatched ? 'Mark as unseen' : 'Mark as seen'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      const id = episodeContext.id
                      setEpisodeContext(null)
                      startSelection(id)
                    }}
                    haptic="selection"
                    layout={{
                      minHeight: 48,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 14,
                    }}
                    style={{ background: colors.elevated, cornerRadius: 6 }}
                  >
                    <Icon source={plusIcon} size={18} color={colors.ink} />
                    <Text weight="medium" fontSize={14.5} color={colors.ink}>
                      Select
                    </Text>
                  </Pressable>
                </View>
              )
            })()
          : null}
      </CenterMenuModal>
      <BottomSheet
        open={downloadSheetOpen && canDownloadSeries}
        title={`Download ${title.name}`}
        scrollable
        onClose={() => setDownloadSheetOpen(false)}
      >
        {downloadSheetOpen && canDownloadSeries ? (
          <SeriesDownloadSheet
            title={title}
            seasonOptions={seasonOptions}
            initialSeason={season}
            canDownloadServer={canDownload}
            busy={queueingDownload}
            onDownloadServer={(items) => void downloadServerBatch(items)}
          />
        ) : null}
      </BottomSheet>
      <BottomSheet
        open={manageDownloadsOpen && titleDownloads.length > 0}
        title="Downloads"
        scrollable
        onClose={() => setManageDownloadsOpen(false)}
      >
        {manageDownloadsOpen && titleDownloads.length > 0 ? (
          <TitleDownloadsSheet
            downloads={titleDownloads}
            canDownloadMore={canDownloadSeries}
            onPause={(key) => {
              void pauseDownload(key).catch(() =>
                setDownloadMessage('Could not pause the download.'),
              )
            }}
            onResume={(item) => {
              void resumeDownload(item).catch((error) => {
                setDownloadMessage(
                  error instanceof Error ? error.message : 'Could not resume the download.',
                )
              })
            }}
            onCancel={(key) => {
              void cancelDownload(key).catch(() =>
                setDownloadMessage('Could not remove the download.'),
              )
            }}
            onDownloadMore={() => {
              setManageDownloadsOpen(false)
              setDownloadSheetOpen(true)
            }}
          />
        ) : null}
      </BottomSheet>
      <TitleContextMenu target={contextTarget} onClose={() => setContextTarget(null)} />
      <BottomSheet
        open={Boolean(selectedPerson)}
        title={personDetails?.name ?? selectedPerson?.name ?? ''}
        scrollable
        onClose={() => setSelectedPerson(null)}
      >
        {selectedPerson ? (
          <PersonDetailSheet
            person={selectedPerson}
            details={personDetails}
            loading={personLoading}
            bioExpanded={personBioExpanded}
            onToggleBio={() => setPersonBioExpanded((value) => !value)}
            matches={personMatches}
            credits={personCredits}
            online={online}
            canOpenOnline={false}
            onOpenTitle={(item) => {
              setSelectedPerson(null)
              if (item.source === 'online' && !getTitle(item.id)) registerOnlineTitle(item)
              navigation.push('Title', { id: item.id })
            }}
          />
        ) : null}
      </BottomSheet>
      {viewer ? <ArtworkViewer selection={viewer} onClose={() => setViewer(null)} /> : null}
    </View>
  )
}

function formatPersonDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return value
  const year = Number(match[1])
  const month = RELEASE_MONTHS[Number(match[2]) - 1]
  const day = Number(match[3])
  return month && day > 0 ? `${month} ${day}, ${year}` : value
}

function PersonDetailSheet({
  person,
  details,
  loading,
  bioExpanded,
  onToggleBio,
  matches,
  credits,
  online,
  canOpenOnline,
  onOpenTitle,
}: {
  person: CastMember
  details: PersonDetails | null
  loading: boolean
  bioExpanded: boolean
  onToggleBio: () => void
  matches: Title[]
  credits: Array<{ title: Title; role: string; popularity: number; inLibrary: boolean }>
  online: boolean
  canOpenOnline: boolean
  onOpenTitle: (item: Title) => void
}) {
  const colors = useColors()
  const { watchStatusFor } = useApp()
  const renderWatchPill = (titleId: string) => {
    const status = watchStatusFor(titleId)
    if (!status) return null
    const option = watchStatusOption(status)
    return (
      <View
        layout={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          paddingHorizontal: 8,
          paddingVertical: 4,
        }}
        style={{ background: colors.tonal, cornerRadius: 999 }}
      >
        <Icon source={option.icon} size={11} color={colors.ink} />
        <Text weight="bold" fontSize={10.5} color={colors.ink} numberOfLines={1}>
          {option.label}
        </Text>
      </View>
    )
  }
  const profile = details?.profilePath ?? person.profile
  const initials = person.name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2)
  const bio = details?.biography ?? ''
  const longBio = bio.length > 220
  const metaLines = [
    person.character ? `As ${person.character}` : '',
    details?.knownFor ? details.knownFor : '',
    details?.birthday
      ? `Born ${formatPersonDate(details.birthday)}${details.placeOfBirth ? ` · ${details.placeOfBirth}` : ''}`
      : (details?.placeOfBirth ?? ''),
  ].filter(Boolean)

  return (
    <View layout={{ paddingHorizontal: 8, gap: 16 }}>
      <View layout={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <View
          layout={{
            width: 72,
            height: 104,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          style={{ background: colors.surface, cornerRadius: 12 }}
        >
          {profile ? (
            <ArtworkImage
              url={posterUrl(profile, 'w185')}
              recyclingKey={`person:${details?.id ?? person.name}:${profile}`}
              fallback={
                <Text weight="black" fontSize={22} color={colors.muted}>
                  {initials || '?'}
                </Text>
              }
            />
          ) : (
            <Text weight="black" fontSize={22} color={colors.muted}>
              {initials || '?'}
            </Text>
          )}
        </View>
        <View layout={{ flex: 1, gap: 4 }}>
          {metaLines.map((line, index) => (
            <Text
              key={`${index}-${line}`}
              weight={index === 0 && person.character ? 'bold' : 'regular'}
              fontSize={index === 0 ? 14 : 12.5}
              lineHeight={18}
              color={index === 0 ? colors.ink : colors.muted}
            >
              {line}
            </Text>
          ))}
          {!metaLines.length && !loading ? (
            <Text weight="regular" fontSize={13} color={colors.muted}>
              Cast & crew details
            </Text>
          ) : null}
        </View>
      </View>

      {loading && !details ? (
        <View layout={{ gap: 8 }}>
          <SkeletonBlock width="100%" height={13} radius={4} />
          <SkeletonBlock width="92%" height={13} radius={4} />
          <SkeletonBlock width="68%" height={13} radius={4} />
        </View>
      ) : bio ? (
        <View layout={{ gap: 4 }}>
          <Text
            weight="regular"
            fontSize={13}
            lineHeight={20}
            numberOfLines={bioExpanded ? 0 : 4}
            color={alphaColor(colors.ink, 0.84)}
          >
            {bio}
          </Text>
          {longBio ? (
            <Pressable
              onPress={onToggleBio}
              haptic="selection"
              layout={{ alignSelf: 'flex-start', paddingVertical: 4 }}
            >
              <Text weight="bold" fontSize={12.5} color={colors.brand}>
                {bioExpanded ? 'Less' : 'Read more'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : !online && !matches.length ? (
        <Text weight="regular" fontSize={13} color={colors.muted}>
          Connect to the internet to load biography and full filmography from TMDB.
        </Text>
      ) : null}

      {matches.length > 0 ? (
        <View layout={{ gap: 8 }}>
          <Text weight="bold" fontSize={13} color={colors.muted}>
            In your library
          </Text>
          <SettingsGroup>
            {matches.slice(0, 8).map((item) => (
              <Pressable
                key={item.id}
                onPress={() => onOpenTitle(item)}
                haptic="light"
                layout={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  minHeight: 68,
                }}
                style={{ background: colors.elevated, cornerRadius: 6 }}
              >
                <Poster title={item} width={40} aspectRatio={2 / 3} radius={8} />
                <View layout={{ flex: 1, gap: 2 }}>
                  <Text weight="bold" fontSize={14} color={colors.ink} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text weight="regular" fontSize={12} color={colors.muted} numberOfLines={1}>
                    {[
                      item.year ? String(item.year) : '',
                      item.kind === 'series' ? 'TV Show' : 'Movie',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {renderWatchPill(item.id)}
                <Icon source={chevronRight} size={18} color={colors.muted} />
              </Pressable>
            ))}
          </SettingsGroup>
        </View>
      ) : null}

      {credits.length > 0 ? (
        <View layout={{ gap: 8 }}>
          <Text weight="bold" fontSize={13} color={colors.muted}>
            {canOpenOnline ? 'Known for' : 'Known credits (not in local library)'}
          </Text>
          <SettingsGroup>
            {credits.slice(0, 14).map((credit) => {
              const interactive = canOpenOnline || credit.inLibrary
              const subtitle = [
                credit.title.year ? String(credit.title.year) : '',
                credit.title.kind === 'series' ? 'TV Show' : 'Movie',
                credit.role ? credit.role : '',
              ]
                .filter(Boolean)
                .join(' · ')
              return (
                <Pressable
                  key={credit.title.id}
                  onPress={interactive ? () => onOpenTitle(credit.title) : undefined}
                  disabled={!interactive}
                  haptic="light"
                  layout={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    minHeight: 68,
                  }}
                  style={{
                    background: colors.elevated,
                    cornerRadius: 6,
                    opacity: interactive ? 1 : 0.72,
                  }}
                >
                  <Poster title={credit.title} width={40} aspectRatio={2 / 3} radius={8} />
                  <View layout={{ flex: 1, gap: 2 }}>
                    <Text weight="bold" fontSize={14} color={colors.ink} numberOfLines={1}>
                      {credit.title.name}
                    </Text>
                    <Text weight="regular" fontSize={12} color={colors.muted} numberOfLines={1}>
                      {subtitle}
                    </Text>
                  </View>
                  {renderWatchPill(credit.title.id)}
                  {interactive ? (
                    <Icon source={chevronRight} size={18} color={colors.muted} />
                  ) : null}
                </Pressable>
              )
            })}
          </SettingsGroup>
        </View>
      ) : !loading && matches.length === 0 && !bio ? (
        <Text weight="regular" fontSize={13} color={colors.muted}>
          No additional filmography details found for this person.
        </Text>
      ) : null}
    </View>
  )
}

function WatchlistPill({
  status,
  mood,
  onPress,
}: {
  status: WatchStatus | null
  mood: WatchMood | null
  onPress: () => void
}) {
  const colors = useColors()
  const option = status ? watchStatusOption(status) : null
  const moodOption = mood ? watchMoodOption(mood) : null

  if (!option) {
    return (
      <Pressable
        onPress={onPress}
        haptic="light"
        pressScale={0.97}
        layout={{
          minHeight: 46,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingHorizontal: 20,
        }}
        style={{ background: colors.tonal, cornerRadius: 999 }}
      >
        <Icon source={bookmarkIcon} size={17} color={colors.ink} />
        <Text weight="bold" fontSize={14.5} color={colors.ink} numberOfLines={1}>
          Add to Watchlist
        </Text>
      </Pressable>
    )
  }

  if (!moodOption) {
    return (
      <Pressable
        onPress={onPress}
        haptic="light"
        pressScale={0.97}
        layout={{
          minHeight: 46,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingHorizontal: 20,
        }}
        style={{ background: colors.brand, cornerRadius: 999 }}
      >
        <Icon source={option.icon} size={17} color={colors.onBrand} />
        <Text weight="bold" fontSize={14.5} color={colors.onBrand} numberOfLines={1}>
          {option.label}
        </Text>
      </Pressable>
    )
  }

  return (
    <Pressable
      onPress={onPress}
      haptic="light"
      pressScale={0.97}
      layout={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        overflow: 'hidden',
      }}
      style={{ cornerRadius: 999 }}
    >
      <View
        layout={{
          minHeight: 46,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          paddingLeft: 18,
          paddingRight: 14,
        }}
        style={{ background: colors.brand, cornerRadius: 8 }}
      >
        <Icon source={option.icon} size={17} color={colors.onBrand} />
        <Text weight="bold" fontSize={14.5} color={colors.onBrand} numberOfLines={1}>
          {option.label}
        </Text>
      </View>
      <View
        layout={{
          minHeight: 46,
          alignItems: 'center',
          justifyContent: 'center',
          paddingLeft: 12,
          paddingRight: 16,
        }}
        style={{ background: colors.tonal, cornerRadius: 8 }}
      >
        <Icon source={moodOption.icon} size={18} color={colors.ink} />
      </View>
    </Pressable>
  )
}

function TitleDownloadCard({
  kind,
  downloads,
  movieDownload,
  onPause,
  onResume,
  onCancel,
  onManage,
}: {
  kind: 'movie' | 'series'
  downloads: OfflineDownload[]
  movieDownload?: OfflineDownload
  onPause: (key: string) => void
  onResume: (item: OfflineDownload) => void
  onCancel: (key: string) => void
  onManage: () => void
}) {
  const colors = useColors()
  const active = downloads.filter(
    (item) => item.status === 'queued' || item.status === 'downloading',
  )
  const paused = downloads.filter((item) => item.status === 'paused')
  const completed = downloads.filter((item) => item.status === 'completed' && Boolean(item.uri))
  const failed = downloads.filter((item) => item.status === 'failed')

  if (kind === 'movie' && movieDownload) {
    const percent = downloadPercent(movieDownload)
    const isDownloading = movieDownload.status === 'downloading'
    const isQueued = movieDownload.status === 'queued'
    const isPaused = movieDownload.status === 'paused'
    const isCompleted = movieDownload.status === 'completed' && Boolean(movieDownload.uri)
    const isFailed = movieDownload.status === 'failed'
    const statusLabel = isDownloading
      ? percent > 0
        ? `Downloading · ${percent}%`
        : 'Downloading…'
      : isPaused
        ? percent > 0
          ? `Paused · ${percent}%`
          : 'Paused'
        : isQueued
          ? 'Download queued'
          : isCompleted
            ? 'Available offline'
            : movieDownload.error || 'Download failed'

    return (
      <View
        layout={{ gap: 10, padding: 14 }}
        style={{ background: colors.surface, cornerRadius: 18 }}
      >
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View
            layout={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}
            style={{
              background: isFailed ? alphaColor(colors.danger, 0.16) : colors.elevated,
              cornerRadius: 999,
            }}
          >
            <Icon
              source={isCompleted ? checkIcon : isPaused ? pauseIcon : downloadIcon}
              size={18}
              color={isFailed ? colors.danger : isCompleted ? colors.brand : colors.ink}
            />
          </View>
          <View layout={{ flex: 1, gap: 2 }}>
            <Text weight="bold" fontSize={14} color={colors.ink} numberOfLines={1}>
              {statusLabel}
            </Text>
            <Text weight="regular" fontSize={12} color={colors.muted} numberOfLines={1}>
              {movieDownload.name}
            </Text>
          </View>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {isDownloading || isQueued || isPaused ? (
              <Pressable
                onPress={() => (isPaused ? onResume(movieDownload) : onPause(movieDownload.key))}
                haptic="light"
                pressScale={0.94}
                layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
                style={{ background: colors.tonal, cornerRadius: 999 }}
              >
                <Icon source={isPaused ? playIcon : pauseIcon} size={16} color={colors.ink} />
              </Pressable>
            ) : null}
            {isPaused || isCompleted ? null : null}
            <Pressable
              onPress={() => onCancel(movieDownload.key)}
              haptic="medium"
              pressScale={0.94}
              layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              style={{ background: colors.tonal, cornerRadius: 999 }}
            >
              <Icon
                source={isCompleted || isFailed ? trashIcon : closeIcon}
                size={16}
                color={colors.danger}
              />
            </Pressable>
          </View>
        </View>
        {isDownloading || isQueued || isPaused ? (
          <View
            layout={{ height: 4, overflow: 'hidden' }}
            style={{ background: colors.elevated, cornerRadius: 999 }}
          >
            <View
              layout={{ height: 4, width: `${Math.max(4, percent)}%` }}
              style={{ background: isPaused ? colors.muted : colors.brand, cornerRadius: 999 }}
            />
          </View>
        ) : null}
      </View>
    )
  }

  const pending = [...active, ...paused]
  const avgPercent =
    pending.length > 0
      ? Math.round(pending.reduce((sum, item) => sum + downloadPercent(item), 0) / pending.length)
      : 100
  const headline =
    active.length > 0
      ? `Downloading ${active.length} ${active.length === 1 ? 'episode' : 'episodes'} · ${avgPercent}%`
      : paused.length > 0
        ? `Paused · ${paused.length} ${paused.length === 1 ? 'episode' : 'episodes'} (${avgPercent}%)`
        : completed.length > 0
          ? `${completed.length} ${completed.length === 1 ? 'episode' : 'episodes'} offline`
          : `${failed.length} ${failed.length === 1 ? 'download' : 'downloads'} failed`

  return (
    <View
      layout={{ gap: 10, padding: 14 }}
      style={{ background: colors.surface, cornerRadius: 18 }}
    >
      <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View
          layout={{ width: 38, height: 38, alignItems: 'center', justifyContent: 'center' }}
          style={{ background: colors.elevated, cornerRadius: 999 }}
        >
          <Icon
            source={active.length > 0 ? downloadIcon : paused.length > 0 ? pauseIcon : checkIcon}
            size={18}
            color={completed.length > 0 && pending.length === 0 ? colors.brand : colors.ink}
          />
        </View>
        <View layout={{ flex: 1, gap: 2 }}>
          <Text weight="bold" fontSize={14} color={colors.ink} numberOfLines={1}>
            {headline}
          </Text>
          <Text weight="regular" fontSize={12} color={colors.muted} numberOfLines={1}>
            {completed.length > 0 && pending.length > 0
              ? `${completed.length} ready offline`
              : 'Tap Manage to edit or cancel'}
          </Text>
        </View>
        <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          {active.length > 0 ? (
            <Pressable
              onPress={() => {
                for (const item of active) onPause(item.key)
              }}
              haptic="light"
              pressScale={0.94}
              layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              style={{ background: colors.tonal, cornerRadius: 999 }}
            >
              <Icon source={pauseIcon} size={16} color={colors.ink} />
            </Pressable>
          ) : paused.length > 0 ? (
            <Pressable
              onPress={() => {
                for (const item of paused) onResume(item)
              }}
              haptic="light"
              pressScale={0.94}
              layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
              style={{ background: colors.tonal, cornerRadius: 999 }}
            >
              <Icon source={playIcon} size={16} color={colors.ink} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={onManage}
            haptic="light"
            pressScale={0.95}
            layout={{
              height: 36,
              paddingHorizontal: 14,
              alignItems: 'center',
              justifyContent: 'center',
            }}
            style={{ background: colors.tonal, cornerRadius: 999 }}
          >
            <Text weight="bold" fontSize={12.5} color={colors.ink}>
              Manage
            </Text>
          </Pressable>
        </View>
      </View>
      {pending.length > 0 ? (
        <View
          layout={{ height: 4, overflow: 'hidden' }}
          style={{ background: colors.elevated, cornerRadius: 999 }}
        >
          <View
            layout={{ height: 4, width: `${Math.max(4, avgPercent)}%` }}
            style={{
              background: active.length > 0 ? colors.brand : colors.muted,
              cornerRadius: 999,
            }}
          />
        </View>
      ) : null}
    </View>
  )
}

function TitleDownloadsSheet({
  downloads,
  canDownloadMore,
  onPause,
  onResume,
  onCancel,
  onDownloadMore,
}: {
  downloads: OfflineDownload[]
  canDownloadMore: boolean
  onPause: (key: string) => void
  onResume: (item: OfflineDownload) => void
  onCancel: (key: string) => void
  onDownloadMore: () => void
}) {
  const colors = useColors()
  return (
    <View layout={{ paddingHorizontal: 8, gap: 12, paddingBottom: 8 }}>
      <SettingsGroup>
        {downloads.map((item) => {
          const percent = downloadPercent(item)
          const isActive = item.status === 'downloading' || item.status === 'queued'
          const isPaused = item.status === 'paused'
          const isCompleted = item.status === 'completed' && Boolean(item.uri)
          const statusText =
            item.error ||
            (item.status === 'downloading'
              ? percent > 0
                ? `Downloading · ${percent}%`
                : 'Downloading…'
              : isPaused
                ? percent > 0
                  ? `Paused · ${percent}%`
                  : 'Paused'
                : item.status === 'queued'
                  ? 'Queued'
                  : 'Available offline')
          return (
            <View
              key={item.key}
              layout={{ gap: 8, paddingHorizontal: 14, paddingVertical: 12 }}
              style={{ background: colors.elevated, cornerRadius: 6 }}
            >
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View layout={{ flex: 1, gap: 2 }}>
                  <Text weight="bold" fontSize={14} color={colors.ink} numberOfLines={1}>
                    {item.name}
                  </Text>
                  <Text
                    weight="regular"
                    fontSize={12}
                    color={item.error ? colors.danger : colors.muted}
                    numberOfLines={1}
                  >
                    {statusText}
                  </Text>
                </View>
                <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {isActive || isPaused ? (
                    <Pressable
                      onPress={() => (isPaused ? onResume(item) : onPause(item.key))}
                      haptic="light"
                      pressScale={0.94}
                      layout={{
                        width: 34,
                        height: 34,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      style={{ background: colors.tonal, cornerRadius: 999 }}
                    >
                      <Icon source={isPaused ? playIcon : pauseIcon} size={15} color={colors.ink} />
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => onCancel(item.key)}
                    haptic="medium"
                    pressScale={0.94}
                    layout={{
                      width: 34,
                      height: 34,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    style={{ background: colors.tonal, cornerRadius: 999 }}
                  >
                    <Icon
                      source={isCompleted || item.status === 'failed' ? trashIcon : closeIcon}
                      size={15}
                      color={colors.danger}
                    />
                  </Pressable>
                </View>
              </View>
              {isActive || isPaused ? (
                <View
                  layout={{ height: 4, overflow: 'hidden' }}
                  style={{ background: colors.surface, cornerRadius: 999 }}
                >
                  <View
                    layout={{ height: 4, width: `${Math.max(4, percent)}%` }}
                    style={{
                      background: isPaused ? colors.muted : colors.brand,
                      cornerRadius: 999,
                    }}
                  />
                </View>
              ) : null}
            </View>
          )
        })}
      </SettingsGroup>
      {canDownloadMore ? (
        <SecondaryButton
          label="Download more episodes"
          icon={downloadIcon}
          onPress={onDownloadMore}
        />
      ) : null}
    </View>
  )
}

const STAR_SIZE = 18

function StarRating({ rating }: { rating: number }) {
  const colors = useColors()
  const score = Math.max(0, Math.min(5, rating / 2))
  const totalWidth = STAR_SIZE * 5
  return (
    <View layout={{ width: totalWidth, height: STAR_SIZE, overflow: 'hidden' }}>
      <View layout={{ flexDirection: 'row' }}>
        {[0, 1, 2, 3, 4].map((index) => (
          <Icon
            key={index}
            source={starIcon}
            size={STAR_SIZE}
            color={alphaColor(colors.ink, 0.22)}
          />
        ))}
      </View>
      <View
        layout={{
          position: 'absolute',
          top: 0,
          left: 0,
          bottom: 0,
          width: (score / 5) * totalWidth,
          overflow: 'hidden',
        }}
      >
        <View layout={{ width: totalWidth, flexDirection: 'row' }}>
          {[0, 1, 2, 3, 4].map((index) => (
            <Icon key={index} source={starIcon} size={STAR_SIZE} color={colors.ink} />
          ))}
        </View>
      </View>
    </View>
  )
}

function useHorizontalScrollGuard(onHorizontalScroll: () => void) {
  const onHorizontalScrollRef = useRef(onHorizontalScroll)
  onHorizontalScrollRef.current = onHorizontalScroll

  const guardGestures = useMemo(() => {
    const pan = new PanGestureRecognizer()
    pan.gestureRecognizerShouldBegin = (recognizer, view) => {
      const t = recognizer.translation(view)
      const v = recognizer.velocity(view)
      if (Math.abs(t.x) > Math.abs(t.y) || Math.abs(v.x) > Math.abs(v.y)) {
        onHorizontalScrollRef.current()
      }
      return false
    }
    return [pan]
  }, [])

  useEffect(
    () => () => {
      for (const gesture of guardGestures) gesture.dispose()
    },
    [guardGestures],
  )

  return guardGestures
}

function uniquePaths(paths: (string | undefined)[]) {
  return [...new Set(paths.filter((path): path is string => Boolean(path)))]
}

type ArtworkSelection = { kind: 'Posters' | 'Backdrops'; paths: string[]; index: number }
type ArtworkCells = { thumbnail: { url: string; width: number; onPress: () => void } }

const artworkRenderers: ListRenderers<ArtworkCells> = {
  thumbnail: ({ item: { data } }) => (
    <View layout={{ paddingRight: 10 }}>
      <Pressable
        onPress={data.onPress}
        layout={{ width: data.width, height: 144, overflow: 'hidden' }}
        style={{ cornerRadius: 10 }}
      >
        <ArtworkImage url={data.url} recyclingKey={data.url} />
      </Pressable>
    </View>
  ),
}

function ArtworkRow({
  kind,
  paths,
  onOpen,
  onHorizontalScroll,
}: Pick<ArtworkSelection, 'kind' | 'paths'> & {
  onOpen: (value: ArtworkSelection) => void
  onHorizontalScroll: () => void
}) {
  const colors = useColors()
  const guardGestures = useHorizontalScrollGuard(onHorizontalScroll)
  const [source] = useState(() =>
    createListDataSource<ArtworkCells>({
      isContentEqualByType: { thumbnail: (a, b) => a.data.url === b.data.url },
    }),
  )
  const width = kind === 'Posters' ? 96 : 256
  // A visible thumbnail can be reused when the full image list arrives.
  const selection = useRef({ kind, paths, onOpen })
  selection.current = { kind, paths, onOpen }
  useEffect(() => {
    source.replaceData(
      paths.map((path) => ({
        key: path,
        type: 'thumbnail' as const,
        data: {
          url: posterUrl(path, kind === 'Posters' ? 'w342' : 'w780'),
          width,
          onPress: () => {
            const current = selection.current
            const index = current.paths.indexOf(path)
            if (index >= 0) current.onOpen({ kind: current.kind, paths: current.paths, index })
          },
        },
      })),
    )
  }, [source, kind, paths, width])
  useEffect(() => () => source.release(), [source])
  return (
    <View layout={{ gap: 12 }}>
      <View
        layout={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
        }}
      >
        <Text weight="bold" fontSize={18} color={colors.ink}>
          {kind}
        </Text>
        <Text weight="medium" fontSize={12} color={colors.muted}>
          {String(paths.length)}
        </Text>
      </View>
      <View gestureRecognizers={guardGestures}>
        <List
          horizontal
          layout={{ height: 144, flex: 0 }}
          estimatedItemSize={width + 10}
          dataSource={source}
          renderers={artworkRenderers}
          contentPadding={{ left: 20, right: 10 }}
          showsHorizontalScrollIndicator={false}
        />
      </View>
    </View>
  )
}

function ArtworkViewer({
  selection,
  onClose,
}: {
  selection: ArtworkSelection
  onClose: () => void
}) {
  const { paths, kind } = selection
  const [index, setIndex] = useState(selection.index)
  const insets = useSafeAreaInsets()
  const path = paths[index]!
  const preview = posterUrl(path, kind === 'Posters' ? 'w342' : 'w780')
  const url = kind === 'Posters' ? posterUrl(path, 'w780') : backdropUrl(path)
  return (
    <View layout={fill} style={{ background: '#000000' }}>
      <Pressable onPress={onClose} layout={fill} pressScale={1} pressOpacity={1}>
        <ArtworkImage
          url={preview}
          resizeMode="contain"
          shimmer={false}
          fallback={
            <View layout={{ ...fill, justifyContent: 'center', alignItems: 'center' }}>
              <Text fontSize={15} color="#ffffff">
                Image unavailable
              </Text>
            </View>
          }
        />
        {preview !== url ? <ArtworkImage url={url} resizeMode="contain" shimmer={false} /> : null}
      </Pressable>
      <View layout={{ position: 'absolute', top: insets.top + 12, right: insets.right + 16 }}>
        <CircleButton icon={closeIcon} onPress={onClose} />
      </View>
      <View
        layout={{
          position: 'absolute',
          bottom: insets.bottom + 14,
          alignSelf: 'center',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 4,
        }}
        style={{ background: 'rgba(0,0,0,0.7)', cornerRadius: 32 }}
      >
        {paths.length > 1 ? (
          <CircleButton
            icon={chevronLeft}
            disabled={index === 0}
            onPress={() => setIndex(index - 1)}
          />
        ) : null}
        <Text
          weight="medium"
          fontSize={14}
          color="#ffffff"
        >{`${kind}  ${index + 1} / ${paths.length}`}</Text>
        {paths.length > 1 ? (
          <CircleButton
            icon={chevronRight}
            disabled={index === paths.length - 1}
            onPress={() => setIndex(index + 1)}
          />
        ) : null}
      </View>
    </View>
  )
}

type CastMember = { id?: number; name: string; character: string; profile: string | null }
type CastCellTypes = {
  person: { member: CastMember; onPress: () => void }
}

const castRenderers: ListRenderers<CastCellTypes> = {
  person: ({ item }) => <CastCard member={item.data.member} onPress={item.data.onPress} />,
}

function createCastDataSource() {
  return createListDataSource<CastCellTypes>({
    isContentEqualByType: {
      person: (a, b) =>
        a.data.member.name === b.data.member.name &&
        a.data.member.character === b.data.member.character &&
        a.data.member.profile === b.data.member.profile,
    },
  })
}

function CastCard({ member, onPress }: { member: CastMember; onPress: () => void }) {
  const colors = useColors()
  const initials = member.name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
    .slice(0, 2)

  return (
    <View layout={{ paddingRight: 12 }}>
      <Pressable onPress={onPress} pressScale={0.96} layout={{ width: 100, gap: 6 }}>
        <View
          layout={{
            width: 100,
            height: 150,
            overflow: 'hidden',
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 0.5,
          }}
          style={{
            background: alphaColor(colors.ink, 0.14),
            borderColor: alphaColor(colors.ink, 0.18),
            cornerRadius: 12,
          }}
        >
          {member.profile ? (
            <ArtworkImage
              url={posterUrl(member.profile, 'w185')}
              recyclingKey={`cast:${member.name}:${member.profile}`}
              fallback={
                <Text weight="black" fontSize={22} color={colors.muted}>
                  {initials || '?'}
                </Text>
              }
            />
          ) : (
            <Text weight="black" fontSize={22} color={colors.muted}>
              {initials || '?'}
            </Text>
          )}
        </View>
        <View layout={{ gap: 2 }}>
          <Text weight="bold" fontSize={12.5} lineHeight={16} numberOfLines={2} color={colors.ink}>
            {member.name}
          </Text>
          {member.character ? (
            <Text
              weight="regular"
              fontSize={11}
              lineHeight={14}
              numberOfLines={1}
              color={colors.muted}
            >
              {member.character}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </View>
  )
}

function CastRow({
  people,
  onSelect,
  onHorizontalScroll,
}: {
  people: CastMember[]
  onSelect: (person: CastMember) => void
  onHorizontalScroll: () => void
}) {
  const colors = useColors()
  const [source] = useState(createCastDataSource)
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const guardGestures = useHorizontalScrollGuard(onHorizontalScroll)

  const items = useMemo<ListItem<CastCellTypes>[]>(
    () =>
      people.slice(0, 16).map((member, index) => ({
        key: `${member.name}-${index}`,
        type: 'person',
        data: {
          member,
          onPress: () => onSelectRef.current(member),
        },
      })),
    [people],
  )

  useEffect(() => {
    source.replaceData(items)
  }, [items, source])

  useEffect(() => () => source.release(), [source])

  return (
    <View layout={{ gap: 12 }}>
      <View
        layout={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 20,
        }}
      >
        <Text weight="bold" fontSize={18} color={colors.ink}>
          Cast & Crew
        </Text>
        <Text weight="medium" fontSize={12} color={colors.muted}>{`${people.length}`}</Text>
      </View>
      <View gestureRecognizers={guardGestures}>
        <List
          horizontal
          layout={{ height: 214, flex: 0 }}
          estimatedItemSize={112}
          dataSource={source}
          renderers={castRenderers}
          contentPadding={{ left: 20, right: 20 }}
          showsHorizontalScrollIndicator={false}
        />
      </View>
    </View>
  )
}

const RELEASE_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

function formatReleaseDate(releaseDate?: string, year?: number) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(releaseDate ?? '')
  if (match) {
    const parsedYear = Number(match[1])
    const month = RELEASE_MONTHS[Number(match[2]) - 1]
    const day = Number(match[3])
    if (month && day > 0) return `${month} ${day}, ${parsedYear}`
  }
  return year && year > 0 ? String(year) : ''
}

function OverviewBlock({
  overview,
  expanded,
  overflows,
  onOverflowsChange,
  onToggle,
}: {
  overview: string
  expanded: boolean
  overflows: boolean
  onOverflowsChange: (next: boolean) => void
  onToggle: () => void
}) {
  const colors = useColors()
  const clampedRef = useRef<ViewRef>(null)
  const fullRef = useRef<ViewRef>(null)

  useLayoutEffect(() => {
    if (!overview) {
      if (overflows) onOverflowsChange(false)
      return
    }
    let live = true
    let raf: number | null = null
    const measure = (attempt: number) => {
      if (!live) return
      const clamped = clampedRef.current?.getFrame()
      const full = fullRef.current?.getFrame()
      if (clamped && full && clamped.width > 0 && clamped.height > 0 && full.height > 0) {
        if (!expanded) {
          const next = full.height > clamped.height + 1
          if (next !== overflows) onOverflowsChange(next)
        }
        return
      }
      if (attempt < 8) raf = requestAnimationFrame(() => measure(attempt + 1))
    }
    measure(0)
    return () => {
      live = false
      if (raf !== null) cancelAnimationFrame(raf)
    }
  }, [overview, expanded, overflows, onOverflowsChange])

  return (
    <View layout={{ gap: 8 }}>
      <View>
        <View ref={clampedRef}>
          <Text
            weight="regular"
            fontSize={14}
            lineHeight={22}
            textAlign="center"
            numberOfLines={expanded ? 0 : 4}
            color={alphaColor(colors.ink, 0.8)}
          >
            {overview || 'No synopsis is available.'}
          </Text>
        </View>
        {overview ? (
          <View
            ref={fullRef}
            isUserInteractionEnabled={false}
            layout={{ position: 'absolute', top: 0, left: 0, right: 0 }}
            style={{ opacity: 0 }}
          >
            <Text
              weight="regular"
              fontSize={14}
              lineHeight={22}
              textAlign="center"
              numberOfLines={0}
              color={alphaColor(colors.ink, 0.8)}
            >
              {overview}
            </Text>
          </View>
        ) : null}
      </View>
      {overflows ? (
        <Pressable
          onPress={onToggle}
          layout={{
            alignSelf: 'center',
            minHeight: 44,
            justifyContent: 'center',
            paddingHorizontal: 12,
          }}
        >
          <Text weight="bold" fontSize={13} color={colors.brand}>
            {expanded ? 'Less Details' : 'More Details'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function MenuRow({
  label,
  icon,
  background,
  danger = false,
  onPress,
}: {
  label: string
  icon: Parameters<typeof Icon>[0]['source']
  background?: string
  danger?: boolean
  onPress: () => void
}) {
  const colors = useColors()
  const tint = danger ? colors.danger : colors.ink
  return (
    <Pressable
      onPress={onPress}
      haptic="light"
      pressScale={0.985}
      layout={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
      }}
      style={{ background: background ?? colors.elevated, cornerRadius: 6 }}
    >
      <Icon source={icon} size={18} color={tint} />
      <Text weight="medium" fontSize={14} color={tint} layout={{ flex: 1 }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

function SeriesDownloadSheet({
  title,
  seasonOptions,
  initialSeason,
  canDownloadServer,
  busy,
  onDownloadServer,
}: {
  title: Title
  seasonOptions: SeasonInfo[]
  initialSeason: number
  canDownloadServer: boolean
  busy: boolean
  onDownloadServer: (
    items: Array<{ fileId: number; label: string; season: number; episode: number }>,
  ) => void
}) {
  const colors = useColors()
  const seasons = seasonOptions.length
    ? seasonOptions
    : [{ number: initialSeason, episodes: 0, year: title.year }]
  const [dlSeason, setDlSeason] = useState(initialSeason)
  const [pickedIds, setPickedIds] = useState<string[]>([])

  useEffect(() => {
    setDlSeason(initialSeason)
    setPickedIds([])
  }, [initialSeason])

  const seasonEpisodes = useMemo(() => episodesFor(title, dlSeason), [title, dlSeason])
  const targets = useMemo(
    () => (canDownloadServer ? seasonEpisodes.filter((ep) => typeof ep.fileId === 'number') : []),
    [canDownloadServer, seasonEpisodes],
  )

  const toggleEpisode = (id: string) => {
    triggerHaptic('selection')
    setPickedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    )
  }

  const startDownload = (chosen: typeof targets) => {
    if (!chosen.length || busy) return
    onDownloadServer(
      chosen
        .filter((ep): ep is typeof ep & { fileId: number } => typeof ep.fileId === 'number')
        .map((ep) => ({
          fileId: ep.fileId,
          label: `${title.name} · S${ep.season} E${ep.episode} · ${ep.name}`,
          season: ep.season,
          episode: ep.episode,
        })),
    )
  }

  const selectedTargets = targets.filter((ep) => pickedIds.includes(ep.id))
  const allSelected = targets.length > 0 && selectedTargets.length === targets.length

  return (
    <View layout={{ paddingHorizontal: 8, gap: 14, paddingBottom: 8 }}>
      {seasons.length > 1 ? (
        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {seasons.map((entry) => (
            <Chip
              key={entry.number}
              label={`Season ${entry.number}`}
              selected={entry.number === dlSeason}
              onPress={() => {
                setDlSeason(entry.number)
                setPickedIds([])
              }}
            />
          ))}
        </View>
      ) : null}

      {targets.length === 0 ? (
        <Notice message={`No downloadable episodes found for Season ${dlSeason}.`} />
      ) : (
        <>
          <PrimaryButton
            label={busy ? 'Queueing…' : `Download full Season ${dlSeason} (${targets.length})`}
            icon={downloadIcon}
            disabled={busy}
            onPress={() => startDownload(targets)}
          />

          <View
            layout={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 2,
            }}
          >
            <SettingsSectionLabel>{`Or choose episodes · Season ${dlSeason}`}</SettingsSectionLabel>
            <Pressable
              onPress={() => {
                triggerHaptic('selection')
                setPickedIds(allSelected ? [] : targets.map((ep) => ep.id))
              }}
              layout={{ paddingHorizontal: 8, paddingVertical: 6 }}
            >
              <Text weight="bold" fontSize={12.5} color={colors.brand}>
                {allSelected ? 'Clear' : 'Select all'}
              </Text>
            </Pressable>
          </View>

          <SettingsGroup>
            {targets.map((ep, index) => {
              const checked = pickedIds.includes(ep.id)
              return (
                <SettingsRow
                  key={ep.id}
                  title={`E${ep.episode} · ${ep.name}`}
                  subtitle={ep.runtime ? `${ep.runtime} min` : undefined}
                  selected={checked}
                  onPress={() => toggleEpisode(ep.id)}
                  last={index === targets.length - 1}
                />
              )
            })}
          </SettingsGroup>

          {selectedTargets.length > 0 ? (
            <PrimaryButton
              label={
                busy
                  ? 'Queueing…'
                  : `Download ${selectedTargets.length} ${selectedTargets.length === 1 ? 'episode' : 'episodes'}`
              }
              icon={downloadIcon}
              disabled={busy}
              onPress={() => startDownload(selectedTargets)}
            />
          ) : null}
        </>
      )}
    </View>
  )
}
