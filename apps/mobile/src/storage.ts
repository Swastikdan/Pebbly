import { FluxStorage } from 'app-fluxstorage'

export function isForeground(): boolean {
  return FluxStorage.isForeground()
}

/** Synchronous key/value storage backed by SharedPreferences / UserDefaults. */
export function readText(key: string): string {
  try {
    return FluxStorage.read(key)
  } catch {
    return ''
  }
}

export function writeText(key: string, value: string) {
  try {
    FluxStorage.write(key, value)
  } catch {
    // Storage is best-effort; the caller can retry on the next read.
  }
}

export function removeValue(key: string) {
  try {
    FluxStorage.remove(key)
  } catch {
    // Storage is best-effort; the caller can retry on the next read.
  }
}

export function readJson<T>(key: string, fallback: T, maxLength = Infinity): T {
  try {
    const raw = FluxStorage.read(key)
    if (!raw || raw.length > maxLength) return fallback
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(fallback)) return Array.isArray(value) ? (value as T) : fallback
    if (fallback !== null && typeof fallback === 'object') {
      return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? (value as T)
        : fallback
    }
    return fallback === null || typeof value === typeof fallback ? (value as T) : fallback
  } catch {
    return fallback
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function writeJson(key: string, value: unknown) {
  try {
    FluxStorage.write(key, JSON.stringify(value))
  } catch {
    // Storage is best-effort; the in-memory state still works if the native store is unavailable.
  }
}
