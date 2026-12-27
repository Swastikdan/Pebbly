import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useEffect, useState } from 'react'
import cloudIcon from '@/assets/icons/cloud.svg'
import folderIcon from '@/assets/icons/folder.svg'
import serverIcon from '@/assets/icons/server-stack.svg'
import { BottomSheet, SheetRow } from '@/components/BottomSheet'
import { PrimaryButton, SecondaryButton } from '@/components/Buttons'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup, SettingsRow, SettingsSectionLabel } from '@/components/Settings'
import { FluxLogo } from '@/components/Brand'
import { Text } from '@/components/Text'
import { triggerHaptic } from '@/haptics'
import type { RootStackParamList } from '@/navigation'
import { useApp } from '@/state'
import type { LibraryFolderKind } from '@/local-library'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

export function OnboardingScreen() {
  return <WatchingModeFlow />
}

export function WatchingModeFlow({ onClose }: { onClose?: () => void }) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const { preferences, setPreference, libraryRoots, addLibraryFolder, pebbly, serverStatus } =
    useApp()
  const [busy, setBusy] = useState(false)
  const [kindSheet, setKindSheet] = useState(false)
  const [message, setMessage] = useState('')
  const pebblyConnected = Boolean(pebbly.token)

  const addFolder = async (kind: LibraryFolderKind) => {
    setKindSheet(false)
    setBusy(true)
    setMessage('')
    try {
      await addLibraryFolder(kind)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not scan this folder.')
    } finally {
      setBusy(false)
    }
  }
  const hasLibrary = libraryRoots.length > 0 || preferences.connected

  const finish = () => {
    triggerHaptic('success')
    setPreference('source', 'all')
    if (onClose) onClose()
    else {
      setPreference('onboardingCompleted', true)
      navigation.replace('Tabs')
    }
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      {onClose ? <PageHeader title="Setup" onBack={onClose} /> : null}
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{
            padding: 24,
            paddingTop: onClose ? 4 : insets.top + 24,
            paddingBottom: insets.bottom + 40,
            gap: 20,
            flexGrow: 1,
          }}
        >
          {onClose ? null : <FluxLogo size={28} />}

          <View layout={{ gap: 10, paddingTop: 14 }}>
            <Text weight="bold" fontSize={26} lineHeight={32} numberOfLines={1} color={colors.ink}>
              Set up your collection
            </Text>
            <Text weight="regular" fontSize={15} lineHeight={22} color={colors.muted}>
              Discover and track movies and shows. Add media when you want to play it in Flux.
            </Text>
          </View>

          <SettingsSectionLabel>Connections</SettingsSectionLabel>
          <SettingsGroup>
            <SettingsRow
              title="Flux Server"
              icon={serverIcon}
              subtitle={
                preferences.connected
                  ? serverStatus === 'error'
                    ? `Could not reach ${preferences.serverUrl.replace(/^https?:\/\//, '')}. Open Flux Server to retry.`
                    : `Connected to ${preferences.serverUrl.replace(/^https?:\/\//, '')}.`
                  : 'Optional: connect a Flux Server to browse and stream from its library.'
              }
              value={
                !preferences.connected
                  ? 'Off'
                  : serverStatus === 'loading'
                    ? 'Checking…'
                    : serverStatus === 'error'
                      ? 'Not reachable'
                      : 'Connected'
              }
              navigation
              onPress={() => navigation.push('ServerConnect')}
            />
            <SettingsRow
              title="Pebbly sync"
              subtitle={
                pebblyConnected
                  ? `Enabled (${pebbly.url.replace(/^https?:\/\//, '')}). Watchlist, watch statuses, and collections stay in sync.`
                  : 'Optional: back up your watchlist, watch statuses, and collections.'
              }
              icon={cloudIcon}
              value={pebblyConnected ? 'On' : 'Off'}
              navigation
              onPress={() =>
                navigation.push('SettingsPage', { page: 'pebbly', returnOnSync: !onClose })
              }
              last
            />
          </SettingsGroup>

          {libraryRoots.map((folder) => (
            <View
              key={folder.uri}
              layout={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                <Icon source={folderIcon} size={19} color={colors.muted} />
                <Text weight="medium" fontSize={15} color={colors.ink}>
                  {folder.name}
                </Text>
              </View>
              <Text weight="medium" fontSize={12} color={colors.muted}>
                Connected
              </Text>
            </View>
          ))}
          <SecondaryButton
            label={busy ? 'Adding folder…' : 'Add media folder'}
            disabled={busy}
            onPress={() => setKindSheet(true)}
          />
          {message ? <Notice message={message} /> : null}

          <View layout={{ flex: 1 }} />
          <PrimaryButton
            label={hasLibrary ? 'Get started' : 'Discover titles'}
            disabled={busy}
            onPress={finish}
          />
        </ScrollViewContent>
      </ScrollView>
      <BottomSheet open={kindSheet} title="Add media folder" onClose={() => setKindSheet(false)}>
        <View layout={{ paddingHorizontal: 8, paddingBottom: 12, gap: 6 }}>
          <Text
            weight="regular"
            fontSize={13}
            lineHeight={19}
            color={colors.muted}
            layout={{ paddingHorizontal: 6, paddingBottom: 4 }}
          >
            Choose what kind of videos are in this folder.
          </Text>
          <SheetRow label="Movies" onPress={() => void addFolder('movies')} />
          <SheetRow label="TV shows" onPress={() => void addFolder('tv')} />
        </View>
      </BottomSheet>
    </View>
  )
}
