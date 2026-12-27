import { Android, iOS, type HybridObject } from 'nitro-core'

export * from '#nitro/FluxStorage'

/** Small JSON/string store for preferences, progress and library state. */
@iOS({ language: 'swift', implementation: { className: 'HybridFluxStorage' } })
@Android({ language: 'kotlin', implementation: { className: 'HybridFluxStorage' } })
export declare class FluxStorage extends HybridObject {
  static isForeground(): boolean
  static setActivityListener(listener?: (visible: boolean) => void): void
  static setMotionListener(listener?: (enabled: boolean) => void): void
  static read(key: string): string
  static write(key: string, value: string): void
  static remove(key: string): void
}
