import type { SavedMatch } from '../src/broadcast/history.ts'
import type { Timeline } from '../src/broadcast/types.ts'
import { historyRow } from './history-match.ts'
import { leaderboard } from './leaderboard.ts'

export interface History {
  add(match: SavedMatch, timeline?: Timeline): Promise<void>
  serve(request: Request): Promise<Response>
}

export function historyId(target: string) {
  return /^\/history\?id=([0-9a-f]{32})$/.exec(target)?.[1]
}

// Keep the frozen archive and its timelines intact. Only copy seats whose names changed.
export function withHandles(match: SavedMatch, accounts: { handleFor(id: string): string | undefined }): SavedMatch {
  let players: SavedMatch['players'] | undefined
  for (const [index, player] of match.players.entries()) {
    if (!player.accountId) continue
    const name = accounts.handleFor(player.accountId)
    if (!name || name === player.name) continue
    players ??= match.players.slice()
    players[index] = { ...player, name }
  }
  return players ? { ...match, players } : match
}


// The caller has already authorized the origin. Resolve identities before stripping
// them so two accounts with the same display name still score independently.
export async function serveHistory(request: Request, load: (id?: string) => Promise<readonly SavedMatch[]>) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store',
    Vary: 'Origin',
    Allow: 'GET, HEAD, OPTIONS',
  })
  const origin = request.headers.get('Origin')
  if (origin) headers.set('Access-Control-Allow-Origin', origin)
  const end = (status: number) => new Response(null, { status, headers })
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD')
    headers.set('Access-Control-Max-Age', '600')
    return end(204)
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return end(405)
  const url = new URL(request.url)
  const target = url.href.slice(url.origin.length)
  const id = historyId(target)
  if (!id && target !== '/history' && target !== '/leaderboard') return end(400)
  const matches = await load(id)
  const data = id ? matches.find((m) => m.id === id)
    : target === '/history' ? { matches: matches.map(historyRow) } : leaderboard(matches, Date.now())
  if (!data) return end(404)
  const json = JSON.stringify(data, (key, value) => key === 'accountId' ? undefined : value)
  const bytes = new TextEncoder().encode(json)
  headers.set('Content-Type', 'application/json; charset=utf-8')
  headers.set('Content-Length', String(bytes.byteLength))
  return new Response(request.method === 'HEAD' ? null : bytes, { headers })
}
