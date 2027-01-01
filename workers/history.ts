import { historyId, serveHistory, withHandles, type History } from '../server/history-store.ts'
import { isSavedMatch } from '../src/broadcast/history-valid.ts'
import type { SavedMatch } from '../src/broadcast/history.ts'
import type { Timeline } from '../src/broadcast/types.ts'
import { publicJson, type CacheContext } from './public-cache.ts'
import { fault } from './transport.ts'
import type { D1Connection } from './db.ts'

function historyResource(target: string) {
  if (target === '/history' || target === '/leaderboard') return target
  const id = historyId(target)
  if (id) return `/history/${id}` as const
}

export class D1History implements History {
  constructor(private db: D1Connection, private bucket: R2Bucket) {}

  async add(match: SavedMatch, timeline?: Timeline): Promise<void> {
    if (!isSavedMatch(match)) throw Error('Invalid match')
    const { id, endedAt } = match
    const key = 'matches/' + id + '.json'
    const data = JSON.stringify(match)
    const body = timeline ? JSON.stringify({ ...match, timeline }) : data
    const created = await this.bucket.put(key, body, {
      onlyIf: { etagDoesNotMatch: '*' },
      httpMetadata: { contentType: 'application/json' },
    })
    if (!created) {
      // A retry after a failed catalog insert must publish only the original report.
      const stored = await this.bucket.get(key)
      if (!stored) throw Error('Missing archive')
      const { timeline: _, ...original } = await stored.json<SavedMatch & { timeline?: Timeline }>()
      if (!isSavedMatch(original) || JSON.stringify(original) !== data) throw Error('Conflicting archive')
    }
    await this.db.prepare('INSERT INTO matches(id, ended_at, data) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING')
      .bind(id, endedAt, data).run()
  }

  async serve(request: Request, ctx?: CacheContext): Promise<Response> {
    const load = (id?: string) => this.load(id)
    if (!ctx || (request.method !== 'GET' && request.method !== 'HEAD')) return serveHistory(request, load)
    const url = new URL(request.url)
    const resource = historyResource(url.href.slice(url.origin.length))
    if (!resource) return serveHistory(request, load)

    // A cold HEAD can fill the same entry as GET. Apply the caller's origin
    // and omit the body only after obtaining the serialized GET length.
    const response = await publicJson(ctx, url.origin, resource, () => serveHistory(new Request(url), load))
    response.headers.set('Cache-Control', 'private, no-store')
    response.headers.set('Vary', 'Origin')
    response.headers.set('Allow', 'GET, HEAD, OPTIONS')
    const origin = request.headers.get('Origin')
    if (origin) response.headers.set('Access-Control-Allow-Origin', origin)
    return request.method === 'HEAD' ? new Response(null, response) : response
  }

  private async load(id?: string) {
    // Check visibility using the covering recent_matches index. Only the
    // primary-key lookup needs the full report for a detail request.
    const latest = 'FROM matches ORDER BY ended_at DESC, id LIMIT 200'
    const query = id
      ? this.db.prepare(`SELECT id, ended_at, data FROM matches WHERE id = ? AND id IN (SELECT id ${latest})`).bind(id)
      : this.db.prepare(`SELECT id, ended_at, data ${latest}`)
    const { results } = await query.all<{ id: string; ended_at: number; data: string }>()
    const matches: SavedMatch[] = []
    const ids = new Set<string>()
    for (const row of results) {
      let match: unknown
      try {
        match = JSON.parse(row.data)
      } catch {
        // Parse errors can include private report text.
        match = null
      }
      if (!isSavedMatch(match) || match.id !== row.id || match.endedAt !== row.ended_at) {
        fault('history.invalid')
        continue
      }
      matches.push(match)
      for (const player of match.players) if (player.accountId) ids.add(player.accountId)
    }
    if (!ids.size) return matches
    const handles = await this.db.prepare(
      'SELECT account_id, name FROM handles WHERE account_id IN (SELECT value FROM json_each(?))',
    ).bind(JSON.stringify([...ids])).all<{ account_id: string; name: string }>()
    const names = new Map(handles.results.map(({ account_id, name }) => [account_id, name]))
    const accounts = { handleFor: (key: string) => names.get(key) }
    return matches.map((match) => withHandles(match, accounts))
  }
}
