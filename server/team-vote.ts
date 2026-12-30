import { encodeReply, type Failure } from '../src/net/protocol.ts'
import type { Ballot, TeamUpdate } from '../src/net/team-play.ts'
import type { Mode } from '../src/sim/types.ts'
import type { Peer } from './rooms.ts'

type Voter = { id: number; peer?: Peer; idle?: boolean }
type Poll = { id: number; until: number; votes: Map<number, boolean> }

// A three-person side needs two votes. This table also covers the lone
// remaining player after the rest of an originally human team disconnects.
const quorum = [0, 1, 2, 2, 3, 4]
const driving = (seat: Voter) => !!seat.peer && !seat.idle

/** One side, one round, using only the match clock. The original seat set
 * survives takeovers. Only votes of people still playing count. */
export class TeamVote {
  private seats: Voter[]
  private round: number
  private opens: number
  private retry = 0
  private serial = 0
  private poll?: Poll
  passed = false

  constructor(mode: Mode, round: number, seats: Voter[]) {
    this.seats = mode === 'duel' || seats.length < 2 ? [] : seats
    this.round = round
    this.opens = mode === 'aram' ? 240 : 360
  }

  private availableAt() {
    return Math.max(this.retry, this.seats.every(driving) ? this.opens : 0)
  }

  vote(seat: Voter, now: number, yes: boolean, id?: number): Failure | undefined {
    if (!this.seats.includes(seat) || !driving(seat) || this.passed) return 'invalid'
    if (!this.poll) {
      if (id !== undefined || !yes) return 'invalid'
      if (now < this.availableAt()) return now < this.retry ? 'rate' : 'not-ready'
      this.poll = { id: ++this.serial, until: now + 20, votes: new Map() }
    } else if (this.poll.id !== id || this.poll.votes.has(seat.id) || now >= this.poll.until) return 'invalid'
    this.poll.votes.set(seat.id, yes)
    this.refresh(now)
  }

  tick(now: number) {
    if (this.poll && now >= this.poll.until) this.refresh(now)
  }

  // Only called on a seat, ballot or timeout edge. A phone computes its
  // countdown from the same match time that drives movement and cooldowns.
  refresh(now: number) {
    if (!this.seats.length || this.passed) return
    const takeovers = this.seats.filter(s => !driving(s)).map(s => s.id)
    const idle = this.seats.filter(s => s.peer && s.idle).map(s => s.id)
    const total = this.seats.length - takeovers.length
    let vote: Ballot | undefined
    if (this.poll) {
      const { id, until, votes } = this.poll
      let yes = 0, no = 0
      for (const s of this.seats) {
        if (!driving(s)) continue
        if (votes.get(s.id)) yes++
        else if (votes.has(s.id)) no++
      }
      if (!total || now >= until || total - no < quorum[total]) {
        this.retry = Math.min(now, until) + 90
        this.poll = undefined
      } else {
        this.passed = yes >= quorum[total]
        vote = { id, until, yes, no, total }
      }
    }
    const update: TeamUpdate = {
      type: 'team', round: this.round, humans: this.seats.map(s => s.id),
      takeovers, idle: idle.length ? idle : undefined, availableAt: this.availableAt(),
    }
    for (const s of this.seats) {
      if (vote) update.vote = { ...vote, mine: this.poll!.votes.get(s.id) }
      s.peer?.send(encodeReply(update))
    }
  }
}
