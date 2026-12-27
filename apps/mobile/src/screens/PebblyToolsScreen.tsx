import { nativeLibrary } from '@/local-library'
import { planWatchlistImport, exportWatchlist } from '@/watchlist-transfer'
import { type EpisodeMark, loadPebblyWatchlist } from '@/pebbly'
import { Linking } from 'nitro-ui-core'
import {
  Keyboard,
  ScrollView,
  ScrollViewContent,
  TextInput,
  View,
  useSafeAreaInsets,
  useKeyboardInset,
} from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import {
  PageHeader,
  SettingsGroup,
  SettingsRow,
  SettingsSectionLabel,
  PrimaryButton,
  SecondaryButton,
  SegmentedControl,
  Text,
  Notice,
  Toggle,
  Pressable,
  useColors,
} from '@/ui'
import { Poster } from '@/components/Poster'
import { SkeletonBlock } from '@/components/Skeleton'
import { getTitle, type Title } from '@/data/catalog'
import { pebblyAction, pebblyBaseUrl, type PebblyMediaType } from '@/pebbly'
import { onlineId, browsePebblyCatalog, getMetadataPreferences } from '@/online'
import { useApp, rememberPebblyTitle, pebblyIdentity } from '@/state'
import type { RootStackParamList, PebblyPage } from '@/navigation'

type Stack = StackNavigationProp<RootStackParamList>
type Params = RootStackParamList['Pebbly']
type Identity = { tmdbId: number; mediaType: PebblyMediaType }
type Seed = Identity & { title: string; year?: number }
type PickItem = Seed & {
  posterPath?: string | null
  reason?: string
  overview?: string
  rating?: number
  genreIds?: number[]
}
type Filters = {
  format: 'movie' | 'tv' | 'either'
  genres: string[]
  excludeGenres: string[]
  moods: string[]
  allGenres: boolean
  seeds: Seed[]
  from?: number
  to?: number
  maxMinutes?: number
  language?: string
}
type Result = {
  items: PickItem[]
  filters: Filters
  choices?: Seed[]
  clarify?: string
  checkCompleted?: boolean
}
type Preferences = {
  enabled: boolean
  library: boolean
  revision: number
  choices: (Seed & { feedback: string })[]
}
type Taste = {
  updatedAt?: number
  adventureLevel: 'familiar' | 'balanced' | 'adventurous'
  preferredMediaType: 'movie' | 'tv' | 'all'
  preferredGenres: string[]
  dislikedGenres: string[]
  dislikedThemes: string[]
  avoidTitles: string[]
}
type Release = Identity & {
  title: string | null
  image: string | null
  releaseDate: string
  subscribed: boolean
  notifyRelease: boolean
  notifyAvailability: boolean
}
type Alert = { id: string; title: string; body: string; readAt: number | null; createdAt: number }
type Activity = {
  id: string
  title: string | null
  action: string
  createdAt: number
  revertedAt: number | null
  nextStatus?: string
  nextReaction?: string
}
type Snapshot = { id: string; createdAt: number; itemCount: number }
type History = { id: string; createdAt: number; recommendations: PickItem[] }
type Insights = {
  year: number
  watchTimeMinutes: number
  completedTitles: number
  startedTitles: number
  watchedEpisodes: number
  averageRating: number | null
  topTitles: (Identity & { title: string | null; minutes: number })[]
}
const labels: Record<PebblyPage, string> = {
  transfer: 'Watchlist files',
  hub: 'Pebbly',
  discover: 'Discover',
  history: 'Past picks',
  calendar: 'Releases',
  alerts: 'Notifications',
  insights: 'Viewing insights',
  activity: 'Watchlist activity',
  backups: 'Watchlist backups',
  preferences: 'Personalization',
  taste: 'Taste profile',
  collection: 'Collection settings',
  catalog: 'Browse catalog',
}
const date = (at: number) => new Date(at).toLocaleString()
const keyOf = (item: Identity) => item.mediaType + ':' + item.tmdbId
function Field({
  hint,
  initial,
  change,
  max = 500,
}: {
  hint: string
  initial?: string
  change: (s: string) => void
  max?: number
}) {
  const colors = useColors()
  return (
    <View
      layout={{ paddingHorizontal: 16 }}
      style={{ background: colors.surface, cornerRadius: 18 }}
    >
      <TextInput
        defaultValue={initial}
        placeholder={hint}
        onBeforeTextChange={({ proposedText }) => proposedText.slice(0, max)}
        onTextChanged={(e) => change(e.text)}
        layout={{ minHeight: 54 }}
      />
    </View>
  )
}
function Switch({
  label,
  value,
  change,
}: {
  label: string
  value: boolean
  change: (v: boolean) => void
}) {
  return <SettingsRow title={label} right={<Toggle value={value} onValueChange={change} />} />
}
function Wrap({ children }: { children: ReactNode }) {
  return <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>
}
function Card({ item, children }: { item: PickItem; children?: ReactNode }) {
  const { isHidden, isFamilyAllowed, watchStatusFor, setWatchStatus } = useApp()
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const id = onlineId(item.mediaType, item.tmdbId)
  rememberPebblyTitle({
    ...item,
    image: item.posterPath ?? undefined,
    releaseDate: item.year?.toString(),
  })
  const title = getTitle(id)
  if (!title || isHidden(id) || !isFamilyAllowed(title)) return null
  const status = watchStatusFor(id)
  return (
    <View
      layout={{ padding: 14, gap: 12 }}
      style={{ background: colors.surface, cornerRadius: 20 }}
    >
      <Pressable
        onPress={() => navigation.navigate('Title', { id })}
        layout={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}
      >
        <Poster title={title} width={76} height={114} radius={12} />
        <View layout={{ flex: 1, gap: 5 }}>
          <Text weight="bold" fontSize={17}>
            {item.title}
          </Text>
          <Text color={colors.muted} fontSize={13}>
            {[
              item.mediaType === 'tv' ? 'Series' : 'Movie',
              item.year || title.year || '',
              item.rating ? item.rating.toFixed(1) + ' / 10' : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {item.reason || item.overview ? (
            <Text numberOfLines={3} fontSize={13} lineHeight={18}>
              {item.reason || item.overview}
            </Text>
          ) : null}
        </View>
      </Pressable>
      <Wrap>
        <SecondaryButton
          label={status ? 'Saved' : '+ Watchlist'}
          disabled={!!status}
          onPress={() => setWatchStatus(id, 'watch-later')}
        />
        {children}
      </Wrap>
    </View>
  )
}
export function PebblyToolsScreen({ route }: { route: { params: Params } }) {
  const { pebbly } = useApp()
  return (
    <Tools
      key={String(!!pebbly.token) + '-' + route.params.page + '-' + route.params.id}
      {...route.params}
    />
  )
}
function Tools({ page, id }: Params) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const keyboard = useKeyboardInset()
  const app = useApp()
  const { pebbly, online, syncPebbly, preferences, customCollections } = app
  const [plan, setPlan] = useState<ReturnType<typeof planWatchlistImport>>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [confirm, setConfirm] = useState('')
  const active = useRef(false)
  const alive = useRef(true)
  const connected = pebbly.token.startsWith('flux_tracking_')
  const go = (page: PebblyPage, id?: string) => navigation.push('Pebbly', { page, id })
  const open = (path: string) =>
    void Linking.openURL(pebblyBaseUrl(pebbly.url) + path).catch(() =>
      setError('Could not open Pebbly.'),
    )
  const call = <T,>(action: string, data: unknown = {}) => pebblyAction<T>(pebbly, action, data)
  const run = async (task: () => Promise<void>) => {
    if (active.current) return
    void Keyboard.dismiss().catch(() => {})
    setError('')
    setNotice('')
    setConfirm('')
    active.current = true
    setBusy(true)
    try {
      await task()
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : 'Please try again.')
    } finally {
      active.current = false
      if (alive.current) setBusy(false)
    }
  }
  const change = async (action: string, data: unknown, refresh = true) => {
    await call(action, data)
    if (!alive.current) return
    if (refresh) await syncPebbly()
    if (alive.current) await load()
    setNotice('Saved')
  }
  const [alerts, setAlerts] = useState<Alert[]>()
  const [history, setHistory] = useState<History[]>()
  const [expanded, setExpanded] = useState('')
  const [releases, setReleases] = useState<Release[]>()
  const [insights, setInsights] = useState<Insights>()
  const [year, setYear] = useState(new Date().getFullYear())
  const [activity, setActivity] = useState<Activity[]>()
  const [cursor, setCursor] = useState<string | null>()
  const [backups, setBackups] = useState<Snapshot[]>()
  const [prefs, setPrefs] = useState<Preferences>()
  const [taste, setTaste] = useState<Taste>()
  const loadActivity = async (after?: string) => {
    const result = await call<{ items: Activity[]; nextCursor: string | null }>(
      'getWatchlistActivity',
      { cursor: after },
    )
    setCursor(result.nextCursor)
    setActivity((prev) => (after ? [...(prev ?? []), ...result.items] : result.items))
  }
  async function load() {
    if (!online || !connected) return
    switch (page) {
      case 'discover':
      case 'preferences':
        setPrefs(await call<Preferences>('getPreferences'))
        break
      case 'taste':
        setTaste(await call<Taste>('getTasteProfile'))
        break
      case 'history':
        setHistory(await call<History[]>('getRecommendationHistory'))
        break
      case 'calendar':
        setReleases(await call<Release[]>('getReleaseCalendar'))
        break
      case 'alerts':
        setAlerts(await call<Alert[]>('listNotifications'))
        break
      case 'activity':
        await loadActivity()
        break
      case 'backups':
        setBackups(await call<Snapshot[]>('getWatchlistSnapshots', { limit: 50 }))
        break
      case 'insights':
        setInsights(await call<Insights>('getViewingInsights', { year }))
        break
    }
  }
  useEffect(() => {
    alive.current = true
    void run(load)
    return () => {
      alive.current = false
    }
  }, [page, online, year])
  const preference = (action: object) =>
    run(() => change('updatePreferences', { revision: prefs?.revision, action }, false))
  const section = (pages: PebblyPage[]) => (
    <SettingsGroup>
      {pages.map((p) => (
        <SettingsRow key={p} title={labels[p]} navigation onPress={() => go(p)} />
      ))}
    </SettingsGroup>
  )
  const link = () => navigation.navigate('SettingsPage', { page: 'pebbly' })
  const candidates =
    page !== 'hub'
      ? []
      : app.watchlist
          .map(getTitle)
          .filter((t): t is Title =>
            Boolean(
              t &&
              t.tmdbId > 0 &&
              !app.isHidden(t.id) &&
              app.isFamilyAllowed(t) &&
              app.watchStatusFor(t.id) === 'watch-later',
            ),
          )
  const daily = candidates[Math.floor(Date.now() / 86400000) % Math.max(1, candidates.length)]
  const [query, setQuery] = useState('')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [result, setResult] = useState<Result>()
  const [privateMode, setPrivateMode] = useState(true)
  const [excluded, setExcluded] = useState<string[]>([])
  const [boost, setBoost] = useState<number[]>([])
  const [avoid, setAvoid] = useState<number[]>([])
  const [saved, setSaved] = useState(false)
  const source = id ? getTitle(id) : undefined
  const [referenceList, setReferenceList] = useState(Boolean(id && !source))
  const references =
    (id && page === 'discover'
      ? customCollections.find((c) => c.id === id)?.titleIds
      : undefined) ?? app.watchlist
  const identity = id ? pebblyIdentity(id) : null
  const [filters, setFilters] = useState<Filters>({
    format: 'either',
    genres: [],
    excludeGenres: [],
    moods: [],
    allGenres: false,
    seeds: source && identity ? [{ ...identity, title: source.name }] : [],
  })
  const discover = (options: { seeds?: Seed[]; checkCompleted?: boolean; more?: boolean } = {}) =>
    run(async () => {
      const skip = options.more
        ? [...new Set([...excluded, ...(result?.items.map(keyOf) ?? [])])].slice(-100)
        : excluded
      const response = await call<Result>('discover', {
        filters: { ...filters, seeds: options.seeds ?? filters.seeds },
        text: options.seeds || options.more ? '' : query.trim(),
        checkCompleted: options.checkCompleted,
        privateMode,
        excluded: skip,
        boost,
        avoid,
      })
      setResult(response)
      setSaved(false)
      setFilters(response.filters)
      setExcluded(skip)
    })
  const [catalogKind, setCatalogKind] = useState<'movie' | 'tv'>('movie')
  const [catalogMode, setCatalogMode] = useState<'upcoming' | 'genre' | 'keyword'>('upcoming')
  const [catalog, setCatalog] = useState<Title[]>()
  const [more, setMore] = useState(false)
  const [catalogPage, setCatalogPage] = useState(0)
  const browse = (page: number) =>
    run(async () => {
      const response = await browsePebblyCatalog(catalogKind, catalogMode, query.trim(), page)
      setCatalog((prev) => (page === 1 ? response.titles : [...(prev ?? []), ...response.titles]))
      setMore(response.more)
      setCatalogPage(page)
    })
  const collection = customCollections.find((c) => c.id === id)
  const [description, setDescription] = useState(collection?.description ?? '')
  const [selection, setSelection] = useState<string[]>([])
  const bulk = (action: string, extra: object = {}) =>
    run(async () => {
      await change('bulkUpdateListItems', {
        action,
        listId: id,
        items: selection.map(pebblyIdentity).filter(Boolean),
        ...extra,
      })
      setSelection([])
    })
  const empty = (items?: unknown[]) =>
    items?.length === 0 ? <Notice message="Nothing here yet." /> : null
  const destructive = (key: string, label: string, task: () => Promise<void>) =>
    confirm === key ? (
      <Wrap>
        <SecondaryButton label="Cancel" onPress={() => setConfirm('')} />
        <SecondaryButton
          label={'Confirm ' + label.toLowerCase()}
          disabled={busy}
          onPress={() => void run(task)}
        />
      </Wrap>
    ) : (
      <SecondaryButton disabled={busy} label={label} onPress={() => setConfirm(key)} />
    )
  const content = () => {
    if (page === 'hub')
      return (
        <>
          {daily ? (
            <>
              <SettingsSectionLabel>Today’s pick</SettingsSectionLabel>
              <Card
                item={{
                  title: daily.name,
                  mediaType: daily.kind === 'movie' ? 'movie' : 'tv',
                  tmdbId: daily.tmdbId,
                  year: daily.year,
                  rating: daily.rating,
                  posterPath: daily.posterPath,
                  overview: daily.overview,
                }}
              />
            </>
          ) : null}
          <PrimaryButton label="Discover" onPress={() => go('discover')} />
          {section(['catalog', 'history', 'calendar', 'alerts'])}
          <SettingsSectionLabel>Tracking</SettingsSectionLabel>
          {section(['insights', 'activity', 'backups'])}
          <SettingsSectionLabel>Account</SettingsSectionLabel>
          {section(['preferences', 'taste'])}
          <SettingsGroup>
            <SettingsRow
              title="Pebbly sync"
              value={pebbly.token ? 'Linked' : 'Link device'}
              onPress={link}
              navigation
            />
            <SettingsRow
              title="Import or export watchlist"
              onPress={() => go('transfer')}
              navigation
            />
            <SettingsRow
              title="Privacy center"
              subtitle="Export account data or manage deletion on the web"
              onPress={() => open('/privacy')}
              navigation
            />
          </SettingsGroup>
        </>
      )
    if ((page === 'discover' || page === 'catalog') && !preferences.metadataEnabled)
      return <Notice message="Enable online metadata in Settings to browse titles." />
    if (page === 'catalog')
      return (
        <>
          <SegmentedControl
            value={catalogKind}
            onChange={(value) => {
              setCatalogKind(value)
              setCatalog(undefined)
            }}
            options={[
              { label: 'Movies', value: 'movie' },
              { label: 'Series', value: 'tv' },
            ]}
          />
          <SegmentedControl
            value={catalogMode}
            onChange={(value) => {
              setCatalogMode(value)
              setCatalog(undefined)
            }}
            options={[
              { label: 'Upcoming', value: 'upcoming' },
              { label: 'Genre', value: 'genre' },
              { label: 'Keyword', value: 'keyword' },
            ]}
          />
          {catalogMode !== 'upcoming' ? (
            <Field
              hint={catalogMode === 'genre' ? 'Comedy, drama, adventure…' : 'Time travel, space…'}
              change={(v) => {
                setQuery(v)
                setCatalog(undefined)
              }}
              max={90}
            />
          ) : null}
          <PrimaryButton
            label="Browse"
            disabled={!online || busy || (catalogMode !== 'upcoming' && !query.trim())}
            onPress={() => void browse(1)}
          />
          {empty(catalog)}
          {catalog?.map((t) => (
            <Card
              key={t.id}
              item={{
                title: t.name,
                mediaType: t.kind === 'movie' ? 'movie' : 'tv',
                tmdbId: t.tmdbId,
                year: t.year,
                rating: t.rating,
                overview: t.overview,
              }}
            />
          ))}
          {catalog && more ? (
            <SecondaryButton
              label="Load more"
              disabled={busy}
              onPress={() => void browse(catalogPage + 1)}
            />
          ) : null}
        </>
      )
    if (!connected)
      return (
        <>
          <Notice
            message={
              pebbly.token
                ? 'Reconnect to approve episode tracking and Discover.'
                : 'Link your Pebbly account to use this feature.'
            }
          />
          <PrimaryButton
            label={pebbly.token ? 'Manage connection' : 'Link Pebbly'}
            onPress={link}
          />
          <SecondaryButton label="Browse without an account" onPress={() => go('catalog')} />
        </>
      )
    if (!online)
      return (
        <Notice message="You’re offline. Watchlist and episode changes sync when you reconnect." />
      )
    switch (page) {
      case 'transfer':
        return (
          <>
            <PrimaryButton
              label="Export JSON"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  await syncPebbly()
                  if (!alive.current) return
                  const [items, episodes] = await Promise.all([
                    loadPebblyWatchlist(pebbly.url, pebbly.token),
                    call<EpisodeMark[]>('getAllEpisodeProgress'),
                  ])
                  if (
                    alive.current &&
                    (await nativeLibrary().saveWatchlist(exportWatchlist(items, episodes)))
                  )
                    setNotice('Watchlist exported')
                })
              }
            />
            <SecondaryButton
              label="Choose JSON file"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  setPlan(undefined)
                  const json = await nativeLibrary().pickWatchlist()
                  if (json) setPlan(planWatchlistImport(json))
                })
              }
            />
            {plan ? (
              <>
                <Notice
                  message={
                    plan.count +
                    ' titles · ' +
                    plan.skipped +
                    ' skipped. Importing updates matching titles and adds watched episodes to your account.'
                  }
                />
                <PrimaryButton
                  label="Import to Pebbly"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await syncPebbly()
                      for (const [index, batch] of plan.batches.entries()) {
                        if (!alive.current) return
                        await call('importWatchlist', {
                          ...batch,
                          final: index === plan.batches.length - 1,
                        })
                      }
                      await syncPebbly()
                      setPlan(undefined)
                      setNotice('Imported ' + plan.count + ' titles')
                    })
                  }
                />
              </>
            ) : null}
          </>
        )
      case 'discover':
        return (
          <>
            <Wrap>
              <SecondaryButton label="Browse catalog" onPress={() => go('catalog')} />
              <SecondaryButton label="Past picks" onPress={() => go('history')} />
            </Wrap>
            {filters.seeds.map((seed) => (
              <SettingsRow
                key={keyOf(seed)}
                title={'Like ' + seed.title}
                value="Remove"
                onPress={() =>
                  setFilters({ ...filters, seeds: filters.seeds.filter((x) => x !== seed) })
                }
              />
            ))}
            <SecondaryButton
              label={referenceList ? 'Close titles' : 'Choose a reference title'}
              onPress={() => setReferenceList(!referenceList)}
            />
            {referenceList ? (
              <SettingsGroup>
                {references.map((ref) => {
                  const t = getTitle(ref)
                  const identity = pebblyIdentity(ref)
                  return t && identity && !app.isHidden(ref) && app.isFamilyAllowed(t) ? (
                    <SettingsRow
                      key={ref}
                      title={t.name}
                      selected={filters.seeds.some((s) => keyOf(s) === keyOf(identity))}
                      onPress={() => {
                        const seeds = filters.seeds.filter((s) => keyOf(s) !== keyOf(identity))
                        setFilters({
                          ...filters,
                          seeds:
                            seeds.length < filters.seeds.length
                              ? seeds
                              : [...seeds, { ...identity, title: t.name }].slice(-2),
                        })
                      }}
                    />
                  ) : null
                })}
              </SettingsGroup>
            ) : null}
            <Field hint="A tense mystery under 100 minutes" change={setQuery} />
            <SegmentedControl
              value={filters.format}
              onChange={(format) => setFilters({ ...filters, format })}
              options={[
                { value: 'either', label: 'Both' },
                { value: 'movie', label: 'Movies' },
                { value: 'tv', label: 'Series' },
              ]}
            />
            <SecondaryButton
              label={optionsOpen ? 'Hide filters' : 'Filters'}
              onPress={() => setOptionsOpen(!optionsOpen)}
            />
            {optionsOpen ? (
              <View layout={{ gap: 10 }}>
                <Field
                  hint="Genres, separated by commas"
                  initial={filters.genres.join(', ')}
                  change={(v) =>
                    setFilters({
                      ...filters,
                      genres: v
                        .split(',')
                        .map((g) => g.trim())
                        .filter(Boolean)
                        .slice(0, 10),
                    })
                  }
                />
                <Field
                  hint="Exclude genres"
                  initial={filters.excludeGenres.join(', ')}
                  change={(v) =>
                    setFilters({
                      ...filters,
                      excludeGenres: v
                        .split(',')
                        .map((g) => g.trim())
                        .filter(Boolean)
                        .slice(0, 10),
                    })
                  }
                />
                <Switch
                  label="Match every genre"
                  value={filters.allGenres}
                  change={(allGenres) => setFilters({ ...filters, allGenres })}
                />
                <Field
                  hint="Language code, e.g. hi"
                  max={2}
                  initial={filters.language}
                  change={(v) =>
                    setFilters({ ...filters, language: v.trim().toLowerCase() || undefined })
                  }
                />
                {(['from', 'to', 'maxMinutes'] as const).map((key, i) => (
                  <Field
                    key={key}
                    max={4}
                    hint={['From year', 'Through year', 'Max minutes (movies)'][i]!}
                    initial={filters[key]?.toString()}
                    change={(v) => setFilters({ ...filters, [key]: Number(v) || undefined })}
                  />
                ))}
                <SecondaryButton
                  label="Clear filters"
                  onPress={() => {
                    setFilters({
                      format: 'either',
                      moods: [],
                      genres: [],
                      excludeGenres: [],
                      seeds: [],
                      allGenres: false,
                    })
                    setExcluded([])
                    setBoost([])
                    setAvoid([])
                    setOptionsOpen(false)
                    setResult(undefined)
                  }}
                />
              </View>
            ) : null}
            <Switch label="Private discovery" value={privateMode} change={setPrivateMode} />
            <PrimaryButton
              label={result ? 'Refine picks' : 'Find picks'}
              disabled={busy}
              onPress={() => void discover()}
            />
            {result?.clarify ? <Notice message={result.clarify} /> : null}
            {result?.choices?.map((seed) => (
              <SettingsRow
                key={keyOf(seed)}
                title={seed.title}
                value={String(seed.year ?? seed.mediaType)}
                onPress={() => void discover({ seeds: [seed] })}
              />
            ))}
            {result?.checkCompleted ? (
              <SecondaryButton
                label="Check completed titles this time"
                onPress={() => void discover({ checkCompleted: true })}
              />
            ) : null}
            {result?.items.length ? (
              <Wrap>
                <SecondaryButton
                  label={saved ? 'Saved to Past picks' : 'Save picks'}
                  disabled={saved || busy}
                  onPress={() =>
                    void run(async () => {
                      await call('saveDiscovery', result.items)
                      setSaved(true)
                      await syncPebbly()
                    })
                  }
                />
                <SecondaryButton
                  label="More picks"
                  disabled={busy}
                  onPress={() => void discover({ more: true })}
                />
              </Wrap>
            ) : null}
            {result?.items
              .filter((item) => !excluded.includes(keyOf(item)))
              .map((item) => (
                <Card key={keyOf(item)} item={item}>
                  <SecondaryButton
                    label="More like this"
                    onPress={() => {
                      setBoost([...new Set([...boost, ...(item.genreIds ?? [])])].slice(-60))
                      setFilters({ ...filters, seeds: [item] })
                      setNotice('Reference added. Refine picks to see similar titles.')
                    }}
                  />
                  <SecondaryButton
                    label="Less like this"
                    onPress={() => {
                      setAvoid([...new Set([...avoid, ...(item.genreIds ?? [])])].slice(-60))
                      setExcluded([...excluded, keyOf(item)].slice(-100))
                    }}
                  />
                  {prefs?.enabled && !privateMode ? (
                    <SecondaryButton
                      label="Remember"
                      onPress={() =>
                        void preference({ type: 'remember', choice: { ...item, feedback: 'like' } })
                      }
                    />
                  ) : null}
                </Card>
              ))}
            {result?.items.length && prefs?.enabled && !privateMode ? (
              <SecondaryButton label="Manage remembered titles" onPress={() => go('preferences')} />
            ) : null}
            {result && !result.clarify && !result.items.length ? (
              <Notice message="No matches. Try fewer filters." />
            ) : null}
          </>
        )
      case 'history':
        return (
          <>
            {empty(history)}
            {history?.map((row) => (
              <View key={row.id} layout={{ gap: 10 }}>
                <SettingsRow
                  title={date(row.createdAt)}
                  value={row.recommendations.length + ' picks'}
                  onPress={() => setExpanded(expanded === row.id ? '' : row.id)}
                />
                {expanded === row.id ? (
                  <>
                    {row.recommendations
                      .filter((item) => item.tmdbId)
                      .map((item) => (
                        <Card key={keyOf(item)} item={item} />
                      ))}
                    {destructive(row.id, 'Delete set', () =>
                      change('deleteRecommendation', { id: row.id }, false),
                    )}
                  </>
                ) : null}
              </View>
            ))}
          </>
        )
      case 'calendar':
        return (
          <>
            {empty(releases)}
            {releases?.map((r) => {
              const update = (release: boolean, availability: boolean) =>
                run(() =>
                  change(
                    release || availability ? 'subscribeToRelease' : 'unsubscribeFromRelease',
                    {
                      tmdbId: r.tmdbId,
                      mediaType: r.mediaType,
                      title: r.title ?? undefined,
                      releaseDate: r.releaseDate,
                      region: getMetadataPreferences().region,
                      notifyRelease: release,
                      notifyAvailability: availability,
                    },
                    false,
                  ),
                )
              return (
                <SettingsGroup key={keyOf(r)}>
                  <SettingsRow
                    title={r.title ?? 'Untitled'}
                    subtitle={r.releaseDate}
                    onPress={() =>
                      navigation.navigate('Title', { id: onlineId(r.mediaType, r.tmdbId) })
                    }
                    navigation
                  />
                  <Switch
                    label="Release alert"
                    value={r.notifyRelease}
                    change={(value) => void update(value, r.notifyAvailability)}
                  />
                  <Switch
                    label="Streaming availability"
                    value={r.notifyAvailability}
                    change={(value) => void update(r.notifyRelease, value)}
                  />
                </SettingsGroup>
              )
            })}
          </>
        )
      case 'alerts':
        return (
          <>
            {empty(alerts)}
            <SettingsGroup>
              {alerts?.map((a) => (
                <SettingsRow
                  key={a.id}
                  title={a.title}
                  subtitle={a.body + ' · ' + date(a.createdAt)}
                  value={a.readAt ? 'Read' : 'Mark read'}
                  onPress={
                    a.readAt
                      ? undefined
                      : () =>
                          void run(() =>
                            change('markNotificationRead', { notificationId: a.id }, false),
                          )
                  }
                />
              ))}
            </SettingsGroup>
          </>
        )
      case 'insights':
        return (
          <>
            <Wrap>
              <SecondaryButton
                label="Previous year"
                disabled={busy || year <= 1970}
                onPress={() => setYear(year - 1)}
              />
              <SecondaryButton
                label="Next year"
                disabled={busy || year >= new Date().getFullYear()}
                onPress={() => setYear(year + 1)}
              />
            </Wrap>
            {insights && insights.year === year ? (
              <>
                <Text fontSize={32} weight="black">
                  {Math.floor(insights.watchTimeMinutes / 60) +
                    'h ' +
                    (insights.watchTimeMinutes % 60) +
                    'm'}
                </Text>
                <SettingsSectionLabel>{'In ' + year}</SettingsSectionLabel>
                <SettingsGroup>
                  {[
                    ['Completed', insights.completedTitles],
                    ['In progress', insights.startedTitles],
                    ['Episodes watched', insights.watchedEpisodes],
                    ['Average rating', insights.averageRating?.toFixed(1) ?? '—'],
                  ].map(([k, v]) => (
                    <SettingsRow key={k} title={String(k)} value={String(v)} />
                  ))}
                </SettingsGroup>
                <SettingsSectionLabel>Most watched</SettingsSectionLabel>
                <SettingsGroup>
                  {insights.topTitles.map((t) => (
                    <SettingsRow
                      key={keyOf(t)}
                      title={t.title ?? 'Untitled'}
                      value={t.minutes + ' min'}
                      onPress={() =>
                        navigation.navigate('Title', { id: onlineId(t.mediaType, t.tmdbId) })
                      }
                    />
                  ))}
                </SettingsGroup>
              </>
            ) : null}
          </>
        )
      case 'activity':
        return (
          <>
            {empty(activity)}
            {activity?.map((a) => (
              <SettingsGroup key={a.id}>
                <SettingsRow
                  title={a.title ?? 'Untitled'}
                  subtitle={[a.action, a.nextStatus, a.nextReaction, date(a.createdAt)]
                    .filter(Boolean)
                    .join(' · ')}
                  value={a.revertedAt ? 'Undone' : 'Undo'}
                  onPress={
                    a.revertedAt
                      ? undefined
                      : () => void run(() => change('undoWatchlistActivity', { activityId: a.id }))
                  }
                />
              </SettingsGroup>
            ))}
            {cursor ? (
              <SecondaryButton
                label="Older activity"
                onPress={() => void run(() => loadActivity(cursor))}
              />
            ) : null}
          </>
        )
      case 'backups':
        return (
          <>
            <Notice message="Restoring replaces your current Pebbly watchlist on all devices." />
            {empty(backups)}
            {backups?.map((b) => (
              <View key={b.id} layout={{ gap: 6 }}>
                <SettingsRow title={date(b.createdAt)} value={b.itemCount + ' titles'} />
                {destructive(b.id, 'Restore', () =>
                  change('restoreWatchlistSnapshot', { snapshotId: b.id }),
                )}
              </View>
            ))}
          </>
        )
      case 'preferences':
        return prefs ? (
          <>
            <SettingsGroup>
              <Switch
                label="Personalized discovery"
                value={prefs.enabled}
                change={(value) => void preference({ type: 'enable', value })}
              />
              {prefs.enabled ? (
                <Switch
                  label="Use my library"
                  value={prefs.library}
                  change={(value) => void preference({ type: 'library', value })}
                />
              ) : null}
            </SettingsGroup>
            {section(['taste'])}
            <SettingsSectionLabel>Remembered titles</SettingsSectionLabel>
            {empty(prefs.choices)}
            {prefs.choices.map((t) => (
              <SettingsRow
                key={keyOf(t)}
                title={t.title}
                subtitle={t.feedback}
                value="Forget"
                onPress={() =>
                  void preference({ type: 'remove', tmdbId: t.tmdbId, mediaType: t.mediaType })
                }
              />
            ))}
            {destructive('reset', 'Reset preferences', () =>
              change(
                'updatePreferences',
                { revision: prefs.revision, action: { type: 'reset' } },
                false,
              ),
            )}
          </>
        ) : null
      case 'taste':
        return taste ? (
          <>
            <SegmentedControl
              value={taste.adventureLevel}
              onChange={(adventureLevel) => setTaste({ ...taste, adventureLevel })}
              options={[
                { value: 'familiar', label: 'Familiar' },
                { value: 'balanced', label: 'Balanced' },
                { value: 'adventurous', label: 'Adventurous' },
              ]}
            />
            <SegmentedControl
              value={taste.preferredMediaType}
              onChange={(preferredMediaType) => setTaste({ ...taste, preferredMediaType })}
              options={[
                { value: 'all', label: 'Both' },
                { value: 'movie', label: 'Movies' },
                { value: 'tv', label: 'Series' },
              ]}
            />
            {(['preferredGenres', 'dislikedGenres', 'dislikedThemes', 'avoidTitles'] as const).map(
              (k, i) => (
                <View key={k + '-' + taste.updatedAt} layout={{ gap: 8 }}>
                  <SettingsSectionLabel>
                    {
                      ['Favorite genres', 'Genres to avoid', 'Themes to avoid', 'Titles to avoid'][
                        i
                      ]!
                    }
                  </SettingsSectionLabel>
                  <Field
                    hint="Separate with commas"
                    initial={taste[k].join(', ')}
                    change={(v) =>
                      setTaste({
                        ...taste,
                        [k]: v
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                </View>
              ),
            )}
            <PrimaryButton
              label="Save profile"
              disabled={busy}
              onPress={() => void run(() => change('updateTasteProfile', taste, false))}
            />
            {destructive('taste', 'Reset profile', () => change('resetTasteProfile', {}, false))}
          </>
        ) : null
      case 'collection':
        return collection ? (
          <>
            <Text fontSize={20} weight="bold">
              {collection.name}
            </Text>
            <SecondaryButton
              label="Discover from this collection"
              onPress={() => go('discover', collection.id)}
            />
            <SecondaryButton
              label="Make a private copy"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  const copy = await call<string>('cloneCustomList', { sourceListId: id })
                  await syncPebbly()
                  navigation.navigate('CustomCollection', { id: copy })
                })
              }
            />
            {!collection.readonly ? (
              <>
                <SettingsGroup>
                  <Switch
                    label="Public collection"
                    value={collection.visibility === 'public'}
                    change={(value) =>
                      void run(() =>
                        change('updateCustomList', {
                          listId: id,
                          visibility: value ? 'public' : 'private',
                        }),
                      )
                    }
                  />
                  <Switch
                    label="Rank titles"
                    value={collection.sortType === 'ordered'}
                    change={(value) =>
                      void run(() =>
                        change('updateCustomList', {
                          listId: id,
                          sortType: value ? 'ordered' : 'unordered',
                        }),
                      )
                    }
                  />
                </SettingsGroup>
                {collection.visibility === 'public' ? (
                  <SettingsRow
                    title="Open share link"
                    subtitle={pebblyBaseUrl(pebbly.url) + '/c/' + id}
                    onPress={() => open('/c/' + encodeURIComponent(collection.id))}
                    navigation
                  />
                ) : null}
                <Field hint="Description" max={150} change={setDescription} initial={description} />
                <SecondaryButton
                  label="Save description"
                  onPress={() =>
                    void run(() => change('updateCustomList', { listId: id, description }))
                  }
                />
                <SettingsSectionLabel>Accent color</SettingsSectionLabel>
                <Wrap>
                  {['#4487FA', '#F06B86', '#AF84E9', '#19B98C', '#E59E37'].map((color) => (
                    <Pressable
                      key={color}
                      layout={{
                        width: 44,
                        height: 44,
                        borderWidth: collection.color === color ? 3 : 0,
                      }}
                      style={{ background: color, borderColor: colors.ink, cornerRadius: 22 }}
                      onPress={() =>
                        void run(() => change('updateCustomList', { listId: id, color }))
                      }
                    />
                  ))}
                </Wrap>
                <SettingsSectionLabel>Manage titles</SettingsSectionLabel>
                {selection.length ? (
                  <>
                    <Wrap>
                      {['watch-later', 'watching', 'done', 'dropped'].map((progressStatus) => (
                        <SecondaryButton
                          key={progressStatus}
                          label={progressStatus}
                          onPress={() => void bulk('status', { progressStatus })}
                        />
                      ))}
                    </Wrap>
                    {customCollections
                      .filter((c) => c.id !== id && !c.readonly)
                      .map((c) => (
                        <SettingsRow
                          key={c.id}
                          title={'Move to ' + c.name}
                          onPress={() => void bulk('move', { targetListId: c.id })}
                        />
                      ))}
                    {destructive('remove', 'Remove selected', () => bulkTask())}
                  </>
                ) : null}
                <SettingsGroup>
                  {collection.titleIds.map((t) => {
                    const title = getTitle(t)
                    return title && !app.isHidden(t) && app.isFamilyAllowed(title) ? (
                      <SettingsRow
                        key={t}
                        title={title.name}
                        selected={selection.includes(t)}
                        onPress={() =>
                          setSelection((old) =>
                            old.includes(t)
                              ? old.filter((x) => x !== t)
                              : [...old, t].slice(0, 500),
                          )
                        }
                      />
                    ) : null
                  })}
                </SettingsGroup>
              </>
            ) : null}
          </>
        ) : (
          <Notice message="Collection unavailable." />
        )
    }
  }
  async function bulkTask() {
    await change('bulkUpdateListItems', {
      action: 'remove',
      listId: id,
      items: selection.map(pebblyIdentity).filter(Boolean),
    })
    setSelection([])
  }
  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader title={labels[page]} onBack={() => navigation.goBack()} />
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{
            paddingHorizontal: 20,
            paddingTop: 8,
            paddingBottom: insets.bottom + keyboard + 36,
            gap: 14,
          }}
        >
          {error ? (
            <>
              <Notice message={error} tone="danger" />
              <SecondaryButton label="Refresh" onPress={() => void run(load)} />
            </>
          ) : null}
          {notice ? <Notice message={notice} /> : null}
          {busy ? <SkeletonBlock height={6} radius={3} /> : null}
          {content()}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
