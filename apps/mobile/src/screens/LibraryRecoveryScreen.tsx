import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useState } from 'react'
import folderIcon from '@/assets/icons/folder.svg'
import { PrimaryButton } from '@/components/Buttons'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup, SettingsSectionLabel } from '@/components/Settings'
import { Text } from '@/components/Text'
import type { LibraryRoot } from '@/local-library'
import { useApp } from '@/state'
import type { RootStackParamList } from '@/navigation'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

export function LibraryRecoveryScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const [message, setMessage] = useState('')
  const { libraryRoots, refreshLibrary, addLibraryFolder } = useApp()
  const [busy, setBusy] = useState(false)
  const [unavailable, setUnavailable] = useState<string[]>([])
  const run = async (folder?: LibraryRoot) => {
    if (busy) return
    setBusy(true)
    setMessage('')
    try {
      if (folder) {
        if (await addLibraryFolder(folder.kind ?? 'movies', folder.uri)) {
          setUnavailable((current) => current.filter((value) => value !== folder.uri))
          setMessage('Folder reconnected.')
        }
      } else {
        const result = await refreshLibrary()
        setUnavailable(result.unavailable)
        setMessage(
          `${result.scanned} folders checked · ${result.unavailable.length} unavailable · ${result.missing} videos missing`,
        )
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not read the folder.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader title="Reconnect media" onBack={() => navigation.goBack()} />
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
          <Text weight="regular" fontSize={14} lineHeight={21} color={colors.muted}>
            Reconnect a folder if its location or access has changed.
          </Text>
          <PrimaryButton
            label="Check library locations"
            disabled={busy || !libraryRoots.length}
            onPress={() => run()}
          />
          {message ? <Notice message={message} /> : null}

          {libraryRoots.length ? (
            <>
              <SettingsSectionLabel>Library locations</SettingsSectionLabel>
              <SettingsGroup>
                {libraryRoots.map((folder) => (
                  <View
                    key={folder.uri}
                    layout={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                    }}
                    style={{ background: colors.surface, cornerRadius: 6 }}
                  >
                    <View
                      layout={{
                        width: 38,
                        height: 38,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      style={{ background: colors.elevated, cornerRadius: 999 }}
                    >
                      <Icon source={folderIcon} size={18} color={colors.muted} />
                    </View>
                    <View layout={{ flex: 1, gap: 2 }}>
                      <Text weight="medium" fontSize={14.5} color={colors.ink} numberOfLines={2}>
                        {folder.name}
                      </Text>
                      <Text
                        weight="regular"
                        fontSize={12}
                        color={unavailable.includes(folder.uri) ? colors.amber : colors.muted}
                      >
                        {unavailable.includes(folder.uri)
                          ? 'Unavailable'
                          : `${folder.files.length} videos`}
                      </Text>
                    </View>
                    <PrimaryButton
                      label="Reconnect"
                      onPress={() => run(folder)}
                      disabled={busy}
                      full={false}
                    />
                  </View>
                ))}
              </SettingsGroup>
            </>
          ) : (
            <Text fontSize={13} tone="muted">
              No library locations to reconnect.
            </Text>
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
