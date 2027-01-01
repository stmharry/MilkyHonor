import type { Assignment, FoundMatch } from '../server/matched.ts'
import type { Rooms } from '../server/rooms.ts'
import type { MasteryLevel } from '../src/career.ts'
import type { Cosmetic } from '../src/meta/cosmetics.ts'
import type { Command } from '../src/net/protocol.ts'
import type { HeroId, Team } from '../src/sim/types.ts'
import type { LocationHint } from './visitors.ts'

export interface RoomServices {
  ROOMS_A: Fetcher
  ROOMS_B: Fetcher
}
export interface SpeechGrant {
  policy?: string
  refresh?: { key: string; id: string; allowed: boolean }[]
  token: string
  origin: string
  ip: string
}
export interface Client {
  id: string
  ip: string
  origin: string
  locationHint?: LocationHint
  protocol?: 'milky'
  accountId?: string
  sessionKey?: string
  fishAllowed?: boolean
  fishPolicy?: string
  expires?: number
  handle?: string
  owned?: Cosmetic[]
  tiers?: Partial<Record<HeroId, MasteryLevel>>
}
export interface Route {
  code: string
  slot: 'a' | 'b'
  generation: string
  locationHint?: LocationHint
}
export type Summary = NonNullable<ReturnType<Rooms['summary']>>
export interface RoomNotice extends Route {
  serial: number
  summary?: Summary
}
export interface CompletionNotice {
  id: string
  seats: Array<{ seat: number; team: Team; account: string }>
}
export interface Launch extends Pick<FoundMatch, 'matchId' | 'difficulty' | 'mode'> {
  players: (Omit<Assignment, 'peer'> & { client: Client })[]
  parties: string[][]
}
export interface Handoff {
  replies: Record<string, string>
  notice: RoomNotice
}
export interface Attachment {
  client: Client
  lastActivity?: number
  create?: boolean
  admitUntil?: number
  watch?: Extract<Command, { type: 'spectate' }>
  token?: string
}
export const internal = 'https://internal'
export const noContent = () => new Response(null, { status: 204 })
export const deny = (status = 403) => new Response(null, { status })

export function service(services: RoomServices, { slot }: Route) {
  return slot === 'a' ? services.ROOMS_A : services.ROOMS_B
}

// Service requests are assembled from scratch. No cookie, WS subprotocol,
// original URL or caller-supplied claim header crosses the trust boundary.
export function privateRequest(path: string, data: unknown, route?: Route, socket = false) {
  const headers = new Headers()
  if (route) {
    headers.set('X-Room-Code', route.code)
    headers.set('X-Room-Generation', route.generation)
    if (route.locationHint) headers.set('X-Room-Location', route.locationHint)
  }
  if (socket) {
    headers.set('Upgrade', 'websocket')
    headers.set('X-Connection', Buffer.from(JSON.stringify(data)).toString('base64url'))
    return new Request(internal + path, { headers })
  }
  return new Request(internal + path, { headers, method: 'POST', body: JSON.stringify(data) })
}

export function attachment<T>(req: Request): T {
  return JSON.parse(Buffer.from(req.headers.get('X-Connection')!, 'base64url').toString())
}

export async function call<T>(worker: Fetcher, path: string, data: unknown, route?: Route): Promise<T> {
  const response = await worker.fetch(privateRequest(path, data, route))
  if (!response.ok) {
    await response.body?.cancel()
    throw Error('Private Worker request failed')
  }
  return response.status === 204 ? (undefined as T) : response.json<T>()
}

export function upgrade(client: WebSocket, protocol?: string) {
  return new Response(null, {
    status: 101,
    webSocket: client,
    headers: protocol ? { 'Sec-WebSocket-Protocol': protocol } : undefined,
  })
}

// Use only safe, fixed identifiers and counts. In particular, upstream errors,
// request paths, session data, peer identities and speech bytes stay private.
export function fault(event: string) {
  console.error({ event })
}

export function close(ws: WebSocket, code = 1000) {
  try {
    ws.close(code)
  } catch {
    /* closed during handover */
  }
}

export const heartbeat = 10_000
