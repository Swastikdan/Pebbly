import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useState } from 'react'
import filmIcon from '@/assets/icons/film.svg'
import hardDriveIcon from '@/assets/icons/hard-drive.svg'
import { BottomSheet } from '@/components/BottomSheet'
import { PrimaryButton, SecondaryButton } from '@/components/Buttons'
import { Notice } from '@/components/Notice'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup, SettingsRow, SettingsSectionLabel } from '@/components/Settings'
import { Text } from '@/components/Text'
import { Toggle } from '@/components/Toggle'
import { scannedTitleId } from '@/local-library'
import { useApp, usePlaybackProgress } from '@/state'
import type { RootStackParamList } from '@/navigation'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

function formatSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`
}

export function StorageScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const [watchedOnly, setWatchedOnly] = useState(false)
  const [selected, setSelected] = useState<{ root: string; uri: string; name: string }>()
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const { libraryRoots, deleteLibraryFile } = useApp()
  const { progressFor } = usePlaybackProgress()

  const remove = async () => {
    if (!selected || deleting) return
    setDeleting(true)
    setError('')
    try {
      await deleteLibraryFile(selected.root, selected.uri)
      setSelected(undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the file.')
    } finally {
      setDeleting(false)
    }
  }
  const seen = new Set<string>()
  const folders = libraryRoots.map((root) => ({
    ...root,
    files: root.files.filter((file) => {
      if (seen.has(file.uri)) return false
      seen.add(file.uri)
      return true
    }),
  }))
  const total = folders.reduce(
    (sum, folder) => sum + folder.files.reduce((bytes, file) => bytes + (file.size || 0), 0),
    0,
  )

  const visibleFolders = folders
    .map((folder) => ({
      ...folder,
      files: watchedOnly
        ? folder.files.filter((file) => {
            const progress = progressFor(scannedTitleId(file.uri))
            return Boolean(
              progress && progress.duration > 0 && progress.position >= progress.duration * 0.95,
            )
          })
        : folder.files,
    }))
    .filter((folder) => folder.files.length)

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader title="Storage" onBack={() => navigation.goBack()} />
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 20, gap: 14 }}
        >
          <SettingsGroup>
            <View
              layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 }}
              style={{ background: colors.surface }}
            >
              <View
                layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
                style={{ background: colors.elevated, cornerRadius: 999 }}
              >
                <Icon source={hardDriveIcon} size={22} color={colors.ink} />
              </View>
              <View layout={{ flex: 1, gap: 2 }}>
                <Text weight="bold" fontSize={24} color={colors.ink}>
                  {formatSize(total)}
                </Text>
                <Text weight="regular" fontSize={13} color={colors.muted}>
                  Library video storage
                </Text>
              </View>
            </View>
            <SettingsRow title="Watched videos only" last>
              <Toggle value={watchedOnly} onValueChange={setWatchedOnly} />
            </SettingsRow>
          </SettingsGroup>

          {visibleFolders.map((folder) => {
            const files = folder.files
            return (
              <View key={folder.uri} layout={{ gap: 8 }}>
                <View
                  layout={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingTop: 4,
                  }}
                >
                  <SettingsSectionLabel>{folder.name}</SettingsSectionLabel>
                  <Text weight="medium" fontSize={12} color={colors.muted}>
                    {formatSize(files.reduce((sum, file) => sum + (file.size || 0), 0))}
                  </Text>
                </View>
                <SettingsGroup>
                  {files.map((file, index) => {
                    const progress = progressFor(scannedTitleId(file.uri))
                    const watched = Boolean(
                      progress &&
                        progress.duration > 0 &&
                        progress.position >= progress.duration * 0.95,
                    )
                    return (
                      <SettingsRow
                        key={file.uri}
                        title={file.name}
                        subtitle={`${formatSize(file.size || 0)}${watched ? ' · Watched' : ''}`}
                        icon={filmIcon}
                        onPress={() =>
                          navigation.navigate('Title', { id: scannedTitleId(file.uri) })
                        }
                        last={index === files.length - 1}
                      >
                        <Pressable
                          onPress={() => {
                            setError('')
                            setSelected({ root: folder.uri, uri: file.uri, name: file.name })
                          }}
                          haptic="light"
                          layout={{ paddingHorizontal: 12, paddingVertical: 8 }}
                          style={{ background: colors.elevated, cornerRadius: 999 }}
                        >
                          <Text weight="bold" fontSize={12} color={colors.danger}>
                            Delete
                          </Text>
                        </Pressable>
                      </SettingsRow>
                    )
                  })}
                </SettingsGroup>
              </View>
            )
          })}
          {!visibleFolders.length ? (
            <Text fontSize={13} color={colors.muted}>
              {watchedOnly ? 'No watched videos.' : 'No videos in your library.'}
            </Text>
          ) : null}
        </ScrollViewContent>
      </ScrollView>
      <BottomSheet
        open={Boolean(selected)}
        title="Delete video?"
        onClose={() => {
          if (!deleting) setSelected(undefined)
        }}
      >
        <View layout={{ padding: 20, gap: 12 }}>
          <Text fontSize={14} color={colors.ink}>
            {selected?.name ?? 'This video'} will be deleted from storage.
          </Text>
          {error ? <Notice message={error} /> : null}
          <PrimaryButton
            label={deleting ? 'Deleting…' : 'Delete file'}
            disabled={deleting}
            onPress={() => void remove()}
          />
          <SecondaryButton
            label="Cancel"
            disabled={deleting}
            onPress={() => setSelected(undefined)}
          />
        </View>
      </BottomSheet>
    </View>
  )
}
