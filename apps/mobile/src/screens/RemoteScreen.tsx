import { View } from 'nitro-ui-renderer'
import { useEffect, useRef, useState } from 'react'
import { SecondaryButton } from '@/components/Buttons'
import { Text } from '@/components/Text'
import { nativeLibrary } from '@/local-library'
import { timeLabel } from '@/theme'

type Status = {
  state: 'idle' | 'choosing' | 'connecting' | 'playing' | 'failed'
  error: string
  seconds: number
  paused: boolean
}

export function CastControls({
  uri,
  title,
  position,
  onPlaying,
}: {
  uri: string
  title: string
  position: () => number
  onPlaying: () => void
}) {
  const starting = useRef(false)
  const alive = useRef(true)
  const [checking, setChecking] = useState(false)
  const [status, setStatus] = useState<Status>()
  const [error, setError] = useState('')
  const onPlayingRef = useRef(onPlaying)
  onPlayingRef.current = onPlaying
  useEffect(() => {
    if (!checking) return
    let active = true
    let timer: ReturnType<typeof setTimeout>
    let wasPlaying = false
    const started = Date.now()
    const refresh = async () => {
      try {
        const next = JSON.parse(await nativeLibrary().castStatus()) as Status
        if (!active) return
        setStatus(next)
        if (next.state === 'playing' && !wasPlaying) {
          onPlayingRef.current()
          wasPlaying = true
        }
        if (
          next.state === 'failed' ||
          next.state === 'idle' ||
          (next.state !== 'playing' && Date.now() - started > 60_000)
        ) {
          setError(next.error || (next.state === 'idle' ? '' : 'No Cast device connected.'))
          setChecking(false)
          return
        }
        timer = setTimeout(refresh, 500)
      } catch {
        if (active) {
          setError('Could not read the Cast session.')
          setChecking(false)
        }
      }
    }
    void refresh()
    return () => {
      active = false
      clearTimeout(timer)
      void nativeLibrary()
        .castCommand('stop', 0)
        .catch(() => {})
    }
  }, [checking])

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (starting.current)
        void nativeLibrary()
          .castCommand('stop', 0)
          .catch(() => {})
    }
  }, [])

  const start = async () => {
    if (starting.current) return
    starting.current = true
    setError('')
    setStatus(undefined)
    try {
      await nativeLibrary().startCast(uri, title, position())
      if (alive.current) setChecking(true)
    } catch (cause) {
      if (alive.current)
        setError(cause instanceof Error ? cause.message : 'Could not open Google Cast.')
    } finally {
      starting.current = false
    }
  }
  const command = (name: string, seconds = 0) => {
    void nativeLibrary()
      .castCommand(name, seconds)
      .catch(() => setError('Could not send the Cast command.'))
  }
  return (
    <View layout={{ gap: 8 }}>
      {error ? <Text color="#FFFFFF">{error}</Text> : null}
      {checking ? (
        <>
          <Text color="#FFFFFF">
            {status?.state === 'playing'
              ? `On TV · ${timeLabel(status.seconds)}`
              : 'Connecting to Google Cast…'}
          </Text>
          {status?.state === 'playing' ? (
            <View layout={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <SecondaryButton
                outlined={false}
                label={status.paused ? 'Play' : 'Pause'}
                onPress={() => command(status.paused ? 'play' : 'pause')}
              />
              <SecondaryButton
                outlined={false}
                label="Back 10s"
                onPress={() => command('seek', status.seconds - 10)}
              />
              <SecondaryButton
                outlined={false}
                label="Forward 10s"
                onPress={() => command('seek', status.seconds + 10)}
              />
            </View>
          ) : null}
          <SecondaryButton
            outlined={false}
            label="Stop casting"
            onPress={() => setChecking(false)}
          />
        </>
      ) : (
        <SecondaryButton outlined={false} label="Cast to TV" onPress={() => void start()} />
      )}
    </View>
  )
}
