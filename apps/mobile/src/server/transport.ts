import {
  connectionClient,
  normalizeServerAddress,
  routes,
} from '@flux/api-client/contracts/connection'
import { Platform } from 'nitro-ui-core'
import { nativeLibrary } from '@/local-library'
import {
  clearServerSession,
  getServerSession,
  saveServerSession,
  setServerSession,
} from '@/server/session'

const REQUEST_TIMEOUT_MS = 12_000

type HttpInit = {
  method?: string
  headers?: Record<string, string>
  body?: string
  signal?: AbortSignal
}

type HttpResponse = {
  ok: boolean
  status: number
  json: () => Promise<unknown>
}

export type ServerStatus = {
  version: string
  serverId: string
  setupComplete: boolean
  ownerCreated: boolean
}

export type ServerSession = {
  address: string
  serverId: string
  token: string
  user: { id: number; username: string; role: string }
  device: { id: string; name: string }
  connectedAt: number
}

export type ServerAuth =
  | { kind: 'pairing'; code: string }
  | { kind: 'password'; username: string; password: string }

export class ServerUnauthorizedError extends Error {
  constructor(message = 'The server session is no longer valid.') {
    super(message)
    this.name = 'ServerUnauthorizedError'
  }
}

export class ServerRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = 'ServerRequestError'
  }
}

function timeoutSignal(ms: number, parent?: AbortSignal | null) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (parent?.aborted) abort()
  else parent?.addEventListener('abort', abort, { once: true })
  const timer = setTimeout(abort, ms)
  return {
    signal: controller.signal,
    clear: () => {
      clearTimeout(timer)
      parent?.removeEventListener('abort', abort)
    },
  }
}

async function readError(response: HttpResponse) {
  try {
    const body = (await response.json()) as { error?: unknown }
    if (typeof body.error === 'string' && body.error) return body.error
  } catch {
    // Non-JSON error body.
  }
  return `The server returned HTTP ${response.status}.`
}

async function requestServer(url: string, init: HttpInit): Promise<HttpResponse> {
  if (Platform.OS !== 'android')
    return fetch(url, init as Parameters<typeof fetch>[1]) as Promise<HttpResponse>
  if (init.signal?.aborted) throw new Error('Request cancelled.')
  const result = JSON.parse(
    await nativeLibrary().requestServer(
      url,
      JSON.stringify({
        method: init.method,
        headers: init.headers,
        body: init.body,
      }),
    ),
  ) as { status: number; body: string }
  if (init.signal?.aborted) throw new Error('Request cancelled.')
  return {
    ok: result.status >= 200 && result.status < 300,
    status: result.status,
    json: async () => JSON.parse(result.body),
  }
}

export async function probeServer(address: string): Promise<ServerStatus> {
  const normalized = normalizeServerAddress(address)
  const { signal, clear } = timeoutSignal(8_000)
  try {
    let response: HttpResponse
    try {
      response = await connectionClient((path, init) =>
        requestServer(normalized + path, { ...init, signal }),
      ).status()
    } catch {
      throw new Error(
        'Could not reach the server. Check the address, the Wi-Fi network, and the server certificate.',
      )
    }
    if (!response.ok) throw new ServerRequestError(await readError(response), response.status)
    const body = (await response.json()) as Partial<ServerStatus>
    if (typeof body.serverId !== 'string' || typeof body.version !== 'string')
      throw new Error('That address does not look like a Flux Server.')
    return {
      version: body.version,
      serverId: body.serverId,
      setupComplete: Boolean(body.setupComplete),
      ownerCreated: Boolean(body.ownerCreated),
    }
  } catch (error) {
    if (signal.aborted) throw new Error('The server did not respond in time.')
    throw error
  } finally {
    clear()
  }
}

export async function authenticateServer(
  address: string,
  auth: ServerAuth,
): Promise<ServerSession> {
  const normalized = normalizeServerAddress(address)
  const status = await probeServer(normalized)
  if (!status.ownerCreated)
    throw new Error('Finish creating the owner account on the server first.')
  const path = auth.kind === 'pairing' ? routes.pair : routes.login
  const deviceName = 'Flux for Nitro'
  const body =
    auth.kind === 'pairing'
      ? { code: auth.code.trim(), name: deviceName }
      : { username: auth.username.trim(), password: auth.password, name: deviceName }
  const { signal, clear } = timeoutSignal(15_000)
  try {
    const response = await connectionClient((route, init) =>
      requestServer(normalized + route, { ...init, signal }),
    ).account(path, body)
    if (!response.ok) throw new ServerRequestError(await readError(response), response.status)
    const value = (await response.json()) as {
      token?: unknown
      user?: { id?: unknown; username?: unknown; role?: unknown }
      device?: { id?: unknown; name?: unknown }
      serverId?: unknown
    }
    if (
      typeof value.token !== 'string' ||
      !value.user ||
      typeof value.user.id !== 'number' ||
      typeof value.user.username !== 'string' ||
      typeof value.user.role !== 'string' ||
      !value.device ||
      (typeof value.device.id !== 'string' && typeof value.device.id !== 'number') ||
      typeof value.device.name !== 'string'
    )
      throw new Error('The server returned an incomplete sign-in response.')
    return {
      address: normalized,
      serverId: typeof value.serverId === 'string' ? value.serverId : status.serverId,
      token: value.token,
      user: { id: value.user.id, username: value.user.username, role: value.user.role },
      device: { id: String(value.device.id), name: value.device.name },
      connectedAt: Date.now(),
    }
  } catch (error) {
    if (signal.aborted) throw new Error('The server did not respond in time.')
    throw error
  } finally {
    clear()
  }
}

export async function serverResponse(
  session: ServerSession,
  path: string,
  init: HttpInit = {},
): Promise<HttpResponse> {
  const { signal, clear } = timeoutSignal(REQUEST_TIMEOUT_MS, init.signal)
  try {
    const headers = {
      Accept: 'application/json',
      ...(init.headers ?? {}),
      Authorization: `Bearer ${session.token}`,
    }
    const response = await requestServer(
      `${session.address}${path.startsWith('/') ? path : `/${path}`}`,
      {
        ...init,
        headers,
        signal,
      },
    )
    if (response.status === 401) throw new ServerUnauthorizedError()
    return response
  } finally {
    clear()
  }
}

export async function serverJson<T>(
  session: ServerSession,
  path: string,
  init: HttpInit = {},
): Promise<T> {
  const response = await serverResponse(session, path, init)
  if (!response.ok) throw new ServerRequestError(await readError(response), response.status)
  return (await response.json()) as T
}

export function serverAuthHeaders(session: ServerSession) {
  return { Authorization: `Bearer ${session.token}` }
}

export function serverMediaUrl(session: ServerSession, path: string) {
  return `${session.address}${path.startsWith('/') ? path : `/${path}`}`
}

/** Persist a newly paired session and make it the active one. */
export async function connectServerSession(next: ServerSession) {
  setServerSession(next)
  await saveServerSession(next)
  return next
}

export async function disconnectServerSession() {
  setServerSession(null)
  await clearServerSession()
}

/** HTTP headers for artwork that lives behind the active server's auth. */
export function serverHeadersForUrl(url: string) {
  const session = getServerSession()
  if (!session) return undefined
  if (!url.startsWith(`${session.address}/api/`)) return undefined
  return serverAuthHeaders(session)
}
