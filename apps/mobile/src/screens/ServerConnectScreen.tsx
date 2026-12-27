import { Platform } from 'nitro-ui-core'
import { nativeLibrary } from '@/local-library'
import { normalizeServerAddress } from '@flux/api-client/contracts/connection'
import { probeServer } from '@/server/transport'
import { BottomSheet } from '@/components/BottomSheet'
import {
  ScrollView,
  ScrollViewContent,
  TextInput,
  View,
  useSafeAreaInsets,
} from 'nitro-ui-renderer'
import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { useEffect, useState } from 'react'
import serverIcon from '@/assets/icons/server-stack.svg'
import { PrimaryButton, SecondaryButton } from '@/components/Buttons'
import { SwipeTabBar } from '@/components/SwipeTabs'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup, SettingsRow, SettingsSectionLabel } from '@/components/Settings'
import { Text } from '@/components/Text'
import { triggerHaptic } from '@/haptics'
import type { RootStackParamList } from '@/navigation'
import { useApp } from '@/state'
import { useColors } from '@/theme'

type Stack = StackNavigationProp<RootStackParamList>

export function ServerConnectScreen() {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const {
    preferences,
    serverSession,
    serverStatus,
    serverError,
    connectServer,
    disconnectServer,
    refreshServer,
  } = useApp()
  const [address, setAddress] = useState(preferences.serverUrl)
  const [selectedAddress, setSelectedAddress] = useState('')
  const [auth, setAuth] = useState<'pairing' | 'password'>('pairing')
  const [code, setCode] = useState('')
  const [username, setUsername] = useState('owner')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [servers, setServers] = useState<{ name: string; address: string }[]>([])
  const [searching, setSearching] = useState(false)
  const [searchRound, setSearchRound] = useState(0)
  const [certificate, setCertificate] = useState<{
    address: string
    fingerprint: string
    changed: boolean
    reconnect: boolean
  }>()
  const connected = Boolean(serverSession) && serverStatus !== 'disconnected'
  const connection =
    serverStatus === 'connected'
      ? { label: 'Connected', color: colors.success }
      : serverStatus === 'loading'
        ? { label: 'Checking…', color: colors.amber }
        : serverStatus === 'error'
          ? { label: 'Not reachable', color: colors.danger }
          : { label: 'Not connected', color: colors.muted }

  useEffect(() => {
    if (connected || Platform.OS !== 'android') return
    let active = true
    setSearching(true)
    void nativeLibrary()
      .discoverServers()
      .then((value) => {
        if (active) setServers(JSON.parse(value))
      })
      .catch(() => {})
      .finally(() => {
        if (active) setSearching(false)
      })
    return () => {
      active = false
    }
  }, [connected, searchRound])

  const confirmServer = async (normalized: string, reconnect: boolean) => {
    if (Platform.OS !== 'android' || !normalized.startsWith('https://')) return true
    try {
      await probeServer(normalized)
      return true
    } catch (error) {
      const details = await nativeLibrary()
        .serverCertificate(normalized)
        .then((value): { fingerprint: string; trusted: boolean; changed: boolean } =>
          JSON.parse(value),
        )
        .catch(() => null)
      if (!details || details.trusted) throw error
      setCertificate({
        address: normalized,
        fingerprint: details.fingerprint,
        changed: details.changed,
        reconnect,
      })
      return false
    }
  }

  const retryServer = async () => {
    if (!serverSession || busy) return
    setBusy(true)
    setMessage('')
    try {
      if (await confirmServer(serverSession.address, true)) await refreshServer()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not reach the server.')
    } finally {
      setBusy(false)
    }
  }

  const connect = async (confirmed = false) => {
    if (!address.trim() || (auth === 'pairing' ? !code.trim() : !username.trim() || !password))
      return
    setBusy(true)
    setMessage('')
    try {
      const normalized = normalizeServerAddress(address)
      if (!confirmed && !(await confirmServer(normalized, false))) return
      await connectServer(
        normalized,
        auth === 'pairing' ? { kind: 'pairing', code } : { kind: 'password', username, password },
      )
      triggerHaptic('success')
      setMessage('Connected to Flux Server.')
    } catch (error) {
      triggerHaptic('error')
      setMessage(error instanceof Error ? error.message : 'Could not connect to the server.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title="Flux Server"
        subtitle="Connect this phone to the server running on your Mac or Linux machine."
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
            paddingTop: 4,
            paddingBottom: insets.bottom + 28,
            gap: 16,
          }}
        >
          {connected ? (
            <SettingsGroup>
              <View
                layout={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}
                style={{ background: colors.surface, cornerRadius: 6 }}
              >
                <View
                  layout={{ width: 42, height: 42, alignItems: 'center', justifyContent: 'center' }}
                  style={{ background: colors.elevated, cornerRadius: 999 }}
                >
                  <Icon source={serverIcon} size={19} color={colors.ink} />
                </View>
                <View layout={{ flex: 1, gap: 2 }}>
                  <Text weight="bold" fontSize={16} color={colors.ink}>
                    {(serverSession?.address ?? address).replace(/^https?:\/\//, '')}
                  </Text>
                  <Text weight="regular" fontSize={13} color={colors.muted}>
                    {serverSession?.user.username ?? 'Flux Server'}
                  </Text>
                </View>
                <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View
                    layout={{ width: 8, height: 8 }}
                    style={{ background: connection.color, cornerRadius: 999 }}
                  />
                  <Text weight="medium" fontSize={12} color={connection.color}>
                    {connection.label}
                  </Text>
                </View>
              </View>
              <View
                layout={{ paddingHorizontal: 16, paddingVertical: 14, gap: 12 }}
                style={{ background: colors.surface, cornerRadius: 6 }}
              >
                <Text weight="regular" fontSize={13} lineHeight={20} color={colors.muted}>
                  Hybrid mode combines this server with folders on this device. The device copy is
                  shown when a title exists in both places.
                </Text>
                <View layout={{ flexDirection: 'row', gap: 8 }}>
                  {serverStatus !== 'connected' ? (
                    <View layout={{ flex: 1 }}>
                      <SecondaryButton
                        label={serverStatus === 'loading' ? 'Checking…' : 'Retry'}
                        disabled={busy || serverStatus === 'loading'}
                        onPress={() => void retryServer()}
                      />
                    </View>
                  ) : null}
                  <View layout={{ flex: 1 }}>
                    <SecondaryButton
                      label="Disconnect"
                      onPress={async () => {
                        await disconnectServer()
                        setMessage('Disconnected.')
                      }}
                    />
                  </View>
                </View>
              </View>
            </SettingsGroup>
          ) : null}

          {!connected ? (
            <>
              {Platform.OS === 'android' ? (
                <View layout={{ gap: 10 }}>
                  <SecondaryButton
                    label={searching ? 'Finding nearby servers…' : 'Find nearby servers'}
                    disabled={searching}
                    onPress={() => setSearchRound((round) => round + 1)}
                  />
                  {servers.length ? (
                    <>
                      <SettingsSectionLabel>Nearby servers</SettingsSectionLabel>
                      <SettingsGroup>
                        {servers.map((server, index) => (
                          <SettingsRow
                            key={server.address}
                            title={server.name}
                            subtitle={server.address}
                            icon={serverIcon}
                            selected={address === server.address}
                            navigation
                            onPress={() => {
                              setAddress(server.address)
                              setSelectedAddress(server.address)
                            }}
                            last={index === servers.length - 1}
                          />
                        ))}
                      </SettingsGroup>
                    </>
                  ) : null}
                </View>
              ) : null}
              <Field
                key={selectedAddress}
                label="Server address"
                placeholder="https://192.168.1.20:8766"
                value={address}
                onChange={setAddress}
              />

              <SwipeTabBar
                options={[
                  { value: 'pairing', label: 'Pairing code' },
                  { value: 'password', label: 'Account' },
                ]}
                value={auth}
                onChange={setAuth}
              />

              {auth === 'pairing' ? (
                <>
                  <Field
                    label="Pairing code"
                    placeholder="123456"
                    value={code}
                    onChange={setCode}
                  />
                  <Text weight="regular" fontSize={12} lineHeight={18} color={colors.muted}>
                    Create a code in the server’s Settings → Devices panel.
                  </Text>
                </>
              ) : (
                <>
                  <Field
                    label="Username"
                    placeholder="owner"
                    value={username}
                    onChange={setUsername}
                  />
                  <Field
                    label="Password"
                    placeholder="Password"
                    value={password}
                    onChange={setPassword}
                  />
                </>
              )}

              <PrimaryButton
                label={busy || serverStatus === 'loading' ? 'Connecting…' : 'Connect'}
                disabled={busy || serverStatus === 'loading'}
                onPress={() => void connect()}
              />
            </>
          ) : null}
          {message || serverError ? <Notice message={message || serverError} /> : null}
        </ScrollViewContent>
      </ScrollView>
      <BottomSheet
        open={Boolean(certificate)}
        title={certificate?.changed ? 'Server certificate changed' : 'Trust this server?'}
        onClose={() => setCertificate(undefined)}
      >
        {certificate ? (
          <View layout={{ padding: 20, gap: 12 }}>
            <Text fontSize={14} color={colors.ink}>
              Compare this SHA-256 fingerprint with the one shown by your Flux Server.
            </Text>
            <Text fontSize={13} color={colors.muted}>
              {certificate.fingerprint}
            </Text>
            <PrimaryButton
              label="Trust and connect"
              onPress={() => {
                const selected = certificate
                setCertificate(undefined)
                void nativeLibrary()
                  .trustServer(selected.address, selected.fingerprint)
                  .then(() => (selected.reconnect ? refreshServer() : connect(true)))
                  .catch((error: unknown) =>
                    setMessage(error instanceof Error ? error.message : 'Could not save trust.'),
                  )
              }}
            />
            <SecondaryButton label="Cancel" onPress={() => setCertificate(undefined)} />
          </View>
        ) : null}
      </BottomSheet>
    </View>
  )
}

function Field({
  label,
  placeholder,
  value,
  onChange,
}: {
  label?: string
  placeholder: string
  value: string
  onChange: (value: string) => void
}) {
  const colors = useColors()
  return (
    <View layout={{ gap: 6 }}>
      {label ? (
        <Text weight="medium" fontSize={13} color={colors.muted}>
          {label}
        </Text>
      ) : null}
      <View
        layout={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 14 }}
        style={{ background: colors.surface, cornerRadius: 14 }}
      >
        <TextInput
          defaultValue={value}
          placeholder={placeholder}
          onTextChanged={(change) => onChange(change.text)}
          layout={{ minHeight: 52 }}
        />
      </View>
    </View>
  )
}
