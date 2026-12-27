import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  ScrollView,
  ScrollViewContent,
  View,
  type Animator,
  type EdgeInsets,
  type ViewRef,
} from 'nitro-ui-renderer'
import {
  type ReactNode,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import positionIcon from '@/assets/icons/arrow-up-down.svg'
import checkIcon from '@/assets/icons/check.svg'
import closeIcon from '@/assets/icons/close.svg'
import lockIcon from '@/assets/icons/lock.svg'
import { Button, CircleButton } from '@/components/Buttons'
import { Icon } from '@/components/Icon'
import { Pressable } from '@/components/Pressable'
import { Text } from '@/components/Text'
import type { ScrubState } from '@/components/PlayerTimeline'
import { SUBTITLE_SIZES, SUBTITLE_STYLES, type SubtitleStylePreset } from '@/player-tracks'
import { timeLabel, useColors } from '@/theme'

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }

export const SPEED_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2]

export type TrackOption = { label: string; selected: boolean }

export function FitToast({ label }: { label: string | null }) {
  const colors = useColors()
  const boxRef = useRef<ViewRef>(null)
  const animRef = useRef<Animator | null>(null)

  useEffect(() => {
    const node = boxRef.current
    if (!node || !label) return
    animRef.current?.stopAnimation(true)
    node.opacity = 0
    node.setScale(0.94, 0.94, 1)
    const anim = node.animate(0.16, AnimationCurve.EaseOut, () => {
      node.opacity = 1
      node.setScale(1, 1, 1)
    })
    animRef.current = anim
    anim.startAnimation()
    return () => {
      animRef.current?.stopAnimation(true)
    }
  }, [label])

  if (!label) return null
  return (
    <View layout={{ position: 'absolute', top: 50, left: 0, right: 0, alignItems: 'center' }}>
      <View
        ref={boxRef}
        layout={{
          paddingHorizontal: 18,
          paddingVertical: 10,
          borderWidth: 1.2,
        }}
        style={{
          background: colors.surface,
          borderColor: colors.line,
          cornerRadius: 22,
        }}
      >
        <Text weight="bold" fontSize={14} color={colors.ink}>
          {label}
        </Text>
      </View>
    </View>
  )
}

export function BoostBadge() {
  const colors = useColors()
  return (
    <View layout={{ position: 'absolute', top: 68, left: 0, right: 0, alignItems: 'center' }}>
      <View
        layout={{ paddingHorizontal: 16, paddingVertical: 8, borderWidth: 0.75 }}
        style={{
          background: colors.surface,
          borderColor: colors.line,
          cornerRadius: 999,
        }}
      >
        <Text weight="bold" fontSize={13} color={colors.ink}>
          2× speed
        </Text>
      </View>
    </View>
  )
}

export function SeekSideOverlay({ seconds }: { seconds: number | null }) {
  const colors = useColors()
  const boxRef = useRef<ViewRef>(null)
  const animRef = useRef<Animator | null>(null)

  useEffect(() => {
    const node = boxRef.current
    if (!node || seconds == null) return
    animRef.current?.stopAnimation(true)
    node.opacity = 0
    node.setScale(0.9, 0.9, 1)
    const anim = node.animate(0.12, AnimationCurve.EaseOut, () => {
      node.opacity = 1
      node.setScale(1, 1, 1)
    })
    animRef.current = anim
    anim.startAnimation()
    return () => {
      animRef.current?.stopAnimation(true)
    }
  }, [seconds])

  if (seconds == null) return null
  const forward = seconds > 0
  return (
    <View
      ref={boxRef}
      layout={{
        position: 'absolute',
        top: '42%',
        ...(forward ? { right: '12%' } : { left: '12%' }),
        paddingHorizontal: 12,
        paddingVertical: 6,
      }}
      style={{ background: colors.surface, cornerRadius: 999 }}
    >
      <Text weight="bold" fontSize={23} lineHeight={28} color={colors.ink}>
        {`${forward ? '+' : '−'}${Math.abs(Math.round(seconds))}s`}
      </Text>
    </View>
  )
}

export function LockedOverlay({
  unlockHint,
  onShowHint,
  onUnlock,
  insets,
}: {
  unlockHint: boolean
  onShowHint: () => void
  onUnlock: () => void
  insets: EdgeInsets
}) {
  const colors = useColors()
  return (
    <View layout={fill}>
      <Pressable onPress={onShowHint} layout={fill} pressScale={1} pressOpacity={1} />
      {unlockHint ? (
        <View
          layout={{
            position: 'absolute',
            top: Math.max(insets.top, 12) + 8,
            right: Math.max(insets.right, 12) + 8,
          }}
        >
          <CircleButton
            icon={lockIcon}
            size={60}
            iconSize={28}
            background={colors.tonal}
            onPress={onUnlock}
          />
        </View>
      ) : null}
    </View>
  )
}

export type ScrubPreviewHandle = { update: (state: ScrubState | null) => void }

export const ScrubPreview = forwardRef<
  ScrubPreviewHandle,
  {
    viewportWidth: number
    bottom: number
  }
>(function ScrubPreview({ viewportWidth, bottom }, ref) {
  const colors = useColors()
  const view = useRef<ViewRef>(null)
  const latest = useRef<ScrubState | null>(null)
  const [label, setLabel] = useState<{ seconds: number; cancelling: boolean } | null>(null)
  const move = useCallback(() => {
    const state = latest.current
    if (!state || !view.current) return
    const usableTrack = Math.max(60, state.trackWidth || viewportWidth - 176)
    const centerX = 88 + state.fraction * usableTrack
    const pillWidth = state.cancelling ? 144 : 74
    const left = Math.max(24, Math.min(viewportWidth - pillWidth - 24, centerX - pillWidth / 2))
    view.current.setTranslation(left, 0, 0)
  }, [viewportWidth])

  useImperativeHandle(
    ref,
    () => ({
      update(state) {
        const previous = latest.current
        latest.current = state
        move()
        if (!state) {
          if (previous) setLabel(null)
        } else if (
          previous?.cancelling !== state.cancelling ||
          (!state.cancelling && Math.floor(previous.time) !== Math.floor(state.time))
        ) {
          setLabel({ seconds: Math.floor(state.time), cancelling: state.cancelling })
        }
      },
    }),
    [move],
  )
  useLayoutEffect(move, [label, move])

  if (!label) return null
  return (
    <View
      ref={view}
      layout={{
        position: 'absolute',
        left: 0,
        bottom,
        minWidth: label.cancelling ? 144 : 74,
        alignItems: 'center',
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderWidth: 1,
      }}
      style={{
        background: colors.surface,
        borderColor: colors.line,
        cornerRadius: 8,
      }}
    >
      <Text weight="bold" fontSize={12} color={colors.ink} numberOfLines={1}>
        {label.cancelling ? 'Release to cancel' : timeLabel(label.seconds)}
      </Text>
    </View>
  )
})

export function PlayFromStartPrompt({
  right,
  bottom,
  onRestart,
  onClose,
}: {
  right: number
  bottom: number
  onRestart: () => void
  onClose: () => void
}) {
  const colors = useColors()
  return (
    <View
      layout={{
        position: 'absolute',
        right,
        bottom,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <Pressable
        onPress={onRestart}
        haptic="light"
        layout={{
          minHeight: 44,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 18,
          borderWidth: 1,
        }}
        style={{ background: colors.surface, borderColor: colors.line, cornerRadius: 999 }}
      >
        <Text weight="bold" fontSize={14} color={colors.ink} numberOfLines={1}>
          Play from start
        </Text>
      </Pressable>
      <Pressable
        onPress={onClose}
        haptic="selection"
        layout={{
          width: 44,
          height: 44,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
        }}
        style={{ background: colors.surface, borderColor: colors.line, cornerRadius: 999 }}
      >
        <Icon source={closeIcon} size={18} color={colors.ink} />
      </Pressable>
    </View>
  )
}

export function PlaybackEndActions({
  insets,
  hasNextEpisode,
  autoNextArmed,
  countdown,
  onReplay,
  onCancelAutoNext,
  onNext,
}: {
  insets: EdgeInsets
  hasNextEpisode: boolean
  autoNextArmed: boolean
  countdown: number
  onReplay: () => void
  onCancelAutoNext: () => void
  onNext: () => void
}) {
  const fillFraction = autoNextArmed ? Math.max(0, Math.min(1, 1 - countdown / 10)) : 0
  const colors = useColors()
  return (
    <View
      layout={{
        position: 'absolute',
        right: Math.max(insets.right, 10) + 24,
        bottom: Math.max(insets.bottom, 8) + 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
      }}
    >
      <Pressable
        onPress={onReplay}
        haptic="light"
        layout={{
          minWidth: 136,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 22,
          paddingVertical: 12,
        }}
        style={{ background: colors.tonal, cornerRadius: 999 }}
      >
        <Text weight="bold" fontSize={14} color={colors.ink}>
          Play again
        </Text>
      </Pressable>
      {hasNextEpisode ? (
        <Pressable
          onPress={onNext}
          haptic="light"
          layout={{
            minWidth: 148,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 22,
            paddingVertical: 12,
            overflow: 'hidden',
          }}
          style={{ background: colors.brand, cornerRadius: 999 }}
        >
          {autoNextArmed ? (
            <View
              layout={{
                position: 'absolute',
                left: 0,
                top: 0,
                bottom: 0,
                width: `${Math.round(fillFraction * 100)}%`,
              }}
              style={{ background: 'rgba(0, 0, 0, 0.12)' }}
            />
          ) : null}
          <Text weight="bold" fontSize={14} color={colors.onBrand}>
            Next Episode
          </Text>
        </Pressable>
      ) : null}
      {autoNextArmed && hasNextEpisode ? (
        <Pressable
          onPress={onCancelAutoNext}
          haptic="selection"
          layout={{
            minWidth: 100,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 18,
            paddingVertical: 12,
          }}
          style={{ background: colors.elevated, cornerRadius: 999 }}
        >
          <Text weight="bold" fontSize={14} color={colors.ink}>
            Cancel
          </Text>
        </Pressable>
      ) : null}
    </View>
  )
}

export function SpeedPanel({
  visible,
  rate,
  onClose,
  onSelect,
}: {
  visible: boolean
  rate: number
  onClose: () => void
  onSelect: (rate: number) => void
}) {
  const colors = useColors()
  if (!visible) return null
  return (
    <View
      layout={{ ...fill, alignItems: 'center', justifyContent: 'center', padding: 16 }}
      style={{ background: 'rgba(0, 0, 0, 0.55)' }}
    >
      <Pressable onPress={onClose} layout={fill} pressScale={1} pressOpacity={1} />
      <View
        layout={{
          width: 264,
          maxHeight: '92%',
          padding: 10,
          overflow: 'hidden',
        }}
        style={{ background: colors.elevated, cornerRadius: 24 }}
      >
        <View
          layout={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingLeft: 12,
          }}
        >
          <Text weight="bold" fontSize={14} color={colors.ink}>
            Playback speed
          </Text>
          <Pressable
            onPress={onClose}
            haptic="light"
            layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            style={{ cornerRadius: 999 }}
          >
            <Icon source={closeIcon} size={18} color={colors.ink} />
          </Pressable>
        </View>
        <ScrollView layout={{ flex: 0, maxHeight: 280 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent layout={{ gap: 2 }}>
            {SPEED_RATES.map((value) => {
              const active = Math.abs(rate - value) < 0.001
              return (
                <Pressable
                  key={value}
                  onPress={() => onSelect(value)}
                  haptic="selection"
                  layout={{
                    height: 46,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    paddingHorizontal: 14,
                  }}
                  style={{ background: active ? colors.tonal : 'transparent', cornerRadius: 12 }}
                >
                  <Text
                    weight={active ? 'bold' : 'medium'}
                    fontSize={15}
                    color={active ? colors.ink : colors.muted}
                  >
                    {`${value}×`}
                  </Text>
                  {active ? <Icon source={checkIcon} size={16} color={colors.ink} /> : null}
                </Pressable>
              )
            })}
          </ScrollViewContent>
        </ScrollView>
      </View>
    </View>
  )
}

function SubtitleEditor({
  fromTop,
  position,
  stylePreset,
  sizePercent,
  onChange,
  onStyleChange,
  onSizeChange,
  onDone,
}: {
  fromTop: boolean
  position: number
  stylePreset: SubtitleStylePreset
  sizePercent: number
  onChange: (value: number) => void
  onStyleChange: (preset: SubtitleStylePreset) => void
  onSizeChange: (size: number) => void
  onDone: () => void
}) {
  const colors = useColors()
  const [preview, setPreview] = useState(position)
  const saved = useRef(position)
  saved.current = position
  const commit = useRef(onChange)
  commit.current = onChange
  const pan = useMemo(() => {
    const gesture = new PanGestureRecognizer()
    let start = 0
    gesture.onPan = (recognizer, view) => {
      const state = recognizer.state
      if (state === GestureRecognizerState.Began) start = saved.current
      if (state === GestureRecognizerState.Cancelled || state === GestureRecognizerState.Failed) {
        setPreview(saved.current)
        return
      }
      const height = view.getFrame().height
      if (!height) return
      const next = Math.round(
        start + (recognizer.translation(view).y * (fromTop ? 100 : -100)) / height,
      )
      const value = Math.max(0, Math.min(90, next))
      setPreview(value)
      if (state === GestureRecognizerState.Ended) commit.current(value)
    }
    return gesture
  }, [fromTop])
  useEffect(() => () => pan.dispose(), [pan])

  const preset =
    SUBTITLE_STYLES.find((item) => item.id === stylePreset) ?? SUBTITLE_STYLES[0]
  const previewFontSize = Math.round(22 * (sizePercent / 100))
  const sizeIndex = SUBTITLE_SIZES.indexOf(sizePercent as (typeof SUBTITLE_SIZES)[number])
  const canShrink = sizeIndex > 0 || (sizeIndex === -1 && sizePercent > SUBTITLE_SIZES[0])
  const canGrow =
    (sizeIndex >= 0 && sizeIndex < SUBTITLE_SIZES.length - 1) ||
    (sizeIndex === -1 && sizePercent < SUBTITLE_SIZES[SUBTITLE_SIZES.length - 1])
  const stepSize = (direction: -1 | 1) => {
    const current =
      sizeIndex >= 0
        ? sizeIndex
        : Math.max(
            0,
            SUBTITLE_SIZES.findIndex((value) => value >= sizePercent),
          )
    const next = SUBTITLE_SIZES[Math.max(0, Math.min(SUBTITLE_SIZES.length - 1, current + direction))]
    if (next !== undefined) onSizeChange(next)
  }

  return (
    <View layout={fill} style={{ background: 'rgba(0,0,0,0.28)' }}>
      <View layout={fill} gestureRecognizers={[pan]}>
        <View
          isUserInteractionEnabled={false}
          layout={{
            position: 'absolute',
            ...(fromTop ? { top: `${preview}%` as const } : { bottom: `${preview}%` as const }),
            left: 24,
            right: 24,
            alignItems: 'center',
          }}
        >
          <View
            layout={{
              paddingHorizontal: 22,
              paddingVertical: 12,
              borderWidth: preset.border === 'transparent' ? 0 : 1,
            }}
            style={{
              background: preset.background,
              borderColor: preset.border,
              cornerRadius: 10,
            }}
          >
            <Text weight="medium" color={preset.color} fontSize={previewFontSize} textAlign="center">
              Drag subtitles up or down
            </Text>
          </View>
        </View>
      </View>
      <View
        layout={{
          position: 'absolute',
          ...((fromTop ? 100 - preview : preview) > 58 ? { bottom: 16 } : { top: 16 }),
          left: 16,
          right: 16,
          alignItems: 'center',
        }}
      >
        <View
          layout={{
            maxWidth: '100%',
            padding: 10,
            gap: 8,
          }}
          style={{ background: colors.elevated, cornerRadius: 20 }}
        >
          <View
            layout={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable
                onPress={() => stepSize(-1)}
                disabled={!canShrink}
                haptic="selection"
                layout={{
                  minWidth: 44,
                  minHeight: 40,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                }}
                style={{
                  background: colors.tonal,
                  cornerRadius: 999,
                  opacity: canShrink ? 1 : 0.4,
                }}
              >
                <Text weight="bold" fontSize={14} color={colors.ink}>
                  A−
                </Text>
              </Pressable>
              <Text
                weight="bold"
                fontSize={13}
                color={colors.ink}
                layout={{ minWidth: 46 }}
                textAlign="center"
              >
                {`${sizePercent}%`}
              </Text>
              <Pressable
                onPress={() => stepSize(1)}
                disabled={!canGrow}
                haptic="selection"
                layout={{
                  minWidth: 44,
                  minHeight: 40,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: 10,
                }}
                style={{
                  background: colors.tonal,
                  cornerRadius: 999,
                  opacity: canGrow ? 1 : 0.4,
                }}
              >
                <Text weight="bold" fontSize={14} color={colors.ink}>
                  A+
                </Text>
              </Pressable>
            </View>
            <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Button
                label="Reset"
                size="compact"
                variant="tonal"
                onPress={() => {
                  setPreview(8)
                  onChange(8)
                  onStyleChange('default')
                  onSizeChange(100)
                }}
              />
              <Button label="Done" size="compact" onPress={onDone} />
            </View>
          </View>
          <View
            layout={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 6,
              justifyContent: 'center',
            }}
          >
            {SUBTITLE_STYLES.map((option) => {
              const active = option.id === stylePreset
              return (
                <Pressable
                  key={option.id}
                  onPress={() => onStyleChange(option.id)}
                  haptic="selection"
                  layout={{
                    minHeight: 36,
                    paddingHorizontal: 12,
                    justifyContent: 'center',
                    borderWidth: 1,
                  }}
                  style={{
                    background: active ? colors.brand : colors.tonal,
                    borderColor: active ? colors.brand : 'transparent',
                    cornerRadius: 999,
                  }}
                >
                  <Text
                    weight={active ? 'bold' : 'medium'}
                    fontSize={12}
                    color={active ? colors.onBrand : colors.ink}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              )
            })}
          </View>
        </View>
      </View>
    </View>
  )
}

export function PlayerOptionsPanel({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: ReactNode
}) {
  const colors = useColors()
  return (
    <View
      layout={{ ...fill, alignItems: 'center', justifyContent: 'center', padding: 16 }}
      style={{ background: 'rgba(0, 0, 0, 0.55)' }}
    >
      <Pressable onPress={onClose} layout={fill} pressScale={1} pressOpacity={1} />
      <View
        layout={{
          width: 380,
          maxWidth: '92%',
          maxHeight: '92%',
          padding: 10,
          overflow: 'hidden',
        }}
        style={{ background: colors.elevated, cornerRadius: 24 }}
      >
        <View
          layout={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingLeft: 12,
          }}
        >
          <Text weight="bold" fontSize={14} color={colors.ink}>
            {title}
          </Text>
          <Pressable
            onPress={onClose}
            haptic="light"
            layout={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
            style={{ cornerRadius: 999 }}
          >
            <Icon source={closeIcon} size={18} color={colors.ink} />
          </Pressable>
        </View>
        <ScrollView layout={{ flex: 0, flexShrink: 1, maxHeight: 280 }} showsVerticalScrollIndicator={false}>
          <ScrollViewContent layout={{ paddingBottom: 4 }}>
            {children}
          </ScrollViewContent>
        </ScrollView>
      </View>
    </View>
  )
}

export function PlayerOption({
  label,
  selected,
  onPress,
}: TrackOption & { onPress: () => void }) {
  const colors = useColors()
  return (
    <Pressable
      onPress={onPress}
      haptic="selection"
      layout={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        paddingVertical: 8,
      }}
      style={{ background: selected ? colors.tonal : 'transparent', cornerRadius: 12 }}
    >
      <Text
        weight={selected ? 'bold' : 'medium'}
        fontSize={14}
        color={selected ? colors.ink : colors.muted}
        layout={{ flex: 1 }}
      >
        {label}
      </Text>
      {selected ? <Icon source={checkIcon} size={16} color={colors.ink} /> : null}
    </Pressable>
  )
}

export function AudioPanel({
  visible,
  audioTracks,
  subtitleTracks,
  secondaryTracks,
  editingSecondary,
  subtitlePosition,
  subtitleStyle = 'default',
  subtitleSize = 100,
  editingPosition,
  onEditPosition,
  onPositionChange,
  onStyleChange,
  onSizeChange,
  onClose,
  onSelectAudio,
  onSelectSubtitle,
}: {
  visible: boolean
  audioTracks: TrackOption[]
  subtitleTracks: TrackOption[]
  secondaryTracks?: TrackOption[]
  editingSecondary: boolean
  subtitlePosition?: number
  subtitleStyle?: SubtitleStylePreset
  subtitleSize?: number
  editingPosition: boolean
  onEditPosition: (editing: boolean, secondary?: boolean) => void
  onPositionChange: (value: number) => void
  onStyleChange: (preset: SubtitleStylePreset) => void
  onSizeChange: (size: number) => void
  onClose: () => void
  onSelectAudio: (index: number) => void
  onSelectSubtitle: (index: number, secondary: boolean) => void
}) {
  const colors = useColors()
  if (!visible) return null
  if (editingPosition && subtitlePosition !== undefined) {
    return (
      <SubtitleEditor
        fromTop={editingSecondary}
        position={subtitlePosition}
        stylePreset={subtitleStyle}
        sizePercent={subtitleSize}
        onChange={onPositionChange}
        onStyleChange={onStyleChange}
        onSizeChange={onSizeChange}
        onDone={() => onEditPosition(false)}
      />
    )
  }
  const section = (tracks: TrackOption[], secondary: boolean) => (
    <View>
      <View
        layout={{
          paddingLeft: 14,
          minHeight: 40,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <Text weight="bold" fontSize={11} color={colors.muted}>
          {secondary ? 'SECONDARY' : 'PRIMARY'} SUBTITLES
        </Text>
        {subtitlePosition !== undefined && tracks.length > 0 ? (
          <Pressable
            onPress={() => onEditPosition(true, secondary)}
            haptic="light"
            layout={{
              height: 48,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 14,
            }}
          >
            <Icon source={positionIcon} size={15} color={colors.ink} />
            <Text weight="medium" fontSize={13} color={colors.ink}>
              Style & position
            </Text>
          </Pressable>
        ) : null}
      </View>
      <PlayerOption
        label="Off"
        selected={!tracks.some((track) => track.selected)}
        onPress={() => onSelectSubtitle(-1, secondary)}
      />
      {tracks.map((track, index) => (
        <PlayerOption key={index} {...track} onPress={() => onSelectSubtitle(index, secondary)} />
      ))}
    </View>
  )
  return (
    <PlayerOptionsPanel title="Audio & Subtitles" onClose={onClose}>
      <Text
        weight="bold"
        fontSize={11}
        color={colors.muted}
        layout={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: 4 }}
      >
        AUDIO
      </Text>
      {audioTracks.length ? (
        audioTracks.map((track, index) => (
          <PlayerOption key={index} {...track} onPress={() => onSelectAudio(index)} />
        ))
      ) : (
        <PlayerOption label="Default audio track" selected onPress={onClose} />
      )}
      {section(subtitleTracks, false)}
      {secondaryTracks?.length ? section(secondaryTracks, true) : null}
    </PlayerOptionsPanel>
  )
}
