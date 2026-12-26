import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SavedMatch } from '../src/broadcast/history.ts'
import type { MatchHistory } from './history.ts'
import { historyRow } from './history-match.ts'
import { leaderboard } from './leaderboard.ts'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value))

/** Reuse immutable projections across TVs until the set of reports or party day changes. */
export class HistoryFeeds {
  private matches?: readonly SavedMatch[]
  private summaries?: Buffer
  private board?: { since: number; until: number; data: Buffer }
  private last?: { id: string; data: Buffer }
  constructor(private history: MatchHistory) {}

  private read(target: string) {
    const matches = this.history.matches
    if (this.matches !== matches) {
      this.matches = matches
      this.board = this.summaries = this.last = undefined
    }
    if (target === '/history') return (this.summaries ??= encode({ matches: matches.map(historyRow) }))
    if (target === '/leaderboard') {
      const now = Date.now()
      if (!this.board || now < this.board.since || now >= this.board.until) {
        const board = leaderboard(matches, now)
        this.board = { since: board.since, until: board.until, data: encode(board) }
      }
      return this.board.data
    }
    const id = /^\/history\?id=([0-9a-f]{32})$/.exec(target)?.[1]
    if (!id) return 400
    if (id === this.last?.id) return this.last.data
    const match = matches.find((row) => row.id === id)
    if (!match) return 404
    this.last = { id, data: encode(match) }
    return this.last.data
  }

  serve(req: IncomingMessage, res: ServerResponse, allowed: boolean) {
    const end = (status: number) => {
      req.resume()
      res.writeHead(status).end()
    }
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Vary', 'Origin')
    if (!allowed) return end(403)
    if (req.headers.origin) res.setHeader('Access-Control-Allow-Origin', req.headers.origin)
    res.setHeader('Allow', 'GET, HEAD, OPTIONS')
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD')
      res.setHeader('Access-Control-Max-Age', '600')
      return end(204)
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405)
    const result = this.read(req.url!)
    if (typeof result === 'number') return end(result)
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': result.byteLength,
    })
    res.end(req.method === 'HEAD' ? undefined : result)
  }
}
