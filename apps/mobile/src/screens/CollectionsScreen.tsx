import { tmdbCollections } from '@/local-library'
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { loadServerTmdbTitles } from '@/server/catalog'
import { Notice } from '@/components/Notice'
import collectionsIcon from '@/assets/icons/collections.svg'
import { EmptyState } from '@/components/EmptyState'
import { PosterGridList, type PosterGridItem } from '@/components/PosterGridList'
import { Pressable } from '@/components/Pressable'
import { PullToRefresh } from '@/components/PullToRefresh'
import { PageHeader } from '@/components/Screen'
import { Text } from '@/components/Text'
import { getTitle, type Collection, type Title } from '@/data/catalog'
import type { RootStackParamList } from '@/navigation'
import { ArtworkImage } from '@/components/ArtworkImage'
import { posterUrl } from '@/remote-image'
import { useApp, usePlaybackProgress } from '@/state'
import { gradient, rgba, useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }

type Listing = Pick<Collection, 'id' | 'name' | 'titleIds'> & { poster?: string; count?: number }

function CollectionCover({ collection }: { collection: Listing }) {
  const titles = collection.titleIds.map(getTitle).filter((title) => title != null)
  const cover = titles[0]
  const url = collection.poster ?? (cover?.posterPath ? posterUrl(cover.posterPath) : undefined)
  return (
    <View
      layout={{ width: '100%', aspectRatio: 1.4, overflow: 'hidden' }}
      style={{ cornerRadius: 16, background: '#1A1A1A' }}
    >
      {url ? <ArtworkImage url={url} /> : null}
      <View
        layout={fill}
        style={{ background: gradient([rgba('#000000', 0.05), rgba('#000000', 0.78)]) }}
      />
      <View layout={{ ...fill, justifyContent: 'flex-end', padding: 12, gap: 2 }}>
        <Text weight="bold" fontSize={15} lineHeight={19} numberOfLines={2} color="#FFFFFF">
          {collection.name}
        </Text>
        <Text
          weight="medium"
          fontSize={11}
          color="rgba(255,255,255,0.7)"
        >{`${collection.count ?? titles.length} titles`}</Text>
      </View>
    </View>
  )
}

export function CollectionsScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const {
    customCollections,
    libraryCatalog,
    isHidden,
    isFamilyAllowed,
    serverTmdbCollections,
    requestServerCollections,
    refreshLibrary,
    refreshServer,
    preferences,
  } = useApp()
  useEffect(requestServerCollections, [requestServerCollections])
  const sorted = useMemo<Listing[]>(
    () =>
      [
        ...tmdbCollections(
          libraryCatalog.filter((title) => !isHidden(title.id) && isFamilyAllowed(title)),
        ),
        ...customCollections,
        ...serverTmdbCollections.map((entry) => ({ ...entry, overview: '', titleIds: [] })),
      ].sort((a, b) => a.name.localeCompare(b.name)),
    [customCollections, libraryCatalog, isHidden, isFamilyAllowed, serverTmdbCollections],
  )

  const [collectionLimit, setCollectionLimit] = useState(20)
  const visible = sorted.slice(0, collectionLimit)
  const handleRefresh = useCallback(async () => {
    requestServerCollections()
    const tasks: Promise<unknown>[] = []
    if (preferences.source !== 'server') {
      tasks.push(refreshLibrary())
    }
    if (['all', 'server'].includes(preferences.source)) {
      tasks.push(refreshServer())
    }
    await Promise.allSettled(tasks)
  }, [preferences.source, refreshLibrary, refreshServer, requestServerCollections])

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title="Collections"
        subtitle={`${sorted.length} collections from your library`}
        onBack={() => navigation.goBack()}
      />
      {sorted.length ? (
        <PullToRefresh onRefresh={handleRefresh} indicatorTop={8}>
          <ScrollView
            layout={{ flex: 1 }}
            contentInsetAdjustmentBehavior="never"
            showsVerticalScrollIndicator={false}
          >
            <ScrollViewContent
              layout={{
                paddingHorizontal: 20,
                paddingTop: 10,
                paddingBottom: insets.bottom + 28,
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                rowGap: 14,
              }}
            >
              {visible.map((collection) => (
                <Pressable
                  key={collection.id}
                  onPress={() => {
                    if (customCollections.some((entry) => entry.id === collection.id)) {
                      navigation.push('CustomCollection', { id: collection.id })
                    } else navigation.push('Collection', { id: collection.id })
                  }}
                  layout={{ width: '48.5%' }}
                  pressScale={0.97}
                >
                  <CollectionCover collection={collection} />
                </Pressable>
              ))}
              {collectionLimit < sorted.length ? (
                <Pressable
                  onPress={() => setCollectionLimit((count) => count + 20)}
                  layout={{
                    width: '100%',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 14,
                    borderWidth: 0.75,
                  }}
                  style={{ background: colors.surface, borderColor: colors.line, cornerRadius: 16 }}
                >
                  <Text weight="medium" fontSize={13} color={colors.ink}>
                    {`Show more collections (${sorted.length - collectionLimit} remaining)`}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollViewContent>
          </ScrollView>
        </PullToRefresh>
      ) : (
        <PullToRefresh onRefresh={handleRefresh} indicatorTop={8}>
          <EmptyState
            icon={collectionsIcon}
            title="No collections yet"
            message="Create a collection from Libraries."
          />
        </PullToRefresh>
      )}
    </View>
  )
}

export function CollectionScreen({ route }: { route: { params: { id: string } } }) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const {
    customCollections,
    libraryCatalog,
    isHidden,
    isFamilyAllowed,
    serverTmdbCollections,
    serverSession,
    refreshLibrary,
  } = useApp()
  const { progressFor } = usePlaybackProgress()
  const server = serverTmdbCollections.find((entry) => entry.id === route.params.id)
  const [remote, setRemote] = useState<{ id: string; titles: Title[]; error?: string }>()
  useEffect(() => {
    if (!server || !serverSession) return
    let active = true
    void loadServerTmdbTitles(serverSession, server.id)
      .then((titles) => {
        if (active) setRemote({ id: server.id, titles })
      })
      .catch(() => {
        if (active)
          setRemote({ id: server.id, titles: [], error: 'Could not load the server collection.' })
      })
    return () => {
      active = false
    }
  }, [server, serverSession])
  const handleRefresh = useCallback(async () => {
    if (server && serverSession) {
      const titles = await loadServerTmdbTitles(serverSession, server.id)
      setRemote({ id: server.id, titles })
    } else {
      await refreshLibrary()
    }
  }, [refreshLibrary, server, serverSession])
  const collection = [
    ...tmdbCollections(
      libraryCatalog.filter((title) => !isHidden(title.id) && isFamilyAllowed(title)),
    ),
    ...customCollections,
  ].find((entry) => entry.id === route.params.id)
  const titles = useMemo(
    () =>
      server && remote?.id === server.id
        ? remote.titles.filter((title) => !isHidden(title.id) && isFamilyAllowed(title))
        : (collection?.titleIds.map(getTitle).filter((title): title is Title => Boolean(title)) ??
          []),
    [server, remote, collection, isHidden, isFamilyAllowed],
  )

  const gridItems = useMemo<PosterGridItem[]>(
    () =>
      titles.map((title) => {
        const entry = progressFor(title.id)
        return {
          title,
          progress: entry && entry.duration > 0 ? entry.position / entry.duration : undefined,
          online: title.source === 'online',
        }
      }),
    [titles, progressFor],
  )

  if (!collection && !server) {
    return (
      <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
        <PageHeader title="Collection" onBack={() => navigation.goBack()} />
        <EmptyState
          icon={collectionsIcon}
          title="Collection not found"
          message="This collection is no longer part of your library."
        />
      </View>
    )
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title={server?.name ?? collection?.name ?? 'Collection'}
        onBack={() => navigation.goBack()}
      />
      {server && remote?.id !== server.id ? (
        <View layout={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <Notice message="Loading collection…" />
        </View>
      ) : null}
      {server && remote?.error ? (
        <View layout={{ paddingHorizontal: 20, paddingBottom: 12 }}>
          <Notice message={remote.error} />
        </View>
      ) : null}
      {gridItems.length ? (
        <PosterGridList
          items={gridItems}
          pageSize={21}
          resetKey={route.params.id}
          topPadding={8}
          bottomPadding={insets.bottom + 28}
          onRefresh={handleRefresh}
          refreshIndicatorTop={8}
          onPress={(title) => navigation.push('Title', { id: title.id })}
        />
      ) : !(server && remote?.id !== server.id) ? (
        <PullToRefresh onRefresh={handleRefresh} indicatorTop={8}>
          <EmptyState
            icon={collectionsIcon}
            title="No titles yet"
            message="Titles in this collection will appear here."
          />
        </PullToRefresh>
      ) : null}
    </View>
  )
}
