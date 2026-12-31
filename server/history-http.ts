import type { IncomingMessage, ServerResponse } from 'node:http'
import type { SavedMatch } from '../src/broadcast/history.ts'
import type { MatchHistory } from './history.ts'
import { historyRow } from './history-match.ts'
import { leaderboard } from './leaderboard.ts'
import { historyId, serveHistory, withHandles, type History } from './history-store.ts'

const encode = (value: unknown) => Buffer.from(JSON.stringify(value))

interface AccountHandles {
  readonly handleVersion: number
  handleFor(id: string): string | undefined
}

/** Share one roster projection across the summary, detail and party feeds. */
export class HistoryFeeds {
  private archive?: readonly SavedMatch[]
  private handleVersion?: number
  private matches: readonly SavedMatch[] = []
  private summaries?: Buffer
  private board?: { since: number; until: number; data: Buffer }
  private last?: { id: string; data: Buffer }
  constructor(
    private history: MatchHistory,
    private accounts?: AccountHandles,
  ) {}

  private read(target: string) {
    const archive = this.history.matches
    const accounts = this.accounts
    const version = accounts?.handleVersion
    if (this.archive !== archive || this.handleVersion !== version) {
      this.matches = accounts ? archive.map((match) => withHandles(match, accounts)) : archive
      this.archive = archive
      this.handleVersion = version
      this.board = this.summaries = this.last = undefined
    }
    const matches = this.matches
    if (target === '/history') return (this.summaries ??= encode({ matches: matches.map(historyRow) }))
    if (target === '/leaderboard') {
      const now = Date.now()
      if (!this.board || now < this.board.since || now >= this.board.until) {
        const board = leaderboard(matches, now)
        this.board = { since: board.since, until: board.until, data: encode(board) }
      }
      return this.board.data
    }
    const id = historyId(target)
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

/** Fetch adapter for LAN callers. Existing synchronous HistoryFeeds stays cached. */
export class LanHistory implements History {
  constructor(private history: MatchHistory, private accounts?: AccountHandles) {}

  async add(match: SavedMatch) {
    this.history.add(match)
    await this.history.flush()
  }

  serve(request: Request) {
    return serveHistory(request, async () => {
      const accounts = this.accounts
      return accounts ? this.history.matches.map((m) => withHandles(m, accounts)) : this.history.matches
    })
  }
}
