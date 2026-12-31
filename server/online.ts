import { careerResult } from '../src/meta/career-result.ts'
import { report } from '../src/meta/report.ts'
import type { Frame } from '../src/sim/types.ts'
import type { Outcome, Ranked, RankedStatus } from '../src/progression.ts'
import type { QueueCommand, QueueIssue } from '../src/net/queue-types.ts'
import type { Accounts } from './accounts.ts'
import type { Completion, FoundMatch } from './matched.ts'
import { Queue } from './queue.ts'
import { LivePresence, type PresenceRooms } from './presence.ts'
import type { Peer } from './rooms.ts'
import { initialRanked } from './season.ts'
import { RecentTeams } from './friends.ts'

/** Credit the person who took the seat at kickoff, even after bot takeover.
 * Multiple local clients can share a cookie in a private room. One grant per account. */
export function outcomes(frame: Frame, accounts: ReadonlyMap<number, string>, match: Completion) {
  const results = new Map<string, Outcome>()
  if (frame.winner === null) return results
  const ranked = match.queue === 'ranked'
  for (const [id, account] of accounts) {
    if (results.has(account)) continue
    const result = report(frame, id)
    if (!result) continue
    const { me, won, players } = result
    const rivals = players.filter((p) => p.team !== me.team && match.ratings.has(p.id))
    const average = (key: 'mmr' | 'stars', fallback: number) =>
      rivals.length
        ? rivals.reduce((total, p) => total + match.ratings.get(p.id)![key], 0) / rivals.length
        : fallback
    const own = match.ratings.get(id) ?? initialRanked()
    results.set(account, {
      id: match.id,
      name: me.name,
      ...careerResult(frame, result),
      ranked,
      afk: match.afk.has(id),
      underdog: ranked && won && average('stars', own.stars) > own.stars,
      opponentMmr: average('mmr', own.mmr),
    })
  }
  return results
}

function issue(peer: Peer, reason: QueueIssue) {
  peer.send(JSON.stringify({ type: 'queue:error', reason }))
}

export interface OnlineRooms extends PresenceRooms {
  activeMatch(id: string): string | undefined
  launch(match: FoundMatch, now: number): string | undefined
  reconnectRanked(peer: Peer, now: number): boolean
  linked(peer: Peer): boolean
}

/** The simulation stays synchronous. Only account admission and persistence do disk I/O. */
export class Online {
  readonly queue: Queue
  readonly presence: LivePresence
  readonly teams: RecentTeams
  private admissions = new Map<Peer, symbol>()
  private writes = new Set<Promise<void>>()

  constructor(
    private rooms: OnlineRooms,
    private accounts: Pick<Accounts, 'read' | 'setActive' | 'settle' | 'penalize'> | undefined,
    private refresh: () => void,
    epoch = Date.now,
    private clock: () => number = () => performance.now(),
  ) {
    this.teams = new RecentTeams(epoch)
    this.queue = new Queue({
      epoch,
      launch: (match, now) => {
        if (match.players.some((p) => p.accountId && rooms.activeMatch(p.accountId))) return false
        const code = rooms.launch(match, now)
        if (!code) return false
        if (accounts && match.mode === 'ranked') {
          for (const { accountId } of match.players)
            if (accountId) this.persist(accounts.setActive(accountId, code))
        }
        return true
      },
      penalize: (id, until) => {
        if (accounts) this.persist(accounts.penalize(id, until))
      },
    })
    this.presence = new LivePresence(rooms, this.queue, epoch)
  }

  private persist(task: Promise<unknown>) {
    const write = task.then(
      () => {},
      () => {
        console.error('Could not persist an account update')
      },
    )
    this.writes.add(write)
    void write.then(() => this.writes.delete(write))
  }

  async flush() {
    await Promise.all(this.writes)
  }

  complete(frame: Frame, seats: ReadonlyMap<number, string> | undefined, match: Completion) {
    if (frame.winner === null) return
    this.queue.complete(match.id)
    if (!this.accounts || !seats?.size) return
    this.teams.record(match.id, frame, seats)
    for (const [id, result] of outcomes(frame, seats, match)) this.persist(this.accounts.settle(id, result))
  }

  closed(code: string, ids: readonly string[]) {
    if (!this.accounts) return
    for (const id of ids) {
      // Delayed TV cleanup can run after the same player has started another game.
      const active = this.rooms.activeMatch(id)
      if (!active || active === code) this.persist(this.accounts.setActive(id))
    }
  }

  private async current(id: string): Promise<Ranked> {
    const stored = (await this.accounts!.read(id)).ranked ?? initialRanked()
    // A persisted code can outlive a host restart or be recycled. Only a live
    // seat bound to this account can be rejoined. Never trust the code alone.
    const ranked = { ...stored }
    const live = this.rooms.activeMatch(id)
    if (live) ranked.activeMatchCode = live
    else delete ranked.activeMatchCode
    return ranked
  }

  async status(id?: string): Promise<RankedStatus> {
    const ranked = id && this.accounts ? await this.current(id) : undefined
    return { queues: this.queue.counts(), ranked, activeMatchCode: ranked?.activeMatchCode }
  }

  linked(peer: Peer) {
    return this.admissions.has(peer) || this.queue.linked(peer)
  }

  disconnect(peer: Peer, now: number) {
    this.admissions.delete(peer)
    this.queue.disconnect(peer, now)
  }

  handle(peer: Peer, command: QueueCommand, now: number) {
    if (this.rooms.linked(peer)) return issue(peer, 'busy')
    if (command.type === 'queue:cancel') this.admissions.delete(peer)
    if (this.admissions.has(peer)) return issue(peer, 'busy')
    const id = peer.accountId
    if (command.type === 'queue:resume') {
      if (!id || !this.accounts) return issue(peer, 'login')
      if (this.queue.linked(peer)) return issue(peer, 'busy')
      if (!this.rooms.reconnectRanked(peer, now)) issue(peer, 'expired')
      return
    }
    if ((command.type !== 'queue:join' && command.type !== 'queue:party') || !id || !this.accounts)
      return this.queue.handle(peer, command, now)
    if (this.queue.linked(peer)) return issue(peer, 'busy')
    const ticket = Symbol()
    this.admissions.set(peer, ticket)
    void this.current(id).then(
      (ranked) => {
        if (this.admissions.get(peer) !== ticket) return
        this.admissions.delete(peer)
        if (peer.accountId !== id) return issue(peer, 'login')
        this.queue.handle(peer, command, this.clock(), ranked)
        this.refresh()
      },
      () => {
        if (this.admissions.get(peer) !== ticket) return
        this.admissions.delete(peer)
        issue(peer, 'offline')
      },
    )
  }
}
