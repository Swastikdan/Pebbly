import { useQuery } from '@tanstack/react-query'
import { AnimationCurve, Image, View, type Animator, type ViewRef } from 'nitro-ui-renderer'
import type { Image as NativeImage } from 'nitro-ui-renderer/hybrids'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { queryClient, queryKeys } from '@/query'
import { fetchArtwork, imageLoader, isArtworkCached, posterUrl } from '@/remote-image'
import { ShimmerBlock } from '@/components/Shimmer'
import { Text } from '@/components/Text'

const fill = { position: 'absolute' as const, top: 0, right: 0, bottom: 0, left: 0 }

type ImageDecodeSize = 'view' | 'original'

/** Remote artwork: TanStack Query backed disk/memory cache with synchronized shimmer until ready. */
export function ArtworkImage({
  url,
  recyclingKey,
  resizeMode = 'cover',
  decodeSize = 'view',
  shimmer = true,
  fallback,
}: {
  url: string
  recyclingKey?: string
  resizeMode?: 'cover' | 'contain'
  decodeSize?: ImageDecodeSize
  shimmer?: boolean
  fallback?: ReactNode
}) {
  const loader = useMemo(() => imageLoader(url), [url])
  const initialCachedRef = useRef<{ url: string; cached: boolean }>({
    url,
    cached: isArtworkCached(url),
  })
  if (initialCachedRef.current.url !== url) {
    initialCachedRef.current = { url, cached: isArtworkCached(url) }
  }

  const enabled = Boolean(url)
  const { status } = useQuery({
    queryKey: queryKeys.artwork(url),
    queryFn: () => fetchArtwork(url),
    enabled,
    staleTime: Infinity,
    gcTime: 15 * 60_000,
    initialData: () => queryClient.getQueryData<ArrayBuffer>(queryKeys.artwork(url)),
  })

  const ready = enabled && (status === 'success' || initialCachedRef.current.cached)
  const failed = !enabled || status === 'error'
  const shouldAnimate = !initialCachedRef.current.cached
  const fade = useRef<ViewRef>(null)
  const animatorRef = useRef<Animator | null>(null)
  const effectiveKey = recyclingKey ? `${recyclingKey}:${url}` : url

  useLayoutEffect(() => {
    const node = fade.current
    if (!node) return
    animatorRef.current?.stopAnimation(true)
    if (!ready) {
      // Reset recycled cells so an outgoing poster never covers the incoming shimmer.
      node.opacity = 0
      return
    }
    if (!shouldAnimate) {
      node.opacity = 1
      return
    }
    node.opacity = 0
    const animator = node.animate(0.18, AnimationCurve.EaseOut, () => {
      node.opacity = 1
    })
    animatorRef.current = animator
    animator.startAnimation()
    return () => {
      animator.stopAnimation(true)
    }
  }, [ready, shouldAnimate, url])

  return (
    <View layout={fill}>
      {failed ? fallback : null}
      {shimmer && !ready && !failed ? <ShimmerBlock fill radius={0} /> : null}
      {!failed ? (
        <View ref={fade} layout={fill} style={{ opacity: ready && !shouldAnimate ? 1 : 0 }}>
          <Image
            image={loader}
            decodeSize={decodeSize}
            resizeMode={resizeMode}
            recyclingKey={effectiveKey}
            layout={fill}
          />
        </View>
      ) : null}
    </View>
  )
}

export function TitleLogo({
  path,
  name,
  width,
  height,
  fontSize,
  lineHeight,
  detailsPending = false,
}: {
  path?: string
  name: string
  width: `${number}%`
  height: number
  fontSize: number
  lineHeight: number
  /** Wait for title detail check before falling back to text so title logos never pop in over text. */
  detailsPending?: boolean
}) {
  const url = path ? posterUrl(path, 'w500') : undefined
  const [loaded, setLoaded] = useState<{ url: string; image: NativeImage }>()
  const [failedUrl, setFailedUrl] = useState<string>()
  const fade = useRef<ViewRef>(null)
  const animatorRef = useRef<Animator | null>(null)

  useEffect(() => {
    if (!url) return
    let live = true
    void imageLoader(url)
      .loadImage()
      .then((image) => {
        if (live) setLoaded({ url, image })
      })
      .catch(() => {
        if (live) setFailedUrl(url)
      })
    return () => {
      live = false
    }
  }, [url])

  const image = loaded && loaded.url === url ? loaded.image : undefined

  useLayoutEffect(() => {
    const node = fade.current
    if (!image || !node) return
    animatorRef.current?.stopAnimation(true)
    node.opacity = 0
    const animator = node.animate(0.18, AnimationCurve.EaseOut, () => {
      node.opacity = 1
    })
    animatorRef.current = animator
    animator.startAnimation()
    return () => {
      animator.stopAnimation(true)
    }
  }, [image])

  const waiting = detailsPending || (!image && failedUrl !== url && Boolean(url))

  return (
    <View
      layout={{ width, height, maxWidth: 520, alignItems: 'center', justifyContent: 'flex-end' }}
    >
      {image ? (
        <View ref={fade} layout={fill} style={{ opacity: 0 }}>
          <Image image={image} resizeMode="contain" recyclingKey={url} layout={fill} />
        </View>
      ) : waiting ? (
        <View
          layout={{
            height: '100%',
            width: '100%',
            alignItems: 'center',
            justifyContent: 'flex-end',
          }}
        >
          <ShimmerBlock width="62%" height={Math.max(28, Math.round(height * 0.56))} radius={10} />
        </View>
      ) : (
        <Text
          weight="black"
          fontSize={fontSize}
          lineHeight={lineHeight}
          textAlign="center"
          numberOfLines={2}
        >
          {name}
        </Text>
      )}
    </View>
  )
}
