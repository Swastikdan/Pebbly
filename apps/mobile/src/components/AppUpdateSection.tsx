import { Platform } from 'nitro-ui-core'
import { View } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import downloadIcon from '@/assets/icons/download.svg'
import refreshIcon from '@/assets/icons/refresh.svg'
import { getInstalledAppVersionLabel, nativeLibrary } from '@/local-library'
import type { RootStackParamList } from '@/navigation'
import { useApp } from '@/state'
import {
  FluxMark,
  Notice,
  Pressable,
  SecondaryButton,
  SettingsGroup,
  SettingsRow,
  SettingsSectionLabel,
  Text,
  Toggle,
  useColors,
} from '@/ui'
import chevronRight from '@/assets/icons/chevron-right.svg'
import { Icon } from '@/components/Icon'

type Stack = StackNavigationProp<RootStackParamList>

const RELEASE_API = 'https://api.github.com/repos/Swastikdan/Pebbly-Flux/releases'

type AndroidRelease = {
  tag_name: string
  prerelease: boolean
  assets: { name: string; browser_download_url: string; digest?: string }[]
}

async function findAndroidUpdate(signal: AbortSignal) {
  for (let page = 1; ; page++) {
    const response = await fetch(`${RELEASE_API}?per_page=30&page=${page}`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    })
    if (!response.ok) throw new Error('Could not check releases')
    const releases = (await response.json()) as AndroidRelease[]
    for (const release of releases) {
      if (release.prerelease) continue
      const build = Number(/-build\.(\d+)$/.exec(release.tag_name)?.[1])
      if (!Number.isSafeInteger(build) || build < 1) continue
      const asset = release.assets.find((entry) => /^Flux-Android-.+\.apk$/.test(entry.name))
      if (asset) return { release, build, asset }
    }
    if (releases.length < 30) return undefined
  }
}

export function AppUpdateSection({
  showSectionLabel = true,
  onShowLicenses,
}: {
  showSectionLabel?: boolean
  onShowLicenses?: () => void
}) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const { preferences, setPreference } = useApp()
  const [update, setUpdate] = useState<{
    status: string
    apk?: { url: string; digest: string }
  }>()
  const [checking, setChecking] = useState(false)
  const [installing, setInstalling] = useState(false)
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null)
  const [message, setMessage] = useState('')
  const installingRef = useRef(false)
  const autoCheckedRef = useRef(false)
  const downloadLabel = installing
    ? downloadPercent == null
      ? 'Preparing…'
      : `${downloadPercent}%`
    : undefined

  const checkUpdate = useCallback(async (silent = false) => {
    if (installingRef.current) return
    if (!silent) setMessage('')
    setChecking(true)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      const available = await findAndroidUpdate(controller.signal)
      if (!available) {
        if (!silent) setUpdate({ status: 'No Android update found' })
        return
      }
      const { release, build, asset } = available
      const digest = /^sha256:([a-f0-9]{64})$/.exec(asset.digest ?? '')?.[1]
      const current = Platform.OS === 'android' ? nativeLibrary().installedBuild() : 0
      setUpdate({
        status:
          build <= current ? 'Flux is up to date' : `Latest Android release ${release.tag_name}`,
        apk:
          Platform.OS === 'android' && build > current && digest
            ? { url: asset.browser_download_url, digest }
            : undefined,
      })
    } catch {
      if (!silent) setUpdate({ status: 'Could not check for updates' })
    } finally {
      clearTimeout(timeout)
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    if (autoCheckedRef.current || !preferences.autoUpdate || Platform.OS !== 'android') return
    autoCheckedRef.current = true
    void checkUpdate(true)
  }, [checkUpdate, preferences.autoUpdate])

  const install = async () => {
    if (!update?.apk || installingRef.current || checking) return
    installingRef.current = true
    setInstalling(true)
    setDownloadPercent(null)
    setMessage('')
    const poll =
      Platform.OS === 'android'
        ? setInterval(() => {
            try {
              const percent = Math.round(nativeLibrary().updateProgress())
              if (percent >= 0) setDownloadPercent(percent)
            } catch {}
          }, 250)
        : null
    try {
      const result = await nativeLibrary().installUpdate(update.apk.url, update.apk.digest)
      if (result === 'permission') {
        setMessage(
          'To continue, allow installs from Flux in Android settings, then tap Install update again.',
        )
      } else {
        // Opening the installer gives us no verdict. Recheck the release before offering another install.
        setUpdate({ status: 'Android installer opened' })
        setMessage(
          'If Play Protect blocks this update, keep your current version and wait for a reviewed release.',
        )
      }
    } catch (error) {
      const detail =
        error instanceof Error
          ? (error.message
              .replace(/^(?:java|javax|android)(?:\.[\w$]+)+:\s*/, '')
              .split('\n')[0]
              ?.trim() ?? '')
          : ''
      setMessage(detail || 'The update could not be installed.')
    } finally {
      if (poll) clearInterval(poll)
      setDownloadPercent(null)
      installingRef.current = false
      setInstalling(false)
    }
  }

  const openLicenses =
    onShowLicenses ?? (() => navigation.push('SettingsPage', { page: 'licenses' }))
  const versionLabel = getInstalledAppVersionLabel()

  return (
    <View layout={{ gap: 10 }}>
      {showSectionLabel ? <SettingsSectionLabel>About</SettingsSectionLabel> : null}
      <SettingsGroup>
        <Pressable
          onPress={() => navigation.push('SettingsPage', { page: 'about' })}
          pressScale={0.99}
          layout={{
            minHeight: 64,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            paddingHorizontal: 16,
            paddingVertical: 12,
          }}
          style={{ background: colors.surface, cornerRadius: 6 }}
        >
          <View layout={{ width: 24, alignItems: 'center' }}>
            <FluxMark size={22} />
          </View>
          <View layout={{ flex: 1, gap: 2 }}>
            <Text weight="medium" fontSize={15} color={colors.ink}>
              Flux
            </Text>
            {versionLabel ? (
              <Text weight="regular" fontSize={12} color={colors.muted}>
                {versionLabel}
              </Text>
            ) : null}
          </View>
          <Icon source={chevronRight} size={20} color={colors.muted} />
        </Pressable>
        <SettingsRow title="Auto update" icon={refreshIcon}>
          <Toggle
            value={preferences.autoUpdate}
            onValueChange={(next) => {
              setPreference('autoUpdate', next)
              if (next && Platform.OS === 'android' && !update?.apk && !checking) {
                void checkUpdate(true)
              }
            }}
          />
        </SettingsRow>
        <View
          layout={{ overflow: 'hidden' }}
          style={{ background: colors.surface, cornerRadius: 6 }}
        >
          <SettingsRow title="App update" icon={downloadIcon} subtitle={update?.status}>
            <SecondaryButton
              label={checking ? 'Checking…' : 'Check'}
              disabled={checking || installing}
              onPress={() => void checkUpdate(false)}
            />
          </SettingsRow>
          {update?.apk ? (
            <View layout={{ paddingHorizontal: 16, paddingBottom: 14 }}>
              <SecondaryButton
                label={downloadLabel ?? 'Install update'}
                progress={downloadPercent == null ? undefined : downloadPercent / 100}
                disabled={installing || checking}
                onPress={() => void install()}
              />
            </View>
          ) : null}
        </View>
        <SettingsRow title="Open Source Licenses" navigation onPress={openLicenses} last />
      </SettingsGroup>
      {message ? <Notice message={message} /> : null}
    </View>
  )
}
