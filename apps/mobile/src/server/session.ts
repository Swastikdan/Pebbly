import { FluxStorage } from 'app-fluxstorage'
import type { ServerSession } from '@/server/transport'

const SESSION_KEY = 'flux.server.session.v1'
let current: ServerSession | null = null
let loaded = false

function valid(value: unknown): value is ServerSession {
  if (!value || typeof value !== 'object') return false
  const session = value as Partial<ServerSession>
  return (
    typeof session.address === 'string' &&
    typeof session.serverId === 'string' &&
    typeof session.token === 'string' &&
    !!session.user &&
    typeof session.user.id === 'number' &&
    typeof session.user.username === 'string' &&
    !!session.device &&
    typeof session.device.id === 'string'
  )
}

function load() {
  if (loaded) return
  loaded = true
  try {
    const raw = FluxStorage.read(SESSION_KEY)
    if (!raw) return
    const value = JSON.parse(raw) as unknown
    if (valid(value)) current = value
  } catch {
    current = null
  }
}

export function getServerSession() {
  load()
  return current
}

export function setServerSession(session: ServerSession | null) {
  loaded = true
  current = session
}

export async function saveServerSession(session: ServerSession) {
  try {
    FluxStorage.write(SESSION_KEY, JSON.stringify(session))
  } catch {
    // The in-memory session still works when persistence is unavailable.
  }
}

export async function clearServerSession() {
  try {
    FluxStorage.remove(SESSION_KEY)
  } catch {
    // Best effort.
  }
}
