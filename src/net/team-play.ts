import type { Command } from './protocol.ts'
import type { Session } from '../sim/types.ts'

export interface Ballot {
  id: number
  until: number
  yes: number
  no: number
  total: number
  mine?: boolean
}

/** Low-rate, recipient-specific state. Never stored in snapshots, TV or results history. */
export interface TeamUpdate {
  type: 'team'
  round: number
  humans: number[]
  takeovers: number[]
  idle?: number[]
  availableAt?: number
  vote?: Ballot
}

export interface HonorPlayer {
  id: number
  likes: number
  liked: boolean
  handle?: string
}
export interface HonorsUpdate {
  type: 'honors'
  round: number
  players: HonorPlayer[]
  from?: number
  to?: number
}
export type SeatChange = 'away' | 'idle' | 'back' | 'active'
export interface TeamPlay {
  readonly humans: ReadonlySet<number>
  readonly takeovers: ReadonlySet<number>
  readonly availableAt: number
  readonly now: number
  readonly vote?: Ballot
  onChange?: (id: number, change: SeatChange) => void
  surrender(yes: boolean): void
}
export interface MatchHonors {
  readonly players: readonly HonorPlayer[]
  onLike?: (from: number) => void
  like(id: number): void
  subscribe(refresh: () => void): () => void
}

/** One instance per round. A reconnect replaces the snapshot, never the listeners. */
export class RoundChannel implements TeamPlay, MatchHonors {
  readonly humans = new Set<number>()
  readonly takeovers = new Set<number>()
  private idle = new Set<number>()
  private listeners = new Set<() => void>()
  private session: Session
  private send: (command: Command) => void
  private round: number
  players: HonorPlayer[] = []
  vote?: Ballot
  availableAt = Infinity
  onLike?: MatchHonors['onLike']
  onChange?: TeamPlay['onChange']

  constructor(session: Session, round: number, send: (command: Command) => void) {
    this.session = session
    this.round = round
    this.send = send
  }

  get now() { return this.session.frame.time }

  update(message: TeamUpdate | HonorsUpdate) {
    if (message.round !== this.round) return
    const { id, frame } = this.session
    if (message.type === 'honors') {
      if (!message.players.some(p => p.id === id) ||
          message.players.some(p => !frame.roster.some(u => u.id === p.id))) return
      const known = this.players.find(p => p.id === id)?.likes ?? 0
      this.players = this.session.externalRoom || !this.session.resultKey
        ? message.players.map(({id, liked, likes}) => ({id, liked, likes}))
        : message.players
      if (message.to === id && message.from && message.from !== id &&
          this.players.some(p => p.id === id && p.likes > known)) this.onLike?.(message.from)
      for (const refresh of this.listeners) refresh()
      return
    }
    const side = frame.roster.find(u => u.id === id)?.team
    if (frame.winner !== null || frame.mode === 'duel' || !message.humans.includes(id) ||
        message.humans.some(key => !frame.roster.some(u => u.id === key && u.team === side))) return
    const prior = this.humans.size > 0
    this.humans.clear()
    for (const key of message.humans) {
      this.humans.add(key)
      const wasBot = this.takeovers.has(key)
      const isBot = message.takeovers.includes(key)
      if (prior && wasBot !== isBot && key !== id) {
        this.onChange?.(key, isBot
          ? message.idle?.includes(key) ? 'idle' : 'away'
          : this.idle.has(key) ? 'active' : 'back')
      }
    }
    this.takeovers.clear()
    for (const key of message.takeovers) this.takeovers.add(key)
    this.idle = new Set(message.idle)
    this.vote = message.vote
    this.availableAt = message.availableAt ?? Infinity
  }

  surrender(yes: boolean) {
    if (this.session.frame.winner !== null || this.session.reconnecting || this.takeovers.has(this.session.id)) return
    if (this.vote ? this.vote.mine !== undefined || this.now >= this.vote.until : !yes || this.now < this.availableAt) return
    this.send({ type: 'surrender', round: this.round, vote: this.vote?.id, yes })
  }

  like(target: number) {
    if (this.session.frame.winner === null || this.session.reconnecting || this.session.id === target ||
        !this.players.some(p => p.id === target && !p.liked)) return
    this.send({ type: 'like', round: this.round, target })
  }

  subscribe(refresh: () => void) {
    this.listeners.add(refresh)
    return () => { this.listeners.delete(refresh) }
  }
}
