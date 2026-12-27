import { useNavigation, type StackNavigationProp } from 'nitro-ui-navigation'
import { ViewControllerContext, type ViewRef } from 'nitro-ui-renderer'
import { useCallback, useContext, useLayoutEffect, useRef, useState } from 'react'
import type { RootStackParamList } from '@/navigation'

const ROTATE_TIMEOUT_MS = 900

export function usePlayerLayout(
  player: { setFullscreen(landscape: boolean): void },
  onBack?: () => void,
) {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>()
  const controller = useContext(ViewControllerContext)
  const frame = useRef<ViewRef | null>(null)
  const closing = useRef(false)
  const generation = useRef(0)
  const cancel = useRef<() => void>(() => {})
  const [ready, setReady] = useState(false)

  const rotate = useCallback(
    (landscape: boolean, done: () => void) => {
      cancel.current()
      const token = ++generation.current
      player.setFullscreen(landscape)

      const isExpected = (width: number, height: number) =>
        width > 0 && height > 0 && width > height === landscape

      let finished = false
      let subscription: { remove(): void } | undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      let checkFrame: number | undefined

      const cleanup = () => {
        subscription?.remove()
        subscription = undefined
        if (timer !== undefined) {
          clearTimeout(timer)
          timer = undefined
        }
        if (checkFrame !== undefined) {
          cancelAnimationFrame(checkFrame)
          checkFrame = undefined
        }
      }

      const finish = () => {
        if (finished || generation.current !== token) return
        finished = true
        cleanup()
        done()
      }

      const size = frame.current?.getFrame()
      if (size && isExpected(size.width, size.height)) {
        finish()
        return
      }

      if (controller) {
        subscription = controller.addOnSizeChangedListener((nextSize) => {
          if (isExpected(nextSize.width, nextSize.height)) finish()
        })
        // Re-check once on the next frame in case rotation settled synchronously during mount.
        checkFrame = requestAnimationFrame(() => {
          const current = frame.current?.getFrame()
          if (current && isExpected(current.width, current.height)) finish()
        })
      } else {
        const check = () => {
          if (finished || generation.current !== token) return
          const current = frame.current?.getFrame()
          if (current && isExpected(current.width, current.height)) {
            finish()
            return
          }
          checkFrame = requestAnimationFrame(check)
        }
        checkFrame = requestAnimationFrame(check)
      }

      timer = setTimeout(finish, ROTATE_TIMEOUT_MS)
      cancel.current = () => {
        finished = true
        cleanup()
      }
    },
    [controller, player],
  )

  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true
    setReady(false)
    rotate(false, () => navigation.goBack())
  }, [navigation, rotate])

  useLayoutEffect(() => {
    rotate(true, () => setReady(true))
    return () => {
      cancel.current()
      player.setFullscreen(false)
    }
  }, [player, rotate])

  useLayoutEffect(() => {
    navigation.setOptions({ onAndroidBackPress: onBack ?? close })
  }, [navigation, onBack, close])

  return { frame, ready, close }
}
