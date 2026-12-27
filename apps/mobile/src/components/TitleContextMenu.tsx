import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { View } from 'nitro-ui-renderer'
import { useEffect, useState } from 'react'
import bookmarkIcon from '@/assets/icons/bookmark.svg'
import checkIcon from '@/assets/icons/check.svg'
import collectionsIcon from '@/assets/icons/collections.svg'
import eyeOffIcon from '@/assets/icons/eye-off.svg'
import infoIcon from '@/assets/icons/info.svg'
import playIcon from '@/assets/icons/play.svg'
import plusIcon from '@/assets/icons/plus.svg'
import trashIcon from '@/assets/icons/trash.svg'
import { CenterMenuModal } from '@/components/CenterMenuModal'
import { Icon } from '@/components/Icon'
import { Notice } from '@/components/Notice'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'
import { titleHasFile, type Title } from '@/data/catalog'
import { triggerHaptic } from '@/haptics'
import { localTitleDeleteTargets } from '@/local-library'
import type { RootStackParamList } from '@/navigation'
import { titleHasOfflineDownload } from '@/offline-downloads'
import { useApp, usePlaybackProgress } from '@/state'
import { useColors } from '@/theme'
import {
  noMoodIcon,
  watchMoodOption,
  watchMoodOptions,
  watchStatusOption,
  watchStatusOptions,
} from '@/watchlist'

type Stack = StackNavigationProp<RootStackParamList>

export type TitleContextTarget = {
  title: Title
  continueWatching?: boolean
  onPlay?: () => void
  initialMode?: 'hide' | 'delete' | 'watchlist' | 'mood'
  onDeleted?: () => void
}

function ActionRow({
  label,
  icon,
  danger = false,
  active = false,
  onPress,
}: {
  label: string
  icon: Parameters<typeof Icon>[0]['source']
  danger?: boolean
  active?: boolean
  onPress: () => void
}) {
  const colors = useColors()
  const tint = danger ? colors.danger : colors.ink
  return (
    <Pressable
      onPress={onPress}
      haptic="light"
      layout={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 14,
      }}
      style={{
        background: active ? colors.hover : colors.elevated,
        cornerRadius: 6,
      }}
    >
      <Icon source={icon} size={18} color={tint} />
      <Text
        weight={active ? 'bold' : 'medium'}
        fontSize={14.5}
        color={tint}
        layout={{ flex: 1 }}
        numberOfLines={1}
      >
        {label}
      </Text>
      {active ? <Icon source={checkIcon} size={16} color={colors.brand} /> : null}
    </Pressable>
  )
}

export function TitleContextMenu({
  target,
  onClose,
}: {
  target: TitleContextTarget | null
  onClose: () => void
}) {
  const navigation = useNavigation<Stack>()
  const colors = useColors()
  const {
    preferences,
    online,

    watchStatusFor,
    moodFor,
    setMood,
    setWatchStatus,
    removeWatchlist,
    toggleHidden,
    customCollections,
    collectionsSynced,
    libraryRoots,
    deleteLocalTitle,
    offlineDownloads,
    syncServerTitleWatched,
    clearServerTitleWatch,
  } = useApp()
  const { progressFor, setProgress } = usePlaybackProgress()
  const [confirmMode, setConfirmMode] = useState<'hide' | 'delete' | 'watchlist' | 'mood' | null>(
    null,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    setConfirmMode(target?.initialMode ?? null)
    setError('')
  }, [target])

  const closeAll = () => {
    setConfirmMode(null)
    setError('')
    onClose()
  }

  const title = target?.title
  const continueWatching = target?.continueWatching
  const onPlay = target?.onPlay
  const entry = title ? progressFor(title.id) : undefined
  const isFinished = Boolean(entry && entry.duration > 0 && entry.position / entry.duration >= 0.95)
  const isStarted = Boolean(entry && entry.position > 0 && !isFinished)
  const watchStatus = title ? watchStatusFor(title.id) : null
  const watchOption = watchStatus ? watchStatusOption(watchStatus) : null
  const mood = title ? moodFor(title.id) : null
  const moodOption = mood ? watchMoodOption(mood) : null
  const hasOffline = title ? titleHasOfflineDownload(offlineDownloads, title) : false
  const canPlay = title ? hasOffline || (title.source !== 'online' && titleHasFile(title)) : false
  const deleteTargets = title ? localTitleDeleteTargets(title, libraryRoots) : null
  const canDeleteFile = Boolean(deleteTargets?.fileUris.length)

  const toggleWatched = () => {
    if (!title) return
    triggerHaptic('light')
    const nextWatched = !isFinished
    if (isFinished) {
      setProgress(title.id, {
        position: 0,
        duration: entry?.duration ?? Math.max(title.runtime, 1) * 60,
      })
    } else {
      const duration = Math.max(entry?.duration ?? 0, Math.max(title.runtime, 1) * 60)
      setProgress(title.id, {
        position: duration,
        duration,
        season: entry?.season,
        episode: entry?.episode,
      })
    }
    syncServerTitleWatched(title.id, nextWatched)
    closeAll()
  }

  const modalTitle =
    confirmMode === 'hide'
      ? 'Hide this title?'
      : confirmMode === 'delete'
        ? 'Delete from device?'
        : confirmMode === 'watchlist'
          ? 'Watchlist status'
          : confirmMode === 'mood'
            ? 'Mood'
            : undefined

  return (
    <CenterMenuModal
      open={Boolean(target)}
      title={modalTitle}
      onBack={
        confirmMode
          ? () => (target?.initialMode ? closeAll() : setConfirmMode(null))
          : undefined
      }
      onClose={closeAll}
    >
      {!title ? null : confirmMode === 'hide' ? (
        <View layout={{ paddingHorizontal: 4, gap: 6 }}>
          <Text
            weight="regular"
            fontSize={13}
            lineHeight={19}
            color={colors.muted}
            layout={{ paddingHorizontal: 10, paddingBottom: 4 }}
          >
            It will be hidden from Home, Search, and Libraries. You can restore it in Settings →
            Hidden titles.
          </Text>
          <ActionRow
            label="Hide this title"
            icon={eyeOffIcon}
            danger
            onPress={() => {
              triggerHaptic('medium')
              toggleHidden(title.id)
              closeAll()
            }}
          />
          <ActionRow label="Cancel" icon={infoIcon} onPress={() => setConfirmMode(null)} />
        </View>
      ) : confirmMode === 'delete' ? (
        <View layout={{ paddingHorizontal: 4, gap: 6 }}>
          <Text
            weight="regular"
            fontSize={13}
            lineHeight={19}
            color={colors.muted}
            layout={{ paddingHorizontal: 10, paddingBottom: 4 }}
          >
            {title.kind === 'series'
              ? deleteTargets?.fileUris.length === 1
                ? 'This permanently deletes this series’s episode file and empty series folders from your device.'
                : `This permanently deletes all ${deleteTargets?.fileUris.length ?? 0} episode files and empty series folders from your device.`
              : 'This permanently deletes this title’s video file from your device.'}
          </Text>
          {error ? <Notice message={error} tone="danger" /> : null}
          <ActionRow
            label={busy ? 'Deleting…' : 'Delete permanently'}
            icon={trashIcon}
            danger
            onPress={() => {
              if (busy || !canDeleteFile) return
              setBusy(true)
              setError('')
              void deleteLocalTitle(title)
                .then(() => {
                  const onDeleted = target?.onDeleted
                  triggerHaptic('success')
                  closeAll()
                  onDeleted?.()
                })
                .catch((err) => {
                  setError(err instanceof Error ? err.message : 'Could not delete the file.')
                })
                .finally(() => setBusy(false))
            }}
          />
          <ActionRow
            label="Cancel"
            icon={infoIcon}
            onPress={() => (target?.initialMode ? closeAll() : setConfirmMode(null))}
          />
        </View>
      ) : confirmMode === 'watchlist' ? (
        <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 18 }}>
          {watchStatusOptions
            .filter((option) => !option.seriesOnly || title.kind === 'series')
            .map((option) => (
              <ActionRow
                key={option.value}
                label={option.label}
                icon={option.icon}
                active={watchStatus === option.value}
                onPress={() => {
                  triggerHaptic('selection')
                  setWatchStatus(title.id, option.value)
                  closeAll()
                }}
              />
            ))}
          {watchStatus ? (
            <ActionRow
              label="Remove from Watchlist"
              icon={trashIcon}
              danger
              onPress={() => {
                triggerHaptic('light')
                removeWatchlist(title.id)
                closeAll()
              }}
            />
          ) : null}
        </View>
      ) : confirmMode === 'mood' ? (
        <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 18 }}>
          {watchMoodOptions.map((option) => (
            <ActionRow
              key={option.value}
              label={option.label}
              icon={option.icon}
              active={mood === option.value}
              onPress={() => {
                triggerHaptic('selection')
                setMood(title.id, option.value)
                closeAll()
              }}
            />
          ))}
          <ActionRow
            label="No mood"
            icon={noMoodIcon}
            active={mood == null}
            onPress={() => {
              triggerHaptic('selection')
              setMood(title.id, null)
              closeAll()
            }}
          />
        </View>
      ) : (
        <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 18 }}>
          {canPlay && onPlay ? (
            <ActionRow
              label={isStarted ? 'Continue watching' : 'Play'}
              icon={playIcon}
              onPress={() => {
                closeAll()
                onPlay()
              }}
            />
          ) : null}
          <ActionRow
            label="Details"
            icon={infoIcon}
            onPress={() => {
              closeAll()
              navigation.push('Title', { id: title.id })
            }}
          />
          {continueWatching ? (
            <ActionRow
              label="Remove from Continue Watching"
              icon={eyeOffIcon}
              onPress={() => {
                triggerHaptic('light')
                setProgress(title.id, { position: 0, duration: entry?.duration ?? 0 })
                clearServerTitleWatch(title.id)
                closeAll()
              }}
            />
          ) : null}
          <ActionRow
            label={isFinished ? 'Mark as unwatched' : 'Mark as finished'}
            icon={isFinished ? eyeOffIcon : checkIcon}
            onPress={toggleWatched}
          />
          <ActionRow
            label={watchOption ? `Watchlist · ${watchOption.label}` : 'Add to Watchlist'}
            icon={watchOption?.icon ?? bookmarkIcon}
            onPress={() => {
              if (!watchStatus) {
                triggerHaptic('light')
                setWatchStatus(title.id, 'watch-later')
                closeAll()
              } else {
                setConfirmMode('watchlist')
              }
            }}
          />
          {watchStatus ? (
            <ActionRow
              label={moodOption ? `Mood · ${moodOption.label}` : 'Mood · None'}
              icon={moodOption?.icon ?? noMoodIcon}
              onPress={() => setConfirmMode('mood')}
            />
          ) : null}
          {!collectionsSynced || title.tmdbId ? (
            <ActionRow
              label="Add to collection"
              icon={collectionsIcon ?? plusIcon}
              onPress={() => {
                closeAll()
                if (customCollections.length) {
                  navigation.navigate('CustomCollection', { add: title.id })
                } else {
                  navigation.navigate('CustomCollection', { create: true, add: title.id })
                }
              }}
            />
          ) : null}
          <ActionRow
            label="Hide this title"
            icon={eyeOffIcon}
            danger
            onPress={() => setConfirmMode('hide')}
          />
          {canDeleteFile ? (
            <ActionRow
              label="Delete from device"
              icon={trashIcon}
              danger
              onPress={() => setConfirmMode('delete')}
            />
          ) : null}
        </View>
      )}
    </CenterMenuModal>
  )
}
