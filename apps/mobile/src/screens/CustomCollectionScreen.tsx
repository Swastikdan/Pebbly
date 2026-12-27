import {
  ScrollView,
  ScrollViewContent,
  TextInput,
  View,
  useSafeAreaInsets,
} from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useMemo, useState } from 'react'
import chevronRight from '@/assets/icons/chevron-right.svg'
import folderIcon from '@/assets/icons/folder.svg'
import plusIcon from '@/assets/icons/plus.svg'
import trashIcon from '@/assets/icons/trash.svg'
import { BottomSheet } from '@/components/BottomSheet'
import { PrimaryButton, SecondaryButton } from '@/components/Buttons'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { Poster } from '@/components/Poster'
import { Pressable } from '@/components/Pressable'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup } from '@/components/Settings'
import { Text } from '@/components/Text'
import { getTitle, mediaKey, type Title } from '@/data/catalog'
import type { RootStackParamList } from '@/navigation'
import { useApp } from '@/state'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

export function CustomCollectionScreen({
  route,
}: {
  route: { params: { id?: string; create?: boolean; add?: string } }
}) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const {
    customCollections,
    collectionsSynced,
    isHidden,
    isFamilyAllowed,
    onlineCatalogRevision,
    createCollection,
    renameCollection,
    deleteCollection,
    addToCollection,
    removeFromCollection,
    moveCollectionTitle,
  } = useApp()
  const [selectedId, setSelectedId] = useState(route.params.id)
  const [creating, setCreating] = useState(
    Boolean(route.params.create) || (!route.params.id && customCollections.length === 0),
  )
  const [name, setName] = useState('')
  const [renameOpen, setRenameOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [visibleLimit, setVisibleLimit] = useState(20)
  const collection = customCollections.find((entry) => entry.id === selectedId)
  const titles = useMemo(() => {
    void onlineCatalogRevision
    return (collection?.titleIds ?? [])
      .map(getTitle)
      .filter((title): title is Title =>
        Boolean(title && !isHidden(title.id) && isFamilyAllowed(title)),
      )
  }, [collection, isHidden, isFamilyAllowed, onlineCatalogRevision])
  const requestedTitle = route.params.add ? getTitle(route.params.add) : undefined
  const canAdd = requestedTitle && (!collectionsSynced || requestedTitle.tmdbId > 0)
  const alreadyAdded =
    requestedTitle &&
    collection?.titleIds.some((id) => {
      const item = getTitle(id)
      return item ? mediaKey(item) === mediaKey(requestedTitle) : id === requestedTitle.id
    })

  const create = () => {
    const value = name.trim()
    if (!value) return
    const id = createCollection(value, canAdd ? [requestedTitle.id] : [])
    setSelectedId(id)
    navigation.setParams?.({ id })
    setCreating(false)
    setName('')
  }
  const back = () => {
    if (selectedId) {
      setSelectedId(undefined)
      navigation.setParams?.({ id: undefined })
      return
    }
    navigation.goBack()
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader title={collection?.name ?? 'Collections'} onBack={back} />
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{
            paddingHorizontal: 20,
            paddingTop: 4,
            paddingBottom: insets.bottom + 28,
            gap: 12,
          }}
        >
          {collection ? (
            <>
              {collectionsSynced ? (
                <SecondaryButton
                  label="Manage in Pebbly"
                  onPress={() =>
                    navigation.navigate('Pebbly', { page: 'collection', id: collection.id })
                  }
                />
              ) : null}
              {!collection.readonly ? (
                <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  <SecondaryButton
                    label="Rename"
                    onPress={() => {
                      setRenameValue(collection.name)
                      setRenameOpen(true)
                    }}
                  />
                  <SecondaryButton label="Delete collection" onPress={() => setDeleteOpen(true)} />
                </View>
              ) : null}
              {titles.length ? (
                <SettingsGroup>
                  {titles.slice(0, visibleLimit).map((title) => (
                    <View
                      key={title.id}
                      layout={{ gap: 10, paddingHorizontal: 14, paddingVertical: 12 }}
                      style={{ background: colors.surface, cornerRadius: 6 }}
                    >
                      <Pressable
                        onPress={() => navigation.push('Title', { id: title.id })}
                        layout={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
                      >
                        <Poster title={title} width={44} height={64} radius={8} />
                        <View layout={{ flex: 1, gap: 2 }}>
                          <Text weight="bold" fontSize={15} color={colors.ink} numberOfLines={1}>
                            {title.name}
                          </Text>
                          <Text
                            weight="regular"
                            fontSize={12}
                            color={colors.muted}
                          >{`${title.year} · ${title.kind === 'series' ? 'TV Show' : 'Movie'}`}</Text>
                        </View>
                        <Icon source={chevronRight} size={18} color={colors.muted} />
                      </Pressable>
                      {!collection.readonly ? (
                        <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          <SecondaryButton
                            label="Move up"
                            disabled={title.id === collection.titleIds[0]}
                            onPress={() => moveCollectionTitle(collection.id, title.id, -1)}
                          />
                          <SecondaryButton
                            label="Move down"
                            disabled={title.id === collection.titleIds.at(-1)}
                            onPress={() => moveCollectionTitle(collection.id, title.id, 1)}
                          />
                          <SecondaryButton
                            label="Remove"
                            onPress={() => removeFromCollection(collection.id, title.id)}
                          />
                        </View>
                      ) : null}
                    </View>
                  ))}
                </SettingsGroup>
              ) : (
                <EmptyState
                  icon={folderIcon}
                  title="No titles in this collection yet"
                  message="Open any title and choose “Add to collection” to put it here."
                />
              )}
              {visibleLimit < titles.length ? (
                <SecondaryButton
                  label={`Show more (${titles.length - visibleLimit} remaining)`}
                  onPress={() => setVisibleLimit((count) => count + 20)}
                />
              ) : null}
              {canAdd && !alreadyAdded && !collection.readonly ? (
                <PrimaryButton
                  label="Add this title"
                  onPress={() => addToCollection(collection.id, requestedTitle.id)}
                />
              ) : null}
            </>
          ) : creating ? (
            <>
              <View
                layout={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 14 }}
                style={{ background: colors.surface, cornerRadius: 14 }}
              >
                <TextInput
                  placeholder="Collection name"
                  defaultValue={name}
                  onBeforeTextChange={
                    collectionsSynced ? ({ proposedText }) => proposedText.slice(0, 50) : undefined
                  }
                  onTextChanged={(change) => setName(change.text)}
                  layout={{ minHeight: 52 }}
                />
              </View>
              <PrimaryButton label="Create" onPress={create} disabled={!name.trim()} />
              {customCollections.length ? (
                <SecondaryButton label="Cancel" onPress={() => setCreating(false)} />
              ) : null}
            </>
          ) : (
            <>
              {customCollections.length ? (
                <SettingsGroup>
                  {customCollections.map((entry) => {
                    const cover = entry.titleIds
                      .map(getTitle)
                      .find((title): title is Title => Boolean(title))
                    return (
                      <Pressable
                        key={entry.id}
                        onPress={() => {
                          setSelectedId(entry.id)
                          navigation.setParams?.({ id: entry.id })
                        }}
                        layout={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 12,
                          paddingHorizontal: 14,
                          paddingVertical: 12,
                        }}
                        style={{ background: colors.surface, cornerRadius: 6 }}
                      >
                        {cover ? (
                          <Poster title={cover} width={52} height={52} radius={12} />
                        ) : (
                          <View
                            layout={{
                              width: 52,
                              height: 52,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            style={{ background: colors.elevated, cornerRadius: 12 }}
                          >
                            <Icon source={folderIcon} size={22} color={colors.muted} />
                          </View>
                        )}
                        <View layout={{ flex: 1, gap: 2 }}>
                          <Text weight="bold" fontSize={15} color={colors.ink} numberOfLines={1}>
                            {entry.name}
                          </Text>
                          <Text weight="regular" fontSize={12} color={colors.muted}>
                            {entry.titleIds.length === 1
                              ? '1 title'
                              : `${entry.titleIds.length} titles`}
                          </Text>
                        </View>
                        <Icon source={chevronRight} size={18} color={colors.muted} />
                      </Pressable>
                    )
                  })}
                </SettingsGroup>
              ) : null}
              {!customCollections.length ? (
                <EmptyState
                  icon={folderIcon}
                  title="No custom collections yet"
                  message="Create a custom collection to group titles for a mood or a movie night."
                />
              ) : null}
              <Pressable
                onPress={() => setCreating(true)}
                layout={{
                  marginTop: 4,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: 14,
                  borderWidth: 1,
                }}
                style={{ borderColor: colors.line, cornerRadius: 18 }}
              >
                <Icon source={plusIcon} size={16} color={colors.ink} />
                <Text weight="medium" fontSize={14} color={colors.ink}>
                  New collection
                </Text>
              </Pressable>
            </>
          )}
        </ScrollViewContent>
      </ScrollView>

      <BottomSheet open={renameOpen} title="Rename collection" onClose={() => setRenameOpen(false)}>
        <View layout={{ paddingHorizontal: 14, paddingBottom: 10 }}>
          <View
            layout={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 14 }}
            style={{ background: colors.surface, cornerRadius: 14 }}
          >
            <TextInput
              defaultValue={renameValue}
              onBeforeTextChange={
                collectionsSynced ? ({ proposedText }) => proposedText.slice(0, 50) : undefined
              }
              onTextChanged={(change) => setRenameValue(change.text)}
              layout={{ minHeight: 52 }}
            />
          </View>
        </View>
        <View layout={{ paddingHorizontal: 14, paddingBottom: 8 }}>
          <PrimaryButton
            label="Save name"
            disabled={!renameValue.trim()}
            onPress={() => {
              if (collection) renameCollection(collection.id, renameValue.trim())
              setRenameOpen(false)
            }}
          />
        </View>
      </BottomSheet>

      <BottomSheet
        open={deleteOpen}
        title="Delete collection?"
        onClose={() => setDeleteOpen(false)}
      >
        <View layout={{ paddingHorizontal: 14, gap: 8, paddingBottom: 8 }}>
          <Text weight="regular" fontSize={14} lineHeight={21} color={colors.muted}>
            Your titles will stay in the library.
          </Text>
          <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }}>
            <Icon source={trashIcon} size={18} color={colors.danger} />
          </View>
          <PrimaryButton
            label="Delete collection"
            onPress={() => {
              if (collection) deleteCollection(collection.id)
              setDeleteOpen(false)
              setSelectedId(undefined)
              navigation.setParams?.({ id: undefined })
            }}
          />
        </View>
      </BottomSheet>
    </View>
  )
}
