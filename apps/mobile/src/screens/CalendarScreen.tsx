import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useCallback, useEffect, useState } from 'react'
import calendarIcon from '@/assets/icons/calendar.svg'
import chevronRight from '@/assets/icons/chevron-right.svg'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { Poster } from '@/components/Poster'
import { Pressable } from '@/components/Pressable'
import { PullToRefresh } from '@/components/PullToRefresh'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup } from '@/components/Settings'
import { Text } from '@/components/Text'
import { dateFromOffset, dayLabel, getTitle, type Title } from '@/data/catalog'
import type { RootStackParamList } from '@/navigation'
import { fetchEpisodeCalendar, loadOnlineTitle, onlineId } from '@/online'
import { useApp, usePlaybackProgress } from '@/state'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

type Entry = {
  id: string
  title: Title
  season: number
  episode: number
  date: string
  name: string
}

export function CalendarScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()

  const { libraryTitles, watchlist, isHidden, isFamilyAllowed } = useApp()
  const { progress } = usePlaybackProgress()
  const [entries, setEntries] = useState<Entry[]>([])
  const [failures, setFailures] = useState(0)
  const loadCalendar = useCallback(
    async (force = false) => {
      const ids = [
        ...new Set([
          ...watchlist,
          ...Object.keys(progress),
          ...libraryTitles.filter((title) => title.kind === 'series').map((title) => title.id),
        ]),
      ]
      const from = dateFromOffset(-7)
      const to = dateFromOffset(90)
      const queue = [...ids]
      const collected: Entry[] = []
      let failed = 0
      await Promise.all(
        Array.from({ length: Math.min(4, queue.length) }, async () => {
          while (queue.length) {
            const id = queue.shift()
            if (!id) return
            const title = getTitle(id)
            const online = id.startsWith('online-tv-')
              ? await loadOnlineTitle(id, force)
              : title?.kind === 'series' && title.tmdbId > 0
                ? await loadOnlineTitle(onlineId('tv', title.tmdbId), force)
                : null
            const show = title ?? online
            if (!show) continue
            try {
              const calendar = await fetchEpisodeCalendar(show, from, to, force)
              for (const episode of calendar) {
                collected.push({
                  id: `${id}:${episode.season}:${episode.episode}`,
                  title: show,
                  season: episode.season,
                  episode: episode.episode,
                  date: episode.airDate,
                  name: episode.name,
                })
              }
            } catch {
              failed += 1
            }
          }
        }),
      )
      return { collected, failed }
    },
    [watchlist, progress, libraryTitles],
  )

  useEffect(() => {
    let active = true
    void loadCalendar().then(({ collected, failed }) => {
      if (!active) return
      setEntries(collected)
      setFailures(failed)
    })
    return () => {
      active = false
    }
  }, [loadCalendar])

  const handleRefresh = useCallback(async () => {
    const { collected, failed } = await loadCalendar(true)
    setEntries(collected)
    setFailures(failed)
  }, [loadCalendar])

  const visible = entries.filter(
    (entry) => !isHidden(entry.title.id) && isFamilyAllowed(entry.title),
  )
  const grouped = new Map<string, Entry[]>()
  for (const entry of visible) grouped.set(entry.date, [...(grouped.get(entry.date) ?? []), entry])
  const sections = [...grouped.entries()].sort(([a], [b]) => a.localeCompare(b))

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title="Episode calendar"
        subtitle="New episodes from your saved shows"
        onBack={() => navigation.goBack()}
      />
      {failures ? (
        <View layout={{ paddingHorizontal: 20 }}>
          <Notice message="Some air dates couldn’t be loaded." />
        </View>
      ) : null}
      {sections.length ? (
        <PullToRefresh onRefresh={handleRefresh} indicatorTop={8}>
          <ScrollView
            layout={{ flex: 1 }}
            contentInsetAdjustmentBehavior="never"
            showsVerticalScrollIndicator={false}
          >
            <ScrollViewContent
              layout={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 30 }}
            >
              {sections.map(([date, entries]) => {
                const label = dayLabel(date)
                return (
                  <View key={date} layout={{ gap: 8, paddingTop: 16 }}>
                    <View layout={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                      <Text
                        weight="bold"
                        fontSize={17}
                        color={label.past ? colors.muted : colors.ink}
                      >
                        {label.name}
                      </Text>
                      <Text weight="medium" fontSize={13} color={colors.muted}>
                        {label.date}
                      </Text>
                    </View>
                    <SettingsGroup>
                      {entries.map((entry) => (
                        <Pressable
                          key={entry.id}
                          onPress={() => navigation.push('Title', { id: entry.title.id })}
                          layout={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 12,
                            paddingHorizontal: 14,
                            paddingVertical: 12,
                          }}
                          style={{
                            background: colors.surface,
                            cornerRadius: 6,
                            opacity: label.past ? 0.7 : 1,
                          }}
                        >
                          <Poster title={entry.title} width={44} height={66} radius={8} />
                          <View layout={{ flex: 1, gap: 5 }}>
                            <Text weight="bold" fontSize={15} numberOfLines={1} color={colors.ink}>
                              {entry.title.name}
                            </Text>
                            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                              <View
                                layout={{ paddingHorizontal: 6, paddingVertical: 2 }}
                                style={{ background: colors.elevated, cornerRadius: 6 }}
                              >
                                <Text
                                  weight="bold"
                                  fontSize={10.5}
                                  color={colors.muted}
                                >{`S${entry.season} · E${entry.episode}`}</Text>
                              </View>
                              <Text
                                weight="regular"
                                fontSize={12}
                                numberOfLines={1}
                                color={colors.muted}
                                layout={{ flex: 1 }}
                              >
                                {entry.name}
                              </Text>
                            </View>
                          </View>
                          <Icon source={chevronRight} size={18} color={colors.muted} />
                        </Pressable>
                      ))}
                    </SettingsGroup>
                  </View>
                )
              })}
            </ScrollViewContent>
          </ScrollView>
        </PullToRefresh>
      ) : (
        <PullToRefresh onRefresh={handleRefresh} indicatorTop={8}>
          <EmptyState
            icon={calendarIcon}
            title="Nothing scheduled"
            message="Save TV shows to your library and their upcoming episodes will show up here."
          />
        </PullToRefresh>
      )}
    </View>
  )
}
