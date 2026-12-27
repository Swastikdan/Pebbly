import { Linking } from 'nitro-ui-core'
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useEffect, useRef, useState } from 'react'
import cloudIcon from '@/assets/icons/cloud.svg'
import linkIcon from '@/assets/icons/link.svg'
import { SecondaryButton, PrimaryButton } from '@/components/Buttons'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup, SettingsRow, SettingsSectionLabel } from '@/components/Settings'
import { SkeletonBlock } from '@/components/Skeleton'
import { Text } from '@/components/Text'
import type { RootStackParamList } from '@/navigation'
import { pebblyBaseUrl } from '@/pebbly'
import { useApp } from '@/state'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

function host(value: string) {
  return value.replace(/^https?:\/\//, '').replace(/\/+$/, '')
}

function lastSyncLabel(value: number | null) {
  if (!value) return 'Never'
  const seconds = Math.max(0, Math.round((Date.now() - value) / 1000))
  if (seconds < 60) return 'Just now'
  if (seconds < 3600) return `${Math.round(seconds / 60)} min ago`
  if (seconds < 86400) return `${Math.round(seconds / 3600)} h ago`
  return new Date(value).toLocaleDateString()
}

export function PebblyScreen({ returnOnSync = false }: { returnOnSync?: boolean } = {}) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const {
    online,
    pebbly,
    pebblyPhase,
    pebblyError,
    pebblyChallenge,
    startPebblyDeviceLink,
    disconnectPebbly,
    syncPebbly,
  } = useApp()
  const [busy, setBusy] = useState(false)
  const [requestingCode, setRequestingCode] = useState(false)
  const [message, setMessage] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const connected = Boolean(pebbly.token)
  const wasDisconnectedRef = useRef(!connected)
  const returnedRef = useRef(false)

  useEffect(() => {
    if (!connected) wasDisconnectedRef.current = true
  }, [connected])

  useEffect(() => {
    if (!returnOnSync || !wasDisconnectedRef.current || returnedRef.current) return
    if (connected && pebblyPhase === 'connected') {
      returnedRef.current = true
      navigation.goBack()
    }
  }, [returnOnSync, connected, pebblyPhase, navigation])

  useEffect(() => {
    if (connected || !pebblyChallenge) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [connected, pebblyChallenge])

  const remainingSeconds = pebblyChallenge
    ? Math.max(0, Math.ceil((pebblyChallenge.expiresAt - now) / 1000))
    : 0
  const activeChallenge = pebblyChallenge && remainingSeconds > 0 ? pebblyChallenge : null
  const expiryText =
    remainingSeconds > 0
      ? `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`
      : ''

  const requestChallenge = async () => {
    setRequestingCode(true)
    setMessage('')
    try {
      return await startPebblyDeviceLink(pebbly.url)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not reach Pebbly.')
      return null
    } finally {
      setRequestingCode(false)
    }
  }

  useEffect(() => {
    if (connected || !online) return
    if (pebblyChallenge && pebblyChallenge.expiresAt > Date.now() + 15_000) return
    void requestChallenge()
  }, [connected, online])

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not sync with Pebbly.')
    } finally {
      setBusy(false)
    }
  }

  const openConnectPage = async () => {
    setMessage('')
    let challenge =
      pebblyChallenge && pebblyChallenge.expiresAt > Date.now() + 15_000 ? pebblyChallenge : null
    if (!challenge) {
      challenge = await requestChallenge()
    }
    if (!challenge) return
    void Linking.openURL(challenge.verificationUrl).catch(() => {
      setMessage('Could not open the Pebbly website.')
    })
  }

  const statusHeadline =
    pebblyPhase === 'syncing'
      ? 'Syncing…'
      : pebblyPhase === 'connecting'
        ? 'Linking…'
        : pebblyPhase === 'error'
          ? 'Needs attention'
          : 'Up to date'

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title="Pebbly sync"
        subtitle="Sync your library, episodes and viewing activity with Pebbly."
        onBack={() => navigation.goBack()}
      />
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent
          layout={{
            paddingHorizontal: 20,
            paddingTop: 8,
            paddingBottom: insets.bottom + 28,
            gap: 16,
          }}
        >
          {connected ? (
            <>
              <View
                layout={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 }}
                style={{ background: colors.surface, cornerRadius: 20 }}
              >
                <View
                  layout={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}
                  style={{ background: colors.elevated, cornerRadius: 999 }}
                >
                  <Icon source={cloudIcon} size={24} color={colors.ink} />
                </View>
                <View layout={{ flex: 1, gap: 5 }}>
                  <Text weight="bold" fontSize={16} color={colors.ink}>
                    {statusHeadline}
                  </Text>
                  <Text fontSize={13} lineHeight={19} color={colors.muted}>
                    Last synced {lastSyncLabel(pebbly.lastSyncAt)} · {host(pebbly.url)}
                  </Text>
                </View>
              </View>

              <PrimaryButton
                label="Open Pebbly"
                onPress={() => navigation.navigate('Pebbly', { page: 'hub' })}
              />
              <SettingsSectionLabel>Connection</SettingsSectionLabel>
              <SettingsGroup>
                <SettingsRow title="Server" value={host(pebbly.url)} />
                <SettingsRow title="Last sync" value={lastSyncLabel(pebbly.lastSyncAt)} />
                <SettingsRow
                  title="Status"
                  value={
                    pebblyPhase === 'syncing'
                      ? 'Syncing…'
                      : pebblyPhase === 'error'
                        ? 'Needs attention'
                        : pebblyPhase === 'connected'
                          ? 'Connected'
                          : 'Off'
                  }
                  last
                />
              </SettingsGroup>
              {pebblyError || message ? (
                <Notice message={pebblyError || message} tone="danger" />
              ) : null}
              <PrimaryButton
                label={pebblyPhase === 'syncing' ? 'Syncing…' : 'Sync now'}
                onPress={() => void run(syncPebbly)}
                disabled={busy || pebblyPhase === 'syncing'}
              />
              <SecondaryButton
                label="Disconnect"
                onPress={() => {
                  disconnectPebbly()
                  setMessage('')
                }}
                disabled={busy}
              />
            </>
          ) : (
            <>
              <View
                layout={{ gap: 16, padding: 20 }}
                style={{ background: colors.surface, cornerRadius: 20 }}
              >
                <View
                  layout={{ width: 46, height: 46, alignItems: 'center', justifyContent: 'center' }}
                  style={{ background: colors.elevated, cornerRadius: 999 }}
                >
                  <Icon source={cloudIcon} size={24} color={colors.ink} />
                </View>
                <View layout={{ gap: 6 }}>
                  <Text weight="bold" fontSize={18} color={colors.ink}>
                    Link your Pebbly account
                  </Text>
                  <Text fontSize={13} lineHeight={19} color={colors.muted}>
                    Approve in Pebbly on this device or enter this code at{' '}
                    {host(pebblyBaseUrl(pebbly.url))}/connect-flux.
                  </Text>
                </View>

                <View
                  layout={{
                    paddingVertical: 16,
                    paddingHorizontal: 14,
                    alignItems: 'center',
                    gap: 6,
                  }}
                  style={{ background: colors.elevated, cornerRadius: 14 }}
                >
                  {requestingCode && !activeChallenge ? (
                    <SkeletonBlock width={170} height={30} radius={8} />
                  ) : (
                    <Text weight="black" fontSize={26} color={colors.ink}>
                      {activeChallenge?.userCode ?? '---- ----'}
                    </Text>
                  )}
                  <Text weight="medium" fontSize={11.5} color={colors.muted}>
                    {pebblyPhase === 'connecting'
                      ? 'Finishing connection…'
                      : activeChallenge
                        ? `Waiting for approval · Expires in ${expiryText}`
                        : requestingCode
                          ? 'Requesting linking code…'
                          : !online
                            ? 'Offline'
                            : pebblyError
                              ? 'Code expired · Request a new code'
                              : 'Tap New code to generate a linking code'}
                  </Text>
                </View>

                <PrimaryButton
                  label={
                    pebblyPhase === 'connecting'
                      ? 'Linking…'
                      : requestingCode && !pebblyChallenge
                        ? 'Preparing…'
                        : 'Continue on Pebbly'
                  }
                  onPress={() => void openConnectPage()}
                  disabled={busy || requestingCode || !online || pebblyPhase === 'connecting'}
                />

                <View layout={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                  <Icon source={linkIcon} size={14} color={colors.muted} />
                  <Text
                    weight="regular"
                    fontSize={12}
                    lineHeight={18}
                    color={colors.muted}
                    layout={{ flex: 1 }}
                  >
                    Flux connects automatically as soon as you tap Approve.
                  </Text>
                </View>
              </View>

              {message || pebblyError ? (
                <Notice message={message || pebblyError} tone="danger" />
              ) : null}

              <SecondaryButton
                label={requestingCode ? 'Generating code…' : 'New code'}
                onPress={() => void requestChallenge()}
                disabled={busy || requestingCode || !online || pebblyPhase === 'connecting'}
              />
            </>
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  )
}
