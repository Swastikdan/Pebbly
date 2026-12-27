import { ScrollView, ScrollViewContent, View, useSafeAreaInsets } from 'nitro-ui-renderer'
import { useMemo } from 'react'
import arrowLeft from '@/assets/icons/arrow-left.svg'
import { artworkFadeToCanvas, gradient, rgba, useColors, shadows } from '@/theme'
import { artworkPalette, type ArtworkPalette } from '@/remote-image'
import { ArtworkImage } from '@/components/ArtworkImage'
import { CircleButton } from '@/components/Buttons'
import { GRID_GAP, useGridCardWidth } from '@/components/MediaCard'
import { ShimmerBlock as SkeletonBlock } from '@/components/Shimmer'
import { TopFade } from '@/components/TopFade'

export function EpisodeRowSkeleton({
  horizontalPadding = 20,
  showAction = false,
}: {
  horizontalPadding?: number
  showAction?: boolean
}) {
  const colors = useColors()
  return (
    <View layout={{ paddingHorizontal: horizontalPadding, paddingBottom: 8 }}>
      <View
        layout={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10 }}
        style={{ background: colors.surface, cornerRadius: 18 }}
      >
        <SkeletonBlock width={142} aspectRatio={16 / 9} radius={12} />
        <View layout={{ flex: 1, gap: 6 }}>
          <View layout={{ height: 18, justifyContent: 'center' }}>
            <SkeletonBlock width="70%" height={14} radius={4} />
          </View>
          <View layout={{ gap: 6 }}>
            <SkeletonBlock width="94%" height={12} radius={3} />
            <SkeletonBlock width="72%" height={12} radius={3} />
          </View>
          <View layout={{ height: 14, justifyContent: 'center' }}>
            <SkeletonBlock width={60} height={11} radius={3} />
          </View>
        </View>
        {showAction ? <SkeletonBlock width={38} height={38} radius={999} /> : null}
      </View>
    </View>
  )
}

/**
 * First paint for a title whose detail is still arriving. It mirrors the real
 * page (hero, facts, rating, synopsis, tabs, default tab, action bar) so the
 * content can replace it without moving any section.
 */
export function TitleSkeleton({
  onBack,
  series,
  artUrl,
  tint,
  palette: providedPalette,
}: {
  onBack: () => void
  series: boolean
  artUrl?: string
  tint: string
  palette?: ArtworkPalette
}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const cardWidth = useGridCardWidth()
  const palette = useMemo(
    () => providedPalette ?? artworkPalette(null, colors),
    [colors, providedPalette],
  )
  const posterFade = useMemo(
    () => artworkFadeToCanvas(tint, colors.backdrop, 0.34, 0.94),
    [tint, colors.backdrop],
  )

  return (
    <View layout={{ flex: 1 }} style={{ background: colors.backdrop }}>
      <ScrollView
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <ScrollViewContent layout={{ paddingBottom: 116 }}>
          <View layout={{ height: 440 + insets.top, overflow: 'hidden' }}>
            {artUrl ? (
              <>
                <View
                  layout={{ position: 'absolute', top: 0, left: 0, right: 0, aspectRatio: 2 / 3 }}
                >
                  <ArtworkImage url={artUrl} resizeMode="cover" />
                </View>
                <View
                  layout={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
                  style={{ background: posterFade }}
                />
              </>
            ) : (
              <SkeletonBlock fill radius={0} />
            )}
            <View
              layout={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 56 }}
              style={{ background: gradient([rgba('#000000', 0.4), rgba('#000000', 0)]) }}
            />
            <View
              layout={{
                position: 'absolute',
                bottom: 28,
                left: 20,
                right: 20,
                alignItems: 'center',
              }}
            >
              <View
                layout={{
                  width: '78%',
                  height: 92,
                  maxWidth: 520,
                  justifyContent: 'flex-end',
                  alignItems: 'center',
                }}
              >
                <SkeletonBlock width="66%" height={52} radius={10} />
              </View>
            </View>
          </View>

          <View layout={{ paddingHorizontal: 20, gap: 18, paddingTop: 16 }}>
            <View
              layout={{ minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              <View
                layout={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  overflow: 'hidden',
                }}
                style={{ cornerRadius: 999 }}
              >
                <SkeletonBlock width={64} height={30} radius={7} />
                <SkeletonBlock width={48} height={30} radius={7} />
                <SkeletonBlock width={84} height={30} radius={7} />
                <SkeletonBlock width={54} height={30} radius={7} />
              </View>
              <View
                layout={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  overflow: 'hidden',
                }}
                style={{ cornerRadius: 999 }}
              >
                <SkeletonBlock width={72} height={30} radius={7} />
                <SkeletonBlock width={58} height={30} radius={7} />
                <SkeletonBlock width={68} height={30} radius={7} />
              </View>
            </View>

            <View layout={{ alignItems: 'center' }}>
              <SkeletonBlock width={176} height={46} radius={999} />
            </View>

            <View layout={{ gap: 8, minHeight: 132 }}>
              <View layout={{ gap: 8 }}>
                {['100%', '94%', '97%', '58%'].map((width) => (
                  <View key={width} layout={{ height: 22, justifyContent: 'center' }}>
                    <SkeletonBlock width={width as `${number}%`} height={14} />
                  </View>
                ))}
              </View>
              <SkeletonBlock width={92} height={16} />
            </View>

            <SkeletonBlock width="100%" height={48} radius={999} />

            {series ? (
              <View layout={{ gap: 16 }}>
                <View
                  layout={{
                    minHeight: 44,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <SkeletonBlock width={132} height={44} radius={14} />
                  <View layout={{ flexDirection: 'row', gap: 8 }}>
                    <SkeletonBlock width={44} height={44} radius={999} />
                    <SkeletonBlock width={44} height={44} radius={999} />
                  </View>
                </View>
                <View>
                  {[0, 1, 2, 3].map((index) => (
                    <EpisodeRowSkeleton key={index} horizontalPadding={0} />
                  ))}
                </View>
              </View>
            ) : (
              <View layout={{ overflow: 'hidden', gap: 2.5 }} style={{ cornerRadius: 20 }}>
                {[0, 1, 2, 3, 4].map((index) => (
                  <View
                    key={index}
                    layout={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 12,
                      paddingHorizontal: 16,
                      paddingVertical: 14,
                      borderWidth: 1,
                    }}
                    style={{
                      background: colors.surface,
                      borderColor: colors.line,
                      cornerRadius: 6,
                    }}
                  >
                    <SkeletonBlock width={72} height={13} radius={4} />
                    <SkeletonBlock width="58%" height={15} radius={4} />
                  </View>
                ))}
              </View>
            )}
          </View>
        </ScrollViewContent>
      </ScrollView>

      <TopFade color={colors.backdrop} />
      <View
        layout={{
          position: 'absolute',
          top: insets.top + 12,
          left: 16,
          right: 16,
          flexDirection: 'row',
          justifyContent: 'space-between',
        }}
      >
        <CircleButton
          icon={arrowLeft}
          onPress={onBack}
          size={48}
          iconSize={22}
          background={palette.tonal}
          color={colors.ink}
          border={palette.border}
        />
        <SkeletonBlock width={48} height={48} radius={999} />
      </View>

      <View
        layout={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: Math.max(insets.bottom, 12),
          padding: 8,
          borderWidth: 0.75,
        }}
        style={{
          background: palette.surface,
          borderColor: palette.border,
          cornerRadius: 999,
          boxShadow: shadows.dockShadow,
        }}
      >
        <View
          layout={{ flexDirection: 'row', gap: 4, overflow: 'hidden' }}
          style={{ cornerRadius: 999 }}
        >
          <View layout={{ flex: 1 }}>
            <SkeletonBlock width="100%" height={52} radius={10} />
          </View>
          <SkeletonBlock width={64} height={52} radius={10} />
        </View>
      </View>
    </View>
  )
}
