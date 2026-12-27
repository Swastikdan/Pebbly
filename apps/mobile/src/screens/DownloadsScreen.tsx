import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useCallback, useEffect, useState } from 'react'
import downloadIcon from '@/assets/icons/download.svg'
import playIcon from '@/assets/icons/play.svg'
import { PrimaryButton, SecondaryButton } from '@/components/Buttons'
import { EmptyState } from '@/components/EmptyState'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { FluxSpinner, PullToRefresh } from '@/components/PullToRefresh'
import { PageHeader } from '@/components/Screen'
import { SettingsGroup } from '@/components/Settings'
import { Text } from '@/components/Text'
import { familyAllows } from '@/family'
import type { RootStackParamList } from '@/navigation'
import { downloadPercent, parseOfflineKey } from '@/offline-downloads'
import { queueServerDownload, type OfflineDownload } from '@/server/downloads'
import { useApp } from '@/state'
import { alphaColor, useColors } from '@/theme'

export function DownloadsScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const {
    preferences,
    serverSession,
    offlineDownloads,
    offlineDownloadsLoaded,
    refreshDownloads,
    pauseDownload,
    resumeDownload,
    cancelDownload,
  } = useApp()
  const [message, setMessage] = useState('')
  const [removing, setRemoving] = useState<string>()
  const items = offlineDownloadsLoaded ? offlineDownloads : undefined
  useEffect(() => {
    void refreshDownloads().catch(() => {
      setMessage('Could not read downloads.')
    })
  }, [refreshDownloads])

  const remove = async (item: OfflineDownload) => {
    try {
      await cancelDownload(item.key)
    } catch {
      setMessage('Could not remove this download.')
    } finally {
      setRemoving(undefined)
    }
  }
  const togglePause = async (item: OfflineDownload) => {
    setMessage('')
    try {
      if (item.status === 'paused') await resumeDownload(item)
      else await pauseDownload(item.key)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not update the download.')
    }
  }
  const retryFileId = (item: OfflineDownload) => {
    const parsed = parseOfflineKey(item.key)
    if (parsed?.kind !== 'server') return undefined
    return serverSession?.serverId === parsed.serverId && serverSession?.user.id === parsed.userId
      ? parsed.fileId
      : undefined
  }
  const retry = async (item: OfflineDownload, fileId: number) => {
    if (!serverSession) return
    setMessage('')
    try {
      await queueServerDownload(serverSession, fileId, item.name, item.certification)
      await refreshDownloads()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not retry the download.')
    }
  }
  const visible = items?.filter((item) =>
    familyAllows(item.certification, preferences.familyLevel, preferences.familyBlockUnrated),
  )
  const handleRefresh = useCallback(async () => {
    try {
      await refreshDownloads()
      setMessage('')
    } catch {
      setMessage('Could not read downloads.')
    }
  }, [refreshDownloads])
  return (
    <View layout={{ flex: 1 }} style={{ background: colors.canvas }}>
      <PageHeader
        title="Downloads"
        subtitle="Videos saved on this device for offline playback"
        onBack={() => navigation.goBack()}
      />
      <PullToRefresh onRefresh={handleRefresh} indicatorTop={8}>
        <ScrollView
          layout={{ flex: 1 }}
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
        >
          <ScrollViewContent
            layout={{
              gap: 14,
              paddingHorizontal: 20,
              paddingTop: 4,
              paddingBottom: insets.bottom + 28,
            }}
          >
            {message ? <Notice message={message} tone="danger" /> : null}
            {!items ? (
              <View layout={{ paddingVertical: 40, alignItems: 'center', gap: 12 }}>
                <FluxSpinner size={28} />
                <Text color={colors.muted}>Loading downloads…</Text>
              </View>
            ) : !visible?.length ? (
              <EmptyState
                icon={downloadIcon}
                title="No downloaded videos yet"
                message="Use Download from any movie or series menu to save videos for offline viewing."
              />
            ) : null}
            {visible?.map((item) => {
              const fileId = item.status === 'failed' ? retryFileId(item) : undefined
              const percent = downloadPercent(item)
              const statusText =
                item.error ||
                (item.status === 'downloading'
                  ? percent > 0
                    ? `Downloading · ${percent}%`
                    : 'Downloading…'
                  : item.status === 'paused'
                    ? percent > 0
                      ? `Paused · ${percent}%`
                      : 'Paused'
                    : item.status === 'queued'
                      ? 'Queued'
                      : 'Available offline')
              return (
                <SettingsGroup key={item.key}>
                  <View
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
                        width: 40,
                        height: 40,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      style={{
                        background:
                          item.status === 'failed'
                            ? alphaColor(colors.danger, 0.16)
                            : colors.elevated,
                        cornerRadius: 12,
                      }}
                    >
                      <Icon
                        source={item.uri ? playIcon : downloadIcon}
                        size={18}
                        color={item.status === 'failed' ? colors.danger : colors.ink}
                      />
                    </View>
                    <View layout={{ flex: 1, gap: 4 }}>
                      <Text weight="bold" fontSize={15} color={colors.ink} numberOfLines={2}>
                        {item.name}
                      </Text>
                      <Text
                        weight="regular"
                        fontSize={12.5}
                        color={item.error ? colors.danger : colors.muted}
                      >
                        {statusText}
                      </Text>
                      {item.status === 'downloading' || item.status === 'paused' ? (
                        <View
                          layout={{ height: 4, marginTop: 4, overflow: 'hidden' }}
                          style={{ background: colors.elevated, cornerRadius: 999 }}
                        >
                          <View
                            layout={{ height: 4, width: `${Math.max(4, percent)}%` }}
                            style={{
                              background: item.status === 'paused' ? colors.muted : colors.brand,
                              cornerRadius: 999,
                            }}
                          />
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <View
                    layout={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}
                    style={{ background: colors.surface, cornerRadius: 6 }}
                  >
                    {item.uri ? (
                      <PrimaryButton
                        label="Play offline"
                        icon={playIcon}
                        onPress={() => {
                          navigation.push('Player', {
                            id: `offline:${item.key}`,
                            offline: { uri: item.uri!, name: item.name },
                          })
                        }}
                      />
                    ) : null}
                    {item.status === 'downloading' ||
                    item.status === 'queued' ||
                    item.status === 'paused' ? (
                      <SecondaryButton
                        label={item.status === 'paused' ? 'Resume download' : 'Pause download'}
                        onPress={() => void togglePause(item)}
                      />
                    ) : null}
                    {fileId ? (
                      <PrimaryButton
                        label="Retry download"
                        onPress={() => void retry(item, fileId)}
                      />
                    ) : null}
                    {removing === item.key ? (
                      <View layout={{ flexDirection: 'row', gap: 8 }}>
                        <View layout={{ flex: 1 }}>
                          <SecondaryButton label="Keep" onPress={() => setRemoving(undefined)} />
                        </View>
                        <View layout={{ flex: 1 }}>
                          <SecondaryButton label="Remove" onPress={() => void remove(item)} />
                        </View>
                      </View>
                    ) : (
                      <SecondaryButton
                        label={
                          item.status === 'downloading' ||
                          item.status === 'queued' ||
                          item.status === 'paused'
                            ? 'Cancel download'
                            : 'Remove download'
                        }
                        onPress={() => setRemoving(item.key)}
                      />
                    )}
                  </View>
                </SettingsGroup>
              )
            })}
          </ScrollViewContent>
        </ScrollView>
      </PullToRefresh>
    </View>
  )
}
