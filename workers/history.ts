import { serveHistory, withHandles, type History } from '../server/history-store.ts'
import { isSavedMatch } from '../src/broadcast/history-valid.ts'
import type { SavedMatch } from '../src/broadcast/history.ts'
import type { Timeline } from '../src/broadcast/types.ts'

export class D1History implements History {
  constructor(private db: D1Database, private bucket: R2Bucket) {}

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

  serve(request: Request): Promise<Response> {
    return serveHistory(request, (id) => this.load(id))
  }

  private async load(id?: string) {
    const latest = 'SELECT id, ended_at, data FROM matches ORDER BY ended_at DESC, id LIMIT 200'
    const query = id ? this.db.prepare('SELECT * FROM (' + latest + ') WHERE id = ?').bind(id)
      : this.db.prepare(latest)
    const { results } = await query.all<{ id: string; ended_at: number; data: string }>()
    const matches: SavedMatch[] = []
    const ids = new Set<string>()
    for (const row of results) {
      const match: unknown = JSON.parse(row.data)
      if (!isSavedMatch(match) || match.id !== row.id || match.endedAt !== row.ended_at) throw Error('Invalid catalog')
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
