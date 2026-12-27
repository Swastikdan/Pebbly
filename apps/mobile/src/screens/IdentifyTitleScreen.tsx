import {
  ScrollView,
  ScrollViewContent,
  TextInput,
  View,
  useKeyboardInset,
  useSafeAreaInsets,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import searchIcon from '@/assets/icons/search.svg'
import { SecondaryButton, SegmentedControl } from '@/components/Buttons'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { Poster } from '@/components/Poster'
import { Pressable } from '@/components/Pressable'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup, SettingsSectionLabel } from '@/components/Settings'
import { useTabSwipe } from '@/components/SwipeTabs'
import { IdentifyRowsSkeleton } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import { Toggle } from '@/components/Toggle'
import type { Title } from '@/data/catalog'
import { triggerHaptic } from '@/haptics'
import {
  seriesLocation,
  matchFrom,
  type EpisodeMetaOverride,
  type LocalMatch,
} from '@/local-library'
import type { RootStackParamList } from '@/navigation'
import { getTitle } from '@/data/catalog'
import { fetchTmdbSeasonEpisodes, loadOnlineTitle, searchOnline } from '@/online'
import { useApp } from '@/state'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

const IDENTIFY_KINDS = ['movie', 'tv'] as const

/** Library report / Media folders → Identify / edit: choose the TMDB movie or TV show. */
export function IdentifyTitleScreen({ route }: { route: { params: { id: string } } }) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const keyboardInset = useKeyboardInset()
  const { localTitles, libraryRoots, applyLocalMatch, applyFolderSeriesMatch, clearLocalMatch } =
    useApp()
  const local = useMemo(
    () => localTitles.find((entry) => entry.id === route.params.id) ?? getTitle(route.params.id),
    [localTitles, route.params.id],
  )
  const input = useRef<TextInputRef>(null)
  const [kind, setKind] = useState<'movie' | 'tv'>(() =>
    local?.kind === 'series' ? 'tv' : 'movie',
  )
  const [query, setQuery] = useState(local?.name ?? '')
  const [seasonText, setSeasonText] = useState(() => {
    const first = local?.seasons?.[0]?.number
    return String(first ?? 1)
  })
  const [episodeText, setEpisodeText] = useState('1')
  const [applyToFolder, setApplyToFolder] = useState(() => Boolean(local?.localFolder))
  const [results, setResults] = useState<Title[]>([])
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { gestures: tabSwipeGestures, contentRef: tabContentRef } = useTabSwipe({
    tabs: IDENTIFY_KINDS,
    value: kind,
    onChange: (nextKind) => {
      triggerHaptic('selection')
      setKind(nextKind)
      setResults([])
    },
    enabled: !busy,
  })

  const siblingCount = useMemo(() => {
    if (!local?.localFolder) return 0
    const root = libraryRoots.find((entry) => entry.uri === local.localFolder?.rootUri)
    if (!root) return 0
    return root.files.filter(
      (file) =>
        seriesLocation(file.relativePath || file.name).directory === local.localFolder?.directory,
    ).length
  }, [libraryRoots, local])

  useEffect(() => {
    if (local?.name) input.current?.setText(local.name)
    // Seed the field once for this title.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const trimmed = query.trim()
    if (!trimmed) {
      setResults([])
      setSearching(false)
      return
    }
    let live = true
    setSearching(true)
    setError('')
    const timer = setTimeout(() => {
      void searchOnline(trimmed, kind)
        .then((titles) => {
          if (!live) return
          setResults(titles.slice(0, 15))
        })
        .catch(() => {
          if (live) setError('Could not reach TMDB. Check your connection and try again.')
        })
        .finally(() => {
          if (live) setSearching(false)
        })
    }, 320)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, kind])

  const choose = async (result: Title) => {
    if (!local || busy) return
    const parsedSeason = Math.max(0, Number.parseInt(seasonText, 10) || 1)
    const parsedEpisode = Math.max(1, Number.parseInt(episodeText, 10) || 1)
    setBusy(true)
    setError('')
    try {
      const detail = (await loadOnlineTitle(result.id)) ?? result
      if (kind === 'tv') {
        const episodeMeta: Record<number, Record<number, EpisodeMetaOverride>> = {}
        const seasonNumbers =
          local.kind === 'series'
            ? (local.seasons?.map((s) => s.number) ?? [1])
            : applyToFolder && local.localFolder
              ? (detail.seasons?.map((s) => s.number).slice(0, 12) ?? [1])
              : [parsedSeason]
        await Promise.all(
          seasonNumbers.map(async (seasonNumber) => {
            const episodes = await fetchTmdbSeasonEpisodes(detail.tmdbId, seasonNumber).catch(
              () => [],
            )
            if (!episodes.length) return
            const map: Record<number, EpisodeMetaOverride> = {}
            for (const ep of episodes) {
              map[ep.episode] = {
                name: ep.name,
                overview: ep.overview,
                runtime: ep.runtime,
                stillPath: ep.stillPath,
                airDate: ep.airDate,
              }
            }
            episodeMeta[seasonNumber] = map
          }),
        )
        const match = matchFrom(detail, 'series', episodeMeta)
        if (local.kind !== 'series' && applyToFolder && local.localFolder) {
          applyFolderSeriesMatch(local.localFolder.rootUri, local.localFolder.directory, match)
        } else {
          applyLocalMatch(local.id, {
            ...match,
            ...(local.kind !== 'series' ? { season: parsedSeason, episode: parsedEpisode } : {}),
          })
        }
      } else {
        applyLocalMatch(local.id, matchFrom(detail, 'movie'))
      }
      triggerHaptic('success')
      navigation.goBack()
    } catch {
      triggerHaptic('error')
      setError('Could not save this match. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (!local) {
    return (
      <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
        <PageHeader title="Identify title" onBack={() => navigation.goBack()} />
      </View>
    )
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader title="Identify title" onBack={() => navigation.goBack()} />
      <View layout={{ flex: 1 }} gestureRecognizers={tabSwipeGestures}>
        <ScrollView
          layout={{ flex: 1 }}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
        >
          <ScrollViewContent
            layout={{
              paddingHorizontal: 20,
              paddingBottom: insets.bottom + keyboardInset + 28,
              gap: 16,
            }}
          >
            <SettingsGroup>
              <View
                layout={{ flexDirection: 'row', gap: 14, alignItems: 'center', padding: 14 }}
                style={{ background: colors.surface, cornerRadius: 6 }}
              >
                <Poster title={local} width={58} height={87} radius={8} />
                <View layout={{ flex: 1, gap: 3 }}>
                  <Text weight="bold" fontSize={16} numberOfLines={2} color={colors.ink}>
                    {local.name}
                  </Text>
                  <Text weight="regular" fontSize={12} color={colors.muted}>
                    {`${local.kind === 'series' ? 'TV show' : 'Movie'}${local.year ? ` · ${local.year}` : ''}`}
                  </Text>
                  <Text
                    weight="regular"
                    fontSize={12}
                    color={local.tmdbId ? colors.muted : colors.amber}
                  >
                    {local.tmdbId ? 'Identified with TMDB' : 'Choose the correct title'}
                  </Text>
                </View>
              </View>
            </SettingsGroup>

            <SegmentedControl
              value={kind}
              onChange={(nextKind) => {
                setKind(nextKind)
                setResults([])
              }}
              options={[
                { value: 'movie', label: 'Movie' },
                { value: 'tv', label: 'TV show' },
              ]}
            />

            <View ref={tabContentRef} layout={{ gap: 16 }}>
              <View
                layout={{
                  minHeight: 52,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                }}
                style={{ background: colors.surface, cornerRadius: 999 }}
              >
                <Icon source={searchIcon} size={18} color={colors.muted} />
                <TextInput
                  ref={input}
                  placeholder={kind === 'tv' ? 'TV show title' : 'Movie title'}
                  onTextChanged={(change) => setQuery(change.text)}
                  layout={{ minHeight: 52, flex: 1 }}
                />
              </View>

              {kind === 'tv' && local.kind !== 'series' ? (
                <View
                  layout={{ gap: 12, padding: 14 }}
                  style={{ background: colors.surface, cornerRadius: 16 }}
                >
                  {local.localFolder ? (
                    <View
                      layout={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <View layout={{ flex: 1, gap: 2 }}>
                        <Text weight="medium" fontSize={14} color={colors.ink}>
                          Identify folder as TV series
                        </Text>
                        <Text weight="regular" fontSize={12} color={colors.muted}>
                          {siblingCount > 1
                            ? `Group all ${siblingCount} videos in this folder into one TV show`
                            : 'Group videos in this folder into a TV show'}
                        </Text>
                      </View>
                      <Toggle value={applyToFolder} onValueChange={setApplyToFolder} />
                    </View>
                  ) : null}
                  {!applyToFolder || !local.localFolder ? (
                    <View layout={{ flexDirection: 'row', gap: 12 }}>
                      <View layout={{ flex: 1, gap: 6 }}>
                        <Text weight="medium" fontSize={12} color={colors.muted}>
                          Season
                        </Text>
                        <TextInput
                          defaultValue={seasonText}
                          placeholder="1"
                          onTextChanged={(change) => setSeasonText(change.text)}
                          layout={{ minHeight: 46, paddingHorizontal: 12 }}
                          style={{ background: colors.elevated, cornerRadius: 12 }}
                        />
                      </View>
                      <View layout={{ flex: 1, gap: 6 }}>
                        <Text weight="medium" fontSize={12} color={colors.muted}>
                          Episode
                        </Text>
                        <TextInput
                          defaultValue={episodeText}
                          placeholder="1"
                          onTextChanged={(change) => setEpisodeText(change.text)}
                          layout={{ minHeight: 46, paddingHorizontal: 12 }}
                          style={{ background: colors.elevated, cornerRadius: 12 }}
                        />
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {error ? <Notice message={error} /> : null}
              {local.tmdbId ? (
                <SecondaryButton
                  label="Remove match"
                  disabled={busy}
                  onPress={() => {
                    triggerHaptic('medium')
                    clearLocalMatch(local.id)
                    navigation.goBack()
                  }}
                />
              ) : null}

              {busy ? (
                <Text weight="regular" fontSize={14} color={colors.muted}>
                  Saving title and artwork…
                </Text>
              ) : searching ? (
                <IdentifyRowsSkeleton rows={3} />
              ) : results.length ? (
                <View layout={{ gap: 10 }}>
                  <SettingsSectionLabel>Choose the matching title</SettingsSectionLabel>
                  <SettingsGroup>
                    {results.map((result) => (
                      <Pressable
                        key={result.id}
                        onPress={() => void choose(result)}
                        haptic="light"
                        layout={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 14,
                          padding: 14,
                        }}
                        style={{ background: colors.surface, cornerRadius: 6 }}
                      >
                        <Poster title={result} width={58} height={87} radius={8} />
                        <View layout={{ flex: 1, gap: 4 }}>
                          <Text weight="bold" fontSize={15} numberOfLines={2} color={colors.ink}>
                            {result.name}
                          </Text>
                          <Text weight="regular" fontSize={12} color={colors.muted}>
                            {[
                              result.year ? String(result.year) : '',
                              result.rating ? `${result.rating.toFixed(1)} rating` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                          <Text
                            weight="regular"
                            fontSize={12}
                            lineHeight={17}
                            numberOfLines={3}
                            color={colors.muted}
                          >
                            {result.overview || 'No synopsis available.'}
                          </Text>
                        </View>
                      </Pressable>
                    ))}
                  </SettingsGroup>
                </View>
              ) : query.trim() ? (
                <Text weight="regular" fontSize={14} lineHeight={21} color={colors.muted}>
                  {kind === 'tv'
                    ? 'No TV shows match that title. Try a shorter name or release year.'
                    : 'No movies match that title. Try the release year or a shorter name.'}
                </Text>
              ) : null}
            </View>
          </ScrollViewContent>
        </ScrollView>
      </View>
    </View>
  )
}
