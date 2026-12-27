import {
  ScrollView,
  ScrollViewContent,
  TextInput,
  View,
  useSafeAreaInsets,
  type TextInputRef,
} from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useMemo, useRef, useState } from 'react'
import closeIcon from '@/assets/icons/close.svg'
import downloadIcon from '@/assets/icons/download.svg'
import eyeOffIcon from '@/assets/icons/eye-off.svg'
import filmIcon from '@/assets/icons/film.svg'
import folderIcon from '@/assets/icons/folder.svg'
import hardDriveIcon from '@/assets/icons/hard-drive.svg'
import libraryIcon from '@/assets/icons/library.svg'
import lockIcon from '@/assets/icons/lock.svg'
import refreshIcon from '@/assets/icons/refresh.svg'
import searchIcon from '@/assets/icons/search.svg'
import serverIcon from '@/assets/icons/server-stack.svg'
import slidersIcon from '@/assets/icons/sliders.svg'
import speedIcon from '@/assets/icons/speed.svg'
import { AppUpdateSection } from '@/components/AppUpdateSection'
import { familyLevelLabels } from '@/family'
import { triggerHaptic } from '@/haptics'
import type { RootStackParamList, SettingsPage } from '@/navigation'
import { useApp } from '@/state'
import { tabBarHeight, useTabSwitcher } from '@/tab-context'
import {
  BottomSheet,
  EmptyState,
  Icon,
  Notice,
  Pressable,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  SettingsSectionLabel,
  SheetRow,
  TabHeader,
  Toggle,
  useColors,
} from '@/ui'

type Stack = StackNavigationProp<RootStackParamList>

type SearchEntry = {
  id: string
  title: string
  section: string
  value?: string
  keywords: string
  icon: typeof searchIcon
  onPress: () => void
}

const sourceLabels = {
  all: 'All',
  device: 'This device',
  server: 'Flux Server',
}

export function SettingsScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const { showTab } = useTabSwitcher()
  const { preferences, setPreference, localTitles, hidden, refreshLibrary, serverStatus, pebbly } =
    useApp()
  const [query, setQuery] = useState('')
  const [scanning, setScanning] = useState(false)
  const [message, setMessage] = useState('')
  const [sourceSheet, setSourceSheet] = useState(false)
  const [hapticsSheet, setHapticsSheet] = useState(false)
  const inputRef = useRef<TextInputRef>(null)

  const reviewCount = localTitles.filter(
    (title) => !title.tmdbId && !hidden.includes(title.id),
  ).length
  const showLibrarySource = preferences.connected
  const push = (page: SettingsPage) => navigation.push('SettingsPage', { page })
  const serverValue =
    !preferences.connected || serverStatus === 'disconnected'
      ? 'Not connected'
      : serverStatus === 'loading'
        ? 'Checking…'
        : serverStatus === 'error'
          ? 'Not reachable'
          : preferences.serverUrl.replace(/^https?:\/\//, '')

  const scanLibrary = async () => {
    if (scanning) return
    setScanning(true)
    setMessage('')
    try {
      await refreshLibrary()
      triggerHaptic('success')
    } catch {
      triggerHaptic('error')
      setMessage('Could not scan the media folders.')
    } finally {
      setScanning(false)
    }
  }

  const searchEntries = useMemo<SearchEntry[]>(
    () => [
      {
        id: 'about',
        title: 'About & App update',
        section: 'About',
        keywords: 'update version check install auto release github',
        icon: downloadIcon,
        onPress: () => push('about'),
      },
      {
        id: 'licenses',
        title: 'Open Source Licenses',
        section: 'About',
        keywords: 'licenses legal credits',
        icon: libraryIcon,
        onPress: () => push('licenses'),
      },
      {
        id: 'haptics',
        title: 'Haptic feedback',
        section: 'App preferences',
        value: preferences.hapticsEnabled ? 'On' : 'Off',
        keywords: 'haptics vibration touch taps strength intensity frequency',
        icon: slidersIcon,
        onPress: () => setHapticsSheet(true),
      },
      {
        id: 'folders',
        title: 'Media folders',
        section: 'Media on this device',
        keywords: 'folders directories paths local files',
        icon: folderIcon,
        onPress: () => push('folders'),
      },
      {
        id: 'scan',
        title: scanning ? 'Scanning…' : 'Scan library',
        section: 'Media on this device',
        keywords: 'rescan refresh index local files',
        icon: refreshIcon,
        onPress: () => void scanLibrary(),
      },
      {
        id: 'report',
        title: 'Library report',
        section: 'Media on this device',
        value: reviewCount ? `${reviewCount} to review` : undefined,
        keywords: 'unmatched review identify tmdb report',
        icon: libraryIcon,
        onPress: () => push('report'),
      },
      {
        id: 'storage',
        title: 'Storage',
        section: 'Media on this device',
        keywords: 'space disk cache delete cleanup',
        icon: hardDriveIcon,
        onPress: () => navigation.navigate('Storage'),
      },
      {
        id: 'reconnect',
        title: 'Reconnect media',
        section: 'Media on this device',
        keywords: 'permissions recover missing folders',
        icon: refreshIcon,
        onPress: () => navigation.navigate('LibraryRecovery'),
      },
      {
        id: 'metadata',
        title: 'Metadata',
        section: 'Tracking & family',
        keywords: 'tmdb language region posters artwork',
        icon: filmIcon,
        onPress: () => push('metadata'),
      },
      {
        id: 'hidden',
        title: 'Hidden titles',
        section: 'Tracking & family',
        value: hidden.length ? String(hidden.length) : undefined,
        keywords: 'hide unhide blocked titles',
        icon: eyeOffIcon,
        onPress: () => push('hidden'),
      },
      {
        id: 'pebbly',
        title: 'Pebbly sync',
        section: 'Tracking & family',
        value: pebbly.token ? 'On' : 'Off',
        keywords: 'sync account cloud backup watchlist',
        icon: refreshIcon,
        onPress: () => push('pebbly'),
      },
      {
        id: 'family',
        title: 'Kids & family mode',
        section: 'Tracking & family',
        value: familyLevelLabels[preferences.familyLevel],
        keywords: 'parental controls pin maturity rating age',
        icon: lockIcon,
        onPress: () => push('family'),
      },
      {
        id: 'server',
        title: 'Flux Server',
        section: 'Flux Server & playback',
        value: serverValue,
        keywords: 'server connect url lan remote pair',
        icon: serverIcon,
        onPress: () => navigation.navigate('ServerConnect'),
      },
      ...(showLibrarySource
        ? [
            {
              id: 'source',
              title: 'Library source',
              section: 'Flux Server & playback',
              value: sourceLabels[preferences.source],
              keywords: 'device server all source',
              icon: libraryIcon,
              onPress: () => setSourceSheet(true),
            },
          ]
        : []),
      {
        id: 'playback',
        title: 'Playback settings',
        section: 'Flux Server & playback',
        keywords: 'subtitles audio speed skip intro autoplay background seek',
        icon: speedIcon,
        onPress: () => push('playback'),
      },
    ],
    [
      hidden.length,
      navigation,
      pebbly.token,
      preferences.familyLevel,
      preferences.hapticsEnabled,
      preferences.source,
      reviewCount,
      scanning,
      serverValue,
      showLibrarySource,
    ],
  )

  const trimmed = query.trim().toLowerCase()
  const filteredEntries = useMemo(() => {
    if (!trimmed) return []
    return searchEntries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(trimmed) ||
        entry.section.toLowerCase().includes(trimmed) ||
        entry.keywords.toLowerCase().includes(trimmed),
    )
  }, [searchEntries, trimmed])

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <TabHeader title="Settings" onBack={() => showTab('home')} />
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{
            paddingHorizontal: 20,
            paddingTop: 4,
            paddingBottom: insets.bottom + tabBarHeight + 42,
            gap: 14,
          }}
        >
          {/* Search bar + About at top to push high-value daily settings into easy thumb reach */}
          <View
            layout={{
              minHeight: 50,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingLeft: 16,
              paddingRight: 12,
            }}
            style={{ background: colors.surface, cornerRadius: 999 }}
          >
            <Icon source={searchIcon} size={18} color={colors.muted} />
            <TextInput
              ref={inputRef}
              placeholder="Search settings"
              onTextChanged={(change) => setQuery(change.text)}
              layout={{ minHeight: 50, flex: 1 }}
            />
            {trimmed ? (
              <Pressable
                onPress={() => {
                  inputRef.current?.setText('')
                  setQuery('')
                }}
                haptic="light"
                enforceMinSize={false}
                layout={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
                style={{ background: colors.hover, cornerRadius: 999 }}
              >
                <Icon source={closeIcon} size={15} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>

          {trimmed ? (
            filteredEntries.length ? (
              <SettingsGroup>
                {filteredEntries.map((entry, index) => (
                  <SettingsRow
                    key={entry.id}
                    title={entry.title}
                    subtitle={entry.section}
                    value={entry.value}
                    icon={entry.icon}
                    navigation
                    onPress={entry.onPress}
                    last={index === filteredEntries.length - 1}
                  />
                ))}
              </SettingsGroup>
            ) : (
              <EmptyState
                icon={searchIcon}
                title="No matching settings"
                message="Try searching for playback, folders, or updates."
              />
            )
          ) : (
            <>
              <AppUpdateSection />

              <SettingsSectionLabel>App preferences</SettingsSectionLabel>
              <SettingsGroup>
                <SettingsRow
                  title="Haptic feedback"
                  icon={slidersIcon}
                  value={preferences.hapticsEnabled ? 'On' : 'Off'}
                  navigation
                  onPress={() => setHapticsSheet(true)}
                  last
                />
              </SettingsGroup>

              <SettingsSectionLabel>Media on this device</SettingsSectionLabel>
              <SettingsGroup>
                <SettingsRow
                  title="Media folders"
                  icon={folderIcon}
                  navigation
                  onPress={() => push('folders')}
                />
                <SettingsRow
                  title={scanning ? 'Scanning…' : 'Scan library'}
                  icon={refreshIcon}
                  onPress={scanning ? undefined : () => void scanLibrary()}
                />
                <SettingsRow
                  title="Library report"
                  icon={libraryIcon}
                  value={reviewCount ? `${reviewCount} to review` : undefined}
                  navigation
                  onPress={() => push('report')}
                />
                <SettingsRow
                  title="Storage"
                  icon={hardDriveIcon}
                  navigation
                  onPress={() => navigation.navigate('Storage')}
                />
                <SettingsRow
                  title="Reconnect media"
                  icon={refreshIcon}
                  navigation
                  onPress={() => navigation.navigate('LibraryRecovery')}
                  last
                />
              </SettingsGroup>

              <SettingsSectionLabel>Tracking & family</SettingsSectionLabel>
              <SettingsGroup>
                <SettingsRow
                  title="Metadata"
                  icon={filmIcon}
                  navigation
                  onPress={() => push('metadata')}
                />
                <SettingsRow
                  title="Hidden titles"
                  icon={eyeOffIcon}
                  value={hidden.length ? String(hidden.length) : undefined}
                  navigation
                  onPress={() => push('hidden')}
                />
                <SettingsRow
                  title="Pebbly sync"
                  icon={refreshIcon}
                  value={pebbly.token ? 'On' : 'Off'}
                  navigation
                  onPress={() => push('pebbly')}
                />
                <SettingsRow
                  title="Kids & family mode"
                  icon={lockIcon}
                  value={familyLevelLabels[preferences.familyLevel]}
                  navigation
                  onPress={() => push('family')}
                  last
                />
              </SettingsGroup>

              <SettingsSectionLabel>Playback & sources</SettingsSectionLabel>
              <SettingsGroup>
                <SettingsRow
                  title="Flux Server"
                  icon={serverIcon}
                  value={serverValue}
                  navigation
                  onPress={() => navigation.navigate('ServerConnect')}
                />
                {showLibrarySource ? (
                  <SettingsRow
                    title="Library source"
                    icon={libraryIcon}
                    value={sourceLabels[preferences.source]}
                    navigation
                    onPress={() => setSourceSheet(true)}
                  />
                ) : null}
                <SettingsRow
                  title="Playback settings"
                  icon={speedIcon}
                  navigation
                  onPress={() => push('playback')}
                  last
                />
              </SettingsGroup>
            </>
          )}

          {message ? <Notice message={message} /> : null}
        </ScrollViewContent>
      </ScrollView>
      <BottomSheet
        open={hapticsSheet}
        title="Haptic feedback"
        onClose={() => setHapticsSheet(false)}
      >
        <SettingsRow title="Use haptics">
          <Toggle
            value={preferences.hapticsEnabled}
            onValueChange={(value) => setPreference('hapticsEnabled', value)}
          />
        </SettingsRow>
        {preferences.hapticsEnabled ? (
          <View layout={{ gap: 8, paddingHorizontal: 4, paddingBottom: 12 }}>
            <SettingsSectionLabel>Strength</SettingsSectionLabel>
            <SegmentedControl
              value={preferences.hapticStrength}
              onChange={(value) => setPreference('hapticStrength', value)}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'standard', label: 'Standard' },
                { value: 'strong', label: 'Strong' },
              ]}
            />
            <SettingsSectionLabel>Frequency</SettingsSectionLabel>
            <SegmentedControl
              value={preferences.hapticFrequency}
              onChange={(value) => setPreference('hapticFrequency', value)}
              options={[
                { value: 'less', label: 'Less' },
                { value: 'standard', label: 'Standard' },
                { value: 'more', label: 'More' },
              ]}
            />
          </View>
        ) : null}
      </BottomSheet>
      <BottomSheet
        open={showLibrarySource && sourceSheet}
        title="Library source"
        onClose={() => setSourceSheet(false)}
      >
        {(['all', 'device', 'server'] as const).map((source) => (
          <SheetRow
            key={source}
            label={sourceLabels[source]}
            role="radio"
            active={preferences.source === source}
            onPress={() => {
              setPreference('source', source)
              setSourceSheet(false)
            }}
          />
        ))}
      </BottomSheet>
    </View>
  )
}
