import { Linking } from 'nitro-ui-core'

export function openTrailer(key: string) {
  return Linking.openURL(`https://www.youtube.com/watch?v=${encodeURIComponent(key)}`)
}
